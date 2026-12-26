import { randomUUID } from "node:crypto";

const DAY_MS = 86_400_000;
const INDIA_OFFSET_MS = 19_800_000;
const UNITS_PER_RUPEE = 1_000_000;

interface Day {
  id: number;
  expiresAt: number;
}

type Reservation = "held" | "daily" | "visitor" | "total";

export interface LimitStore {
  reserve(day: Day, visitor: string, units: number, cap: number, visitorCap: number, totalCap: number): Promise<Reservation>;
  settle(day: Day, visitor: string, delta: number): Promise<void>;
  spent(day: Day): Promise<number>;
  /** Everything ever spent, over all days. */
  spentEver(): Promise<number>;
  check(key: string, max: number, windowMs: number, now: number): Promise<number>;
}

export class StoreUnavailable extends Error {
  constructor() {
    super("Spending checks are unavailable. Try again later.");
  }
}

interface LimitReached {
  limit: "daily" | "visitor" | "total";
  retryMs: number;
}

export interface Hold {
  cover(rupees: number): Promise<LimitReached | undefined>;
  settle(rupees: number): Promise<void>;
}

export class Budget {
  constructor(
    private readonly store: LimitStore,
    readonly cap: number,
    private readonly visitorCap: number,
    private readonly now: () => number = Date.now,
    readonly totalCap: number = Infinity,
  ) {}

  private day(now: number): Day {
    const id = Math.floor((now + INDIA_OFFSET_MS) / DAY_MS);
    return { id, expiresAt: (id + 1) * DAY_MS - INDIA_OFFSET_MS };
  }

  async today(): Promise<number> {
    return (await this.store.spent(this.day(this.now()))) / UNITS_PER_RUPEE;
  }

  async ever(): Promise<number> {
    return (await this.store.spentEver()) / UNITS_PER_RUPEE;
  }

  async hold(visitor: string, estimate: number): Promise<Hold | LimitReached> {
    const now = this.now();
    const day = this.day(now);
    let units = Math.ceil(estimate * UNITS_PER_RUPEE);
    if (!Number.isSafeInteger(units) || units < 0) throw new StoreUnavailable();
    const reserve = (additional: number) => this.store.reserve(day, visitor, additional, Math.floor(this.cap * UNITS_PER_RUPEE), Math.floor(this.visitorCap * UNITS_PER_RUPEE), Math.min(Number.MAX_SAFE_INTEGER, Math.floor(this.totalCap * UNITS_PER_RUPEE)));
    const result = await reserve(units);
    if (result !== "held") return { limit: result, retryMs: day.expiresAt - now };
    let open = true;
    return {
      cover: async (rupees) => {
        const needed = Math.ceil(rupees * UNITS_PER_RUPEE);
        if (!open || !Number.isSafeInteger(needed) || needed < 0) throw new StoreUnavailable();
        if (needed <= units) return;
        if (this.now() >= day.expiresAt) throw new StoreUnavailable();
        const extra = await reserve(needed - units);
        if (extra !== "held") return { limit: extra, retryMs: day.expiresAt - this.now() };
        units = needed;
      },
      settle: async (rupees) => {
        if (!open) return;
        open = false;
        const actual = Math.ceil(rupees * UNITS_PER_RUPEE);
        if (!Number.isSafeInteger(actual) || actual < 0) throw new StoreUnavailable();
        if (actual !== units) await this.store.settle(day, visitor, actual - units);
      },
    };
  }
}

export class MemoryLimitStore implements LimitStore {
  private dayId = -1;
  private total = 0;
  private allDays = 0;
  private readonly visitors = new Map<string, number>();
  private readonly hits = new Map<string, { until: number; times: number[] }>();
  private sweepAt = 0;

  constructor(private readonly now: () => number = Date.now) {}

  private roll(day: Day) {
    if (this.dayId === day.id) return;
    this.dayId = day.id;
    this.total = 0;
    this.visitors.clear();
  }

  async reserve(day: Day, visitor: string, units: number, cap: number, visitorCap: number, totalCap: number): Promise<Reservation> {
    this.roll(day);
    if (this.allDays + units > totalCap) return "total";
    const spent = this.visitors.get(visitor) ?? 0;
    if (this.total + units > cap) return "daily";
    if (spent + units > visitorCap) return "visitor";
    this.total += units;
    this.allDays += units;
    this.visitors.set(visitor, spent + units);
    return "held";
  }

