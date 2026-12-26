import { Budget, RateLimiter } from "../../../core/guard";

const number = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return value?.trim() && Number.isFinite(n) && n >= 0 ? n : fallback;
};

interface Limits {
  budget: Budget;
  line: RateLimiter;
  squad: RateLimiter;
  clone: RateLimiter;
}

// Each route is bundled on its own, so a plain module variable would give every route its own budget.
// These still belong to one server instance only: see the note in src/core/guard.ts.
const store = globalThis as typeof globalThis & { harbhashaLimits?: Limits };

export const limits: Limits = (store.harbhashaLimits ??= {
  budget: new Budget(number(process.env.DAILY_RUPEE_CAP, 60)),
  line: new RateLimiter(30, 60_000),
  squad: new RateLimiter(5, 3_600_000),
  clone: new RateLimiter(3, 3_600_000),
});
