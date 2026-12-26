import { describe, expect, it } from "vitest";
import { encodeWav, resample, toApiWav } from "../../src/client/wav";

const sine = (hz: number, rate: number, seconds = 1) =>
  Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

describe("wav", () => {
  it("writes a correct 16-bit mono header and clamps samples", () => {
    const wav = encodeWav(Float32Array.from([0, 1, -1, 3]), 16_000);
    const view = new DataView(wav.buffer);
    const text = (at: number) => String.fromCharCode(...wav.slice(at, at + 4));
    expect([text(0), text(8), text(12), text(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(view.getUint32(4, true)).toBe(wav.length - 8);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint32(28, true)).toBe(32_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(8);
    expect([44, 46, 48, 50].map((at) => view.getInt16(at, true))).toEqual([0, 32767, -32768, 32767]);
  });

  it.each([48_000, 44_100])("resamples %i Hz to 16 kHz, keeping speech and removing what would alias", (rate) => {
    expect(resample(sine(440, rate), rate, 16_000)).toHaveLength(16_000);
    expect(rms(resample(sine(440, rate), rate, 16_000))).toBeCloseTo(Math.SQRT1_2, 1);
    expect(rms(resample(sine(12_000, rate), rate, 16_000))).toBeLessThan(0.05);
  });

  it("produces the length the API will measure", () => {
    expect(toApiWav(new Float32Array(48_000 * 2), 48_000)).toHaveLength(44 + 16_000 * 2 * 2);
  });
});
