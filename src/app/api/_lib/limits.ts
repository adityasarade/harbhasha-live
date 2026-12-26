import { Budget, MemoryLimitStore, RedisLimitStore, StoreUnavailable } from "../../../core/guard";

const number = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value?.trim() && Number.isSafeInteger(Math.floor(n * 1_000_000)) && n >= 0 ? n : fallback;
};

export const dailyCap = () => number(process.env.DAILY_RUPEE_CAP, 60);
/** Across every day, so a demo left running cannot drain the account. Raise it when more is wanted. */
const totalCap = () => number(process.env.TOTAL_RUPEE_CAP, 500);
export const isVercel = () => Boolean(process.env.VERCEL);

const globals = globalThis as typeof globalThis & { harbhashaLimits?: MemoryLimitStore };

export function limitStore() {
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token, KV_REST_API_URL: kvUrl, KV_REST_API_TOKEN: kvToken } = process.env;
  if (url && token) return new RedisLimitStore(url, token);
  if (kvUrl && kvToken) return new RedisLimitStore(kvUrl, kvToken);
  if (isVercel() || url || token || kvUrl || kvToken) throw new StoreUnavailable();

  // Local routes may be bundled separately.
  return (globals.harbhashaLimits ??= new MemoryLimitStore());
}

export const budget = () => new Budget(limitStore(), dailyCap(), number(process.env.VISITOR_RUPEE_CAP, 15), Date.now, totalCap());

export const rates = {
  line: [30, 60_000],
  /** Lines paid for with the visitor's own key. This only protects the server. */
  ownLine: [60, 60_000],
  key: [10, 600_000],
  squad: [5, 3_600_000],
  clone: [3, 3_600_000],
} as const;
