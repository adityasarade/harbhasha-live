import { describe, expect, it } from "vitest";
import { LineCutter, type CutLine } from "../../src/client/lineCutter";

const RATE = 16_000;

/** Speech-like sound: a tone that dips four times a second, as syllables do. */
const speech = (ms: number, level = 0.2, dip = 0.05) =>
  Float32Array.from({ length: (RATE * ms) / 1000 }, (_, i) => {
    const t = i / RATE;
    const syllable = dip + (1 - dip) * Math.abs(Math.sin(2 * Math.PI * 2 * t));
    return level * syllable * Math.sin(2 * Math.PI * 200 * t);
  });

let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const noise = (ms: number, level: number) => Float32Array.from({ length: (RATE * ms) / 1000 }, () => random() * level);
const mix = (a: Float32Array, b: Float32Array) => a.map((x, i) => x + (b[i] ?? 0));

function run(parts: Float32Array[], cutter = new LineCutter(RATE), chunk = 2048): CutLine[] {
  const all = Float32Array.from(parts.flatMap((p) => [...p]));
  const out: CutLine[] = [];
  for (let i = 0; i < all.length; i += chunk) out.push(...cutter.push(all.slice(i, i + chunk), (i / RATE) * 1000));
  const last = cutter.flush();
  if (last) out.push(last);
  return out;
}

describe("LineCutter", () => {
  it("cuts two lines at the pause and times them", () => {
    const lines = run([noise(1000, 0.002), speech(2000), noise(800, 0.002), speech(1500), noise(1000, 0.002)]);
    expect(lines).toHaveLength(2);
    expect(Math.abs(lines[0].startMs - 1000)).toBeLessThan(300);
    expect(Math.abs(lines[0].endMs - 3000)).toBeLessThan(300);
    expect(Math.abs(lines[1].startMs - 3800)).toBeLessThan(300);
    expect(lines[0].samples.length).toBe(((lines[0].endMs - lines[0].startMs) / 1000) * RATE);
  });

  it("loses nothing when the commentator starts at once", () => {
    const [line] = run([speech(2000), noise(1000, 0.002)]);
    expect(line.startMs).toBeLessThan(150);
  });

  it("keeps a short breath inside one line", () => {
    expect(run([noise(500, 0.002), speech(1000), noise(300, 0.002), speech(1000), noise(900, 0.002)])).toHaveLength(1);
  });

  it("ignores silence, steady crowd noise and a single thud", () => {
    expect(run([new Float32Array(RATE * 3)])).toHaveLength(0);
    expect(run([noise(6000, 0.05)])).toHaveLength(0);
    expect(run([noise(1000, 0.002), speech(100), noise(1000, 0.002)])).toHaveLength(0);
  });

  it("adapts when the crowd gets louder, and still hears the commentator", () => {
    const crowd = noise(16_000, 0.03);
    const voice = Float32Array.from([...new Float32Array(RATE * 8), ...speech(2000, 0.4), ...new Float32Array(RATE * 6)]);
    const lines = run([noise(2000, 0.001), mix(voice, crowd)]);
    const spoken = lines.find((l) => l.startMs > 9000 && l.startMs < 10_500);
    expect(spoken).toBeDefined();
    expect(spoken!.endMs).toBeLessThan(13_000);
  });

  it("forces a cut near 12 seconds, at the quietest moment, and loses nothing", () => {
    const before = speech(10_000);
    const lines = run([noise(500, 0.002), before, noise(200, 0.002), speech(6000), noise(900, 0.002)]);
    expect(lines).toHaveLength(2);
    expect(Math.abs(lines[0].endMs - 10_600)).toBeLessThan(150);
    expect(lines[1].startMs).toBe(lines[0].endMs);
    expect(lines.every((l) => l.endMs - l.startMs <= 12_000)).toBe(true);
  });

  it("gives the same answer whatever the chunk size", () => {
    const parts = [noise(600, 0.002), speech(1800), noise(900, 0.002)];
    const a = run(parts, new LineCutter(RATE), 128);
    const b = run(parts, new LineCutter(RATE), 5000);
    expect(a.map((l) => l.samples.length)).toEqual(b.map((l) => l.samples.length));
    expect(a[0].startMs).toBeCloseTo(b[0].startMs, 3);
  });
});
