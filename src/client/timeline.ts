/**
 * Decides when each dub plays in one language.
 *
 * A dub is due when its original line started, plus the hold. If it arrives after that, or the
 * dub before it is still talking, it plays as soon as it can. Two dubs never overlap, and the
 * delay is kept on the placement so the page can show it.
 */

export interface Dub {
  id: string;
  dueMs: number;
  durationMs: number;
}

export interface Placement extends Dub {
  startMs: number;
  endMs: number;
  lateMs: number;
}

/** Below this nobody can tell, so it is not reported as late. */
export const LATE_MS = 150;

/** Places dubs in the order their lines were said, starting no earlier than `fromMs`. */
export function layOut(dubs: readonly Dub[], fromMs = -Infinity): Placement[] {
  let free = fromMs;
  return [...dubs]
    .sort((a, b) => a.dueMs - b.dueMs)
    .map(({ id, dueMs, durationMs }) => {
      const startMs = Math.max(dueMs, free);
      free = startMs + durationMs;
      return { id, dueMs, durationMs, startMs, endMs: free, lateMs: startMs - dueMs };
    });
}

export class DubTimeline {
  private placed: Placement[] = [];

  /** Adds a dub. Returns every placement that is new or has moved, so the caller can reschedule them. */
  add(dub: Dub, nowMs: number): Placement[] {
    const started = this.placed.filter((p) => p.startMs <= nowMs);
    const waiting = this.placed.filter((p) => p.startMs > nowMs);
    const free = Math.max(nowMs, ...started.map((p) => p.endMs));
    const next = layOut([...waiting, dub], free);
    const before = new Map(waiting.map((p) => [p.id, p.startMs]));
    this.placed = [...started, ...next];
    return next.filter((p) => before.get(p.id) !== p.startMs);
  }

  get all(): readonly Placement[] {
    return this.placed;
  }

  get endMs(): number {
    return Math.max(0, ...this.placed.map((p) => p.endMs));
  }
}