  async settle(day: Day, visitor: string, delta: number) {
    if (day.id !== this.dayId || this.now() >= day.expiresAt) return;
    this.total += delta;
    this.allDays += delta;
    this.visitors.set(visitor, (this.visitors.get(visitor) ?? 0) + delta);
  }

  async spent(day: Day) {
    this.roll(day);
    return this.total;
  }

  async spentEver() {
    return this.allDays;
  }

  async check(key: string, max: number, windowMs: number, now: number) {
    if (now >= this.sweepAt) {
      for (const [k, entry] of this.hits) if (entry.until <= now) this.hits.delete(k);
      this.sweepAt = now + 60_000;
    }
    const recent = (this.hits.get(key)?.times ?? []).filter((time) => now - time < windowMs);
    if (recent.length >= max) return recent[0] + windowMs - now;
    recent.push(now);
    this.hits.set(key, { until: now + windowMs, times: recent });
    return 0;
  }
}

const RESERVE = `
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
if now >= tonumber(ARGV[4]) then return 3 end
local units = tonumber(ARGV[1])
if tonumber(redis.call('GET', KEYS[3]) or '0') + units > tonumber(ARGV[5]) then return 4 end
if tonumber(redis.call('GET', KEYS[1]) or '0') + units > tonumber(ARGV[2]) then return 1 end
if tonumber(redis.call('GET', KEYS[2]) or '0') + units > tonumber(ARGV[3]) then return 2 end
for _, key in ipairs(KEYS) do
  redis.call('INCRBY', key, ARGV[1])
  if key ~= KEYS[3] then redis.call('PEXPIREAT', key, ARGV[4]) end
end
return 0
`;

const SETTLE = `
if redis.call('EXISTS', KEYS[1], KEYS[2]) == 2 then
  for _, key in ipairs(KEYS) do redis.call('INCRBY', key, ARGV[1]) end
end
return 0
`;

const CHECK = `
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
local window = tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then
  return tonumber(redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')[2]) + window - now
end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
return 0
`;

const dailyKey = (day: Day) => `harbhasha:{budget-${day.id}}`;
const TOTAL_KEY = "harbhasha:budget-total";
const budgetKeys = (day: Day, visitor: string) => [dailyKey(day), `${dailyKey(day)}:visitor:${visitor}`, TOTAL_KEY];

export class RedisLimitStore implements LimitStore {
  constructor(private readonly url: string, private readonly token: string) {}

  private async eval(script: string, keys: string[], ...args: (number | string)[]): Promise<number> {
    try {
      if (new URL(this.url).protocol !== "https:") throw new StoreUnavailable();
      const response = await fetch(this.url, {
        method: "POST",
        headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json" },
        body: JSON.stringify(["EVAL", script, keys.length, ...keys, ...args.map(String)]),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(2_000),
      });
      if (!response.ok) throw new StoreUnavailable();
      const { result, error } = await response.json();
      if (error || !Number.isSafeInteger(result)) throw new StoreUnavailable();
      return result;
    } catch {
      throw new StoreUnavailable();
    }
  }

  async reserve(day: Day, visitor: string, units: number, cap: number, visitorCap: number, totalCap: number): Promise<Reservation> {
    const result = await this.eval(RESERVE, budgetKeys(day, visitor), units, cap, visitorCap, day.expiresAt, totalCap);
    if (result === 0) return "held";
    if (result === 1) return "daily";
    if (result === 2) return "visitor";
    if (result === 4) return "total";
    throw new StoreUnavailable();
  }

  async settle(day: Day, visitor: string, delta: number) {
    await this.eval(SETTLE, budgetKeys(day, visitor), delta);
  }

  spent(day: Day) {
    return this.eval("return tonumber(redis.call('GET', KEYS[1]) or '0')", [dailyKey(day)]);
  }

  spentEver() {
    return this.eval("return tonumber(redis.call('GET', KEYS[1]) or '0')", [TOTAL_KEY]);
  }

  check(key: string, max: number, windowMs: number) {
    return this.eval(CHECK, [`harbhasha:rate:${key}`], windowMs, max, randomUUID());
  }
}
