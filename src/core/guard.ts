/**
 * Spending and request limits for the public demo, which runs on the owner's Sarvam credits.
 *
 * Both limits live in memory, so they are per server instance: two instances can each spend the cap, and a restart
 * forgets the day's total. That is enough for a demo on one instance. To make the cap hard, keep these counters in
 * a shared store such as Redis, and set a spending limit on the Sarvam account as well.
 */

const DAY_MS = 86_400_000;
const INDIA_OFFSET_MS = 5.5 * 3_600_000;

export interface Hold {
  /** Replaces the held estimate with what was really spent. */
  settle(rupees: number): void;
}

/** A daily allowance that resets at midnight in India. */
export class Budget {
  private day = -1;
  private spent = 0;

  constructor(
    readonly cap: number,
    private readonly now: () => number = Date.now,
  ) {}

  private roll() {
    const today = Math.floor((this.now() + INDIA_OFFSET_MS) / DAY_MS);
    if (today !== this.day) {
      this.day = today;
      this.spent = 0;
    }
    return today;
  }

  get today(): number {
    this.roll();
    return this.spent;
  }

  /** Counts the estimate at once, so many requests arriving together cannot all slip under the cap. Null when it would not fit. */
  hold(estimate: number): Hold | null {
    const day = this.roll();
    if (this.spent + estimate > this.cap) return null;
    this.spent += estimate;
    let open = true;
    return {
      settle: (rupees) => {
        if (open && this.roll() === day) this.spent = Math.max(0, this.spent + rupees - estimate);
        open = false;
      },
    };
  }

  /** Milliseconds until the allowance resets. */
  get resetsIn(): number {
    return DAY_MS - ((this.now() + INDIA_OFFSET_MS) % DAY_MS);
  }
}

/** At most `max` calls per key in any window. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** 0 when allowed, otherwise the milliseconds to wait. */
  check(key: string): number {
    const now = this.now();
    if (this.hits.size > 5_000) {
      for (const [k, times] of this.hits) if (now - times[times.length - 1] >= this.windowMs) this.hits.delete(k);
    }
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    const wait = recent.length >= this.max ? recent[0] + this.windowMs - now : 0;
    if (wait === 0) recent.push(now);
    this.hits.set(key, recent);
    return wait;
  }
}
