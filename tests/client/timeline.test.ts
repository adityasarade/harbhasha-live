import { describe, expect, it } from "vitest";
import { DubTimeline, layOut, type Placement } from "../../src/client/timeline";

const dub = (id: string, dueMs: number, durationMs = 2000) => ({ id, dueMs, durationMs });
const starts = (t: DubTimeline) => Object.fromEntries(t.all.map((p) => [p.id, p.startMs]));

describe("DubTimeline", () => {
  it("plays a dub that arrives in time exactly when it is due", () => {
    const t = new DubTimeline();
    expect(t.add(dub("a", 10_000), 4000)).toEqual([{ ...dub("a", 10_000), startMs: 10_000, endMs: 12_000, lateMs: 0 }]);
  });

  it("plays a late dub at once and reports how late it is", () => {
    const [p] = new DubTimeline().add(dub("a", 10_000), 11_400)!;
    expect(p).toMatchObject({ startMs: 11_400, lateMs: 1400 });
  });

  it("queues a dub behind one that is still talking", () => {
    const t = new DubTimeline();
    t.add(dub("a", 10_000, 3000), 5000);
    const [b] = t.add(dub("b", 12_000), 6000)!;
    expect(b).toMatchObject({ startMs: 13_000, lateMs: 1000 });
  });

  it("catches up after a gap", () => {
    const t = new DubTimeline();
    t.add(dub("a", 10_000, 4000), 0);
    t.add(dub("b", 12_000, 1000), 0);
    const [c] = t.add(dub("c", 20_000), 0)!;
    expect(c.lateMs).toBe(0);
  });

  it("restores the spoken order when replies arrive out of order", () => {
    const t = new DubTimeline();
    t.add(dub("second", 12_000), 5000);
    const moved = t.add(dub("first", 11_000, 3000), 6000);
    expect(moved!.map((p) => p.id)).toEqual(["first", "second"]);
    expect(starts(t)).toEqual({ first: 11_000, second: 14_000 });
  });

  it("never moves a dub that has started", () => {
    const t = new DubTimeline();
    t.add(dub("b", 12_000, 3000), 5000);
    expect(t.add(dub("a", 10_000), 13_000)).toBeNull();
    expect(t.add(dub("c", 12_500), 13_000)).toMatchObject([{ id: "c", startMs: 15_000, lateMs: 2500 }]);
    expect(starts(t).b).toBe(12_000);
  });

  it("does not report dubs whose time did not change", () => {
    const t = new DubTimeline();
    t.add(dub("c", 30_000), 0);
    expect(t.add(dub("a", 10_000), 0)!.map((p) => p.id)).toEqual(["a"]);
  });

  it("remembers the latest started dub after pruning finished placements", () => {
    const t = new DubTimeline();
    t.add({ ...dub("new", 10_000), order: 2 }, 0);
    t.prune(13_000);
    expect(t.all).toEqual([]);
    expect(t.add({ ...dub("old", 10_000), order: 1 }, 15_000)).toBeNull();
    expect(t.add(dub("next", 14_000), 15_000)).toMatchObject([{ id: "next", startMs: 15_000 }]);
  });

  it("never overlaps, whatever order and time things arrive in", () => {
    const t = new DubTimeline();
    const order = [3, 0, 4, 1, 7, 2, 6, 5];
    order.forEach((n, i) => t.add(dub(`${n}`, 10_000 + n * 1500, 1000 + ((n * 700) % 2500)), 8000 + i * 250));
    const sorted = [...t.all].sort((a, b) => a.startMs - b.startMs);
    expect(sorted).toHaveLength(8);
    sorted.slice(1).forEach((p, i) => expect(p.startMs).toBeGreaterThanOrEqual(sorted[i].endMs));
    expect(sorted.every((p) => p.lateMs >= 0)).toBe(true);
  });

  it("never overlaps across staggered replies, including when one misses its turn", () => {
    const timeline = new DubTimeline();
    const placements = new Map<string, Placement>();
    const order = [3, 0, 4, 1, 7, 2, 6, 5];
    const missed: number[] = [];
    order.forEach((n, i) => {
      const changes = timeline.add(dub(`${n}`, 10_000 + n * 1500, 1000 + ((n * 700) % 2500)), 9000 + i * 1300);
      if (!changes) missed.push(n);
      else for (const p of changes) placements.set(p.id, p);
    });
    expect(missed).toEqual([2]);
    const sorted = [...placements.values()].sort((a, b) => a.startMs - b.startMs);
    expect(sorted.map((p) => p.id)).toEqual(["0", "1", "3", "4", "5", "6", "7"]);
    sorted.slice(1).forEach((p, i) => expect(p.startMs).toBeGreaterThanOrEqual(sorted[i].endMs));
    expect(sorted.every((p) => p.lateMs >= 0)).toBe(true);
  });
});

describe("layOut", () => {
  it("lays out a recorded show without overlap", () => {
    expect(layOut([dub("b", 1500), dub("a", 0)]).map((p) => [p.id, p.startMs, p.lateMs])).toEqual([
      ["a", 0, 0],
      ["b", 2000, 500],
    ]);
  });
});
