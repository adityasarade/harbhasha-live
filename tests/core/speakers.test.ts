import { describe, expect, it } from "vitest";
import { SpeakerBook, soundsLike, turnsIn } from "../../src/core/speakers";
import { voiceprint } from "../../src/core/voiceprint";
import { defaultVoice, isVoice, VOICES } from "../../src/core/voices";
import type { LangCode } from "../../src/core/types";

const RATE = 16_000;

/** A buzz at the voice's pitch through four resonances, moving between vowels. `size` stretches the throat: under 1 is a woman's. */
function voice(pitch: number, size: number, seconds: number): Float32Array {
  const out = new Float32Array(seconds * RATE);
  const vowels = [[660, 1100, 2400, 3300], [440, 1900, 2500, 3400], [300, 900, 2200, 3300]];
  let phase = 0;
  let last = 0;
  const memory = Array.from({ length: 4 }, () => [0, 0]);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    phase += (pitch * (1 + 0.12 * Math.sin(t * 5))) / RATE;
    let x = 0;
    if (phase >= 1) {
      phase -= 1;
      x = 1;
    }
    x = last = x + 0.95 * last;
    const [a, b] = [vowels[Math.floor(t * 4) % 3], vowels[Math.floor(t * 4 + 1) % 3]];
    const mix = (t * 4) % 1;
    memory.forEach((m, k) => {
      const hz = (a[k] * (1 - mix) + b[k] * mix) / size;
      const r = Math.exp((-Math.PI * (70 + k * 40)) / RATE);
      const y = (1 - r) * x + 2 * r * Math.cos((2 * Math.PI * hz) / RATE) * m[0] - r * r * m[1];
      m[1] = m[0];
      m[0] = x = y;
    });
    out[i] = x;
  }
  const top = out.reduce((n, v) => Math.max(n, Math.abs(v)), 0);
  return out.map((v) => (v / top) * 0.5);
}

const man = voice(115, 1, 3);
const woman = voice(225, 0.84, 3);

describe("who is speaking", () => {
  it("measures pitch and tells a man from a woman", () => {
    expect(voiceprint(man)!.pitch).toBeGreaterThan(95);
    expect(voiceprint(man)!.pitch).toBeLessThan(135);
    expect(voiceprint(woman)!.pitch).toBeGreaterThan(190);
    expect([soundsLike(voiceprint(man)!), soundsLike(voiceprint(woman)!)]).toEqual(["man", "woman"]);
  });

  it("hears no voice in silence or hiss", () => {
    expect(voiceprint(new Float32Array(RATE))).toBeNull();
    let seed = 1;
    const hiss = Float32Array.from({ length: RATE }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.2);
    expect(voiceprint(hiss)).toBeNull();
  });

  it("keeps two people apart, and gives the first of each sex the first voice", () => {
    const book = new SpeakerBook();
    const said = [man, woman, man, woman].map((line) => book.hear(voiceprint(line))!.id);
    expect(said).toEqual([1, 2, 1, 2]);
    expect([book.role(1), book.role(2)]).toEqual([{ sounds: "man", nth: 0 }, { sounds: "woman", nth: 0 }]);
  });

  it("stays with one person when told there is only one", () => {
    const book = new SpeakerBook(1);
    expect([man, woman, man].map((line) => book.hear(voiceprint(line))!.id)).toEqual([1, 1, 1]);
  });

  it("keeps the crew's correction, whatever it hears later", () => {
    const book = new SpeakerBook();
    book.hear(voiceprint(man));
    book.set(1, "woman");
    book.hear(voiceprint(man));
    expect(book.list[0]).toMatchObject({ sounds: "woman", lines: 2 });
  });

  it("gives a line with no clear voice to whoever spoke last", () => {
    const book = new SpeakerBook();
    expect(book.hear(null)).toBeNull();
    book.hear(voiceprint(man));
    book.hear(voiceprint(woman));
    expect(book.hear(null)!.id).toBe(2);
  });

  it("cuts a line where one takes over from the other, and leaves one person's line whole", () => {
    const both = new Float32Array(man.length + woman.length);
    both.set(man);
    both.set(woman, man.length);
    const cuts = turnsIn(both);
    expect(cuts).toHaveLength(1);
    expect(Math.abs(cuts[0] - man.length) / RATE).toBeLessThan(0.5);
    expect(turnsIn(man)).toEqual([]);
  });
});

describe("a voice for each person", () => {
  const langs = Object.keys(VOICES) as LangCode[];
  it.each(langs)("%s has four different voices that exist", (lang) => {
    const cast = (["man", "woman"] as const).flatMap((sounds) => [0, 1].map((nth) => defaultVoice(lang, "peak", { sounds, nth })!));
    expect(new Set(cast).size).toBe(4);
    expect(cast.every(isVoice)).toBe(true);
    expect(defaultVoice(lang, "peak", { sounds: "man", nth: 3 })).toBe(cast[1]);
  });
});
