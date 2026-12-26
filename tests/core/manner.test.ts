import { describe, expect, it } from "vitest";
import { liftOf, mimic, STEPS, UsualVoice, type Manner } from "../../src/core/manner";
import { voiceprint } from "../../src/core/voiceprint";

const RATE = 16_000;
/** Something like a voice: a pulse with overtones, whose pitch and loudness follow the functions given. */
function hum(ms: number, hz: (at: number) => number, loud: (at: number) => number = () => 0.3): Float32Array {
  const n = (ms / 1000) * RATE;
  let phase = 0;
  return Float32Array.from({ length: n }, (_, i) => {
    phase += (2 * Math.PI * hz(i / n)) / RATE;
    let v = 0;
    for (let k = 1; k <= 12; k++) v += Math.cos(k * phase) / k;
    return (v / 3) * loud(i / n);
  });
}
const flat = (over: Partial<Manner> = {}): Manner => ({ pitch: Array(STEPS).fill(0), level: Array(STEPS).fill(0), spokenMs: 2000, ...over });
const lineOf = (samples: Float32Array) => new UsualVoice().hear(samples).manner!;
const slope = (x: number[]) => x.at(-2)! - x[1];

describe("measuring how a line was said", () => {
  it("follows a rising voice, and a swelling one", () => {
    const { pitch, level } = lineOf(hum(2000, (t) => 120 + 60 * t, (t) => 0.1 + 0.4 * t));
    expect(slope(pitch)).toBeGreaterThan(3);
    expect(slope(level)).toBeGreaterThan(5);
  });

  it("measures height against the person's own usual voice", () => {
    const voice = new UsualVoice();
    for (let i = 0; i < 4; i++) voice.hear(hum(1500, () => 200));
    expect(liftOf(voice.hear(hum(1500, () => 252)).manner!)).toBeCloseTo(4, 0);
    expect(Math.abs(liftOf(voice.hear(hum(1500, () => 200)).manner!))).toBeLessThan(0.3);
  });

  it("says nothing when there is no clear voice, or mostly crowd", () => {
    let seed = 1;
    const noise = Float32Array.from({ length: 2 * RATE }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4);
    expect(new UsualVoice().hear(noise).manner).toBeUndefined();
    expect(new UsualVoice().hear(new Float32Array(RATE)).manner).toBeUndefined();
  });
});

describe("saying the dub the same way", () => {
  const dub = hum(2000, () => 135);

  it("rises where the original rose, and stays the same voice", () => {
    const wanted = lineOf(hum(2000, (t) => 110 + 50 * t));
    const said = mimic(dub, RATE, wanted, 135)!;
    expect(slope(lineOf(said).pitch)).toBeGreaterThan(1.5);
    expect(said.length).toBe(dub.length);
  });

  it("lifts the whole line for a raised voice, but only so far", () => {
    const up = voiceprint(mimic(dub, RATE, flat({ pitch: Array(STEPS).fill(9) }), 135)!)!;
    expect(12 * Math.log2(up.pitch / 135)).toBeGreaterThan(1.8);
    expect(12 * Math.log2(up.pitch / 135)).toBeLessThan(3);
  });

  it("never calms a dub down when the commentator was excited", () => {
    const shout = hum(2000, () => 230);
    const said = voiceprint(mimic(shout, RATE, flat({ pitch: Array(STEPS).fill(4) }), 135)!)!;
    expect(said.pitch).toBeGreaterThan(222);
  });

  it("leaves a plain line alone", () => {
    const said = voiceprint(mimic(dub, RATE, flat(), 135)!)!;
    expect(Math.abs(said.pitch - 135)).toBeLessThan(3);
  });

  it("draws a line out when there is room, and not otherwise", () => {
    expect(mimic(dub, RATE, flat({ spokenMs: 2200 }), 135, 1.5)!.length / dub.length).toBeCloseTo(1.1, 1);
    expect(mimic(dub, RATE, flat({ spokenMs: 2200 }), 135, 1)!.length).toBe(dub.length);
    // Twice as long is a line with pauses in it, not a slow one.
    expect(mimic(dub, RATE, flat({ spokenMs: 4000 }), 135, 3)!.length).toBe(dub.length);
  });

  it("does not clip", () => {
    const loud = mimic(hum(2000, () => 135, () => 0.95), RATE, flat({ level: Array.from({ length: STEPS }, (_, i) => i - 5) }), 135)!;
    expect(loud.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThanOrEqual(0.98);
  });

  it("gives up on a dub with no voice in it", () => {
    expect(mimic(new Float32Array(RATE), RATE, flat())).toBeNull();
  });
});
