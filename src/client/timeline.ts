/**
 * Decides when each dub plays in one language.
 *
 * A dub is due when its original line started, plus the hold. If it arrives after that, or the
 * dub before it is still talking, it plays as soon as it can unless a newer line has already
 * started. Two dubs never overlap, and the
 * delay is kept on the placement so the page can show it.
 */

export interface Dub {
  id: string;
  dueMs: number;
  durationMs: number;
  order?: number;
}

export interface Placement extends Dub {
  startMs: number;
  endMs: number;
  lateMs: number;
}

/** Below this nobody can tell, so it is not reported as late. */
export const LATE_MS = 150;

const compare = (a: Dub, b: Dub) => a.dueMs - b.dueMs || (a.order ?? 0) - (b.order ?? 0);

/** Places dubs in the order their lines were said, starting no earlier than `fromMs`. */
export function layOut(dubs: readonly Dub[], fromMs = -Infinity): Placement[] {
  let free = fromMs;
  return [...dubs]
    .sort(compare)
    .map((dub) => {
      const startMs = Math.max(dub.dueMs, free);
      free = startMs + dub.durationMs;
      return { ...dub, startMs, endMs: free, lateMs: startMs - dub.dueMs };
    });
}

export class DubTimeline {
  private placed: Placement[] = [];
  private latestStarted: Placement | undefined;

  prune(nowMs: number) {
    for (const p of this.placed) {
      if (p.startMs > nowMs) break;
      if (!this.latestStarted || compare(p, this.latestStarted) > 0) this.latestStarted = p;
    }
    this.placed = this.placed.filter((p) => p.endMs > nowMs);
  }

  /** Returns new and moved placements, or null when newer commentary has started. */
  add(dub: Dub, nowMs: number, leadMs = 0): Placement[] | null {
    this.prune(nowMs);
    if (this.latestStarted && compare(dub, this.latestStarted) < 0) return null;
    const started = this.placed.filter((p) => p.startMs <= nowMs);
    const waiting = this.placed.filter((p) => p.startMs > nowMs);
    const free = Math.max(nowMs + leadMs, ...started.map((p) => p.endMs));
    const next = layOut([...waiting, dub], free);
    const before = new Map(waiting.map((p) => [p.id, p.startMs]));
    this.placed = [...started, ...next];
    return next.filter((p) => before.get(p.id) !== p.startMs);
  }

  get all(): readonly Placement[] {
    return this.placed;
  }

  get endMs(): number {
    return Math.max(this.latestStarted?.endMs ?? 0, ...this.placed.map((p) => p.endMs));
  }
}
