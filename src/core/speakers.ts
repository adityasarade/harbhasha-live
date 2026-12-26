/**
 * Who is talking. Each line's voiceprint is matched to the people heard so far, so each keeps one dubbing voice.
 *
 * Fitted on 27 December 2026 to 1,341 clips of 89 synthetic voices, clean, through a phone, and under crowd noise. On voices
 * left out of the fit, 97 of 100 lines were rightly called a man's or a woman's, with pitch alone 86. On ten minutes of
 * real commentary by two men, 65 of 65 were. Two people of the same sex on one microphone are much harder to tell
 * apart, so a second one is only added on repeated evidence, and the page lets the crew correct any of it.
 */
import type { Speaker } from "./types";
import { voiceprint, type Voiceprint } from "./voiceprint";

export type Sounds = Speaker["sounds"];

export interface Person {
  /** 1, 2, 3 in order of first being heard. */
  id: number;
  sounds: Sounds;
  /** Set by hand, so later lines do not change it. */
  fixed?: boolean;
  lines: number;
}

const BIAS = -0.527;
/** Log odds that a voice is a woman's: pitch in octaves, then the shape of the spectrum. */
const WOMAN = [1.637, 2.37, 0.635, 1.238, -0.183, -1.118, 2.586, -0.987, 1.923, -1.447, -0.795, -2.585, -1.079, 5.77, -7.454, -1.392];
/** Turns differences between two voiceprints into a distance where 1 is about how much one voice varies between lines. */
const SPREAD = [
  [2.242, -0.645, 0.334, 0.461, 0.225, 0.376, 0.394, 0.352, 1.071, 0.236, -0.653, -0.628, -0.471, -0.08, 0.272, -0.09],
  [0, 1.815, 0.261, 0.132, -0.105, 0.556, 0.335, 0.46, 0.847, 0.358, 0.238, -0.719, -0.825, -0.24, 0.168, 0.046],
  [0, 0, 1.567, 0.218, -0.519, -0.226, -1.43, -0.466, -0.424, -0.278, -0.096, -0.75, -0.288, -0.927, -0.503, -0.03],
  [0, 0, 0, 1.813, -0.268, -1.141, 0.05, -0.92, -1.094, -0.223, 0.098, -0.298, 0.166, -0.985, 0.13, 0.451],
  [0, 0, 0, 0, 2.109, -0.309, -0.313, 0.679, -1.377, 0.189, 1.023, 0.2, 0.011, -0.961, -0.268, -0.639],
  [0, 0, 0, 0, 0, 2.424, 0.608, -0.724, -0.975, 0.057, 0.07, 0.34, 0.842, -0.762, -1.555, 0.583],
  [0, 0, 0, 0, 0, 0, 4.312, 0.755, -1.526, 0.054, -0.822, -0.303, 0.063, 0.395, 0.43, -0.291],
  [0, 0, 0, 0, 0, 0, 0, 4.281, 0.576, -0.896, -0.223, 0.001, -0.506, 0.032, -0.367, -0.733],
  [0, 0, 0, 0, 0, 0, 0, 0, 5.39, 0.128, -1.559, 1.032, -0.272, -1.387, -0.368, -0.156],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 5.256, 0.521, -0.505, -0.274, -0.155, -0.587, 0.064],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5.654, 1.35, -1.441, -0.81, 0.654, -0.026],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5.847, 0.458, -1.579, -0.883, 0.269],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 6.082, 0.278, -0.808, -2.313],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 6.094, -0.984, -1.389],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5.94, -1.817],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 6.573],
];

const features = (v: Voiceprint) => [Math.log2(v.pitch / 180), Math.log2(v.low / 150), ...v.shape];
const womanOdds = (x: number[]) => x.reduce((sum, v, i) => sum + v * WOMAN[i], BIAS);
const place = (x: number[]) => SPREAD.map((row) => row.reduce((sum, w, i) => sum + w * x[i], 0));
const apart = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));

export const soundsLike = (v: Voiceprint): Sounds => (womanOdds(features(v)) > 0 ? "woman" : "man");

/** Further than this from everyone, the voice is someone new. Two clips of one voice are nearer than this about nine times in ten. */
const NEW_VOICE = 2.2;
/** When told how many people there are, a smaller difference is enough until all have been heard. */
const NEW_WHEN_EXPECTED = 1.5;
/** Too short to say anything new about a person. */
const ENOUGH_MS = 700;
/** Old lines fade, so a person who warms up or moves from the microphone is still followed. */
const MEMORY = 12;
export const MAX_PEOPLE = 4;

const RATE = 16_000;
const WINDOW = 1.2 * RATE;
const STEP = 0.3 * RATE;
/** How sure each side must be before one line is cut in two. */
const SURE = 2;

/**
 * Where a man takes over from a woman, or the reverse, inside one line, in samples at 16 kHz. Two people who finish each
 * other's sentences leave no pause for the line cutter. The cut goes at the quietest moment near the change.
 */
export function turnsIn(samples: Float32Array): number[] {
  if (samples.length < 2 * WINDOW) return [];
  const windows: { at: number; odds: number }[] = [];
  for (let at = 0; at + WINDOW <= samples.length; at += STEP) {
    const print = voiceprint(samples.subarray(at, at + WINDOW));
    if (print) windows.push({ at, odds: womanOdds(features(print)) });
  }
  const cuts: number[] = [];
  let from = 0;
  for (let i = 1; i < windows.length; i++) {
    const [before, after] = [windows.slice(from, i), windows.slice(i)];
    // A window that straddles the change says little, so look at the sure ones on each side.
    const last = before.findLast((w) => Math.abs(w.odds) > SURE);
    const next = after.find((w) => Math.abs(w.odds) > SURE);
    if (!last || !next || last.odds > 0 === next.odds > 0) continue;
    const settled = after.filter((w) => w.at >= next.at && w.at <= next.at + STEP * 2);
    if (settled.length < 2 || settled.some((w) => w.odds > 0 !== next.odds > 0)) continue;
    const cut = quietest(samples, last.at + WINDOW / 2, next.at + WINDOW / 2);
    if (cut - (cuts.at(-1) ?? 0) >= WINDOW * 0.7 && samples.length - cut >= WINDOW * 0.7) cuts.push(cut);
    from = windows.indexOf(next);
    i = from;
  }
  return cuts;
}

function quietest(x: Float32Array, from: number, to: number): number {
  const size = RATE / 20;
  let best = Math.round(from);
  let lowest = Infinity;
  for (let at = Math.round(from); at + size <= Math.min(to, x.length); at += size / 5) {
    let energy = 0;
    for (let i = at; i < at + size; i++) energy += x[i] ** 2;
    if (energy < lowest) {
      lowest = energy;
      best = at + size / 2;
    }
  }
  return best;
}

interface Known extends Person {
  at: number[];
  odds: number;
}

export class SpeakerBook {
  private people: Known[] = [];
  /** A possible second voice of a sex already heard. It counts once heard twice. */
  private maybe: number[] | null = null;
  private last = 0;

  /** `expected` is how many people are commentating, or 0 to work it out. */
  constructor(private expected = 0) {}

  get list(): readonly Person[] {
    return this.people;
  }

  expect(count: number) {
    this.expected = count;
  }

  /** Says who spoke this line. Null only while nobody has been heard clearly. */
  hear(print: Voiceprint | null): Person | null {
    if (this.expected === 1 && this.people.length) return this.learn(this.people[0], print);
    if (!print) return this.people.find((p) => p.id === this.last) ?? null;
    const x = features(print);
    const at = place(x);
    const odds = womanOdds(x);
    const sex: Sounds = odds > 0 ? "woman" : "man";
    const ranked = this.people.map((p) => ({ p, far: apart(at, p.at) })).sort((a, b) => a.far - b.far);
    const near = ranked[0];
    if (!near) return this.meet(at, odds);

    const room = this.people.length < (this.expected || MAX_PEOPLE);
    if (room && print.voicedMs >= ENOUGH_MS) {
      if (near.far > (this.expected ? NEW_WHEN_EXPECTED : NEW_VOICE)) {
        const newSex = !this.people.some((p) => p.sounds === sex);
        if (this.expected || (newSex && Math.abs(odds) > 1)) return this.meet(at, odds);
        if (this.maybe && apart(at, this.maybe) < NEW_VOICE) {
          this.maybe = null;
          return this.meet(at, odds);
        }
        this.maybe = at;
        // Until then, the closest person of the same sex speaks for them, and learns nothing from it.
        const stand = ranked.find((r) => r.p.sounds === sex)?.p ?? near.p;
        this.last = stand.id;
        stand.lines++;
        return stand;
      }
    }
    return this.learn(near.p, print, at, odds);
  }

  /** Which of the men or the women this is, for choosing a voice. */
  role(id: number): Speaker | undefined {
    const person = this.people.find((p) => p.id === id);
    return person && { sounds: person.sounds, nth: this.people.filter((p) => p.sounds === person.sounds).indexOf(person) };
  }

  /** True once lines may hold more than one kind of voice, so it is worth looking for a change inside one. */
  get mixed(): boolean {
    return new Set(this.people.map((p) => p.sounds)).size > 1;
  }

  /** The crew's correction. */
  set(id: number, sounds: Sounds) {
    const person = this.people.find((p) => p.id === id);
    if (person) Object.assign(person, { sounds, fixed: true });
  }

  private meet(at: number[], odds: number): Known {
    const person: Known = { id: this.people.length + 1, sounds: odds > 0 ? "woman" : "man", lines: 1, at, odds };
    this.people.push(person);
    this.last = person.id;
    return person;
  }

  private learn(p: Known, print: Voiceprint | null, at?: number[], odds?: number): Known {
    p.lines++;
    this.last = p.id;
    if (!print || print.voicedMs < ENOUGH_MS) return p;
    const x = features(print);
    const share = 1 / Math.min(MEMORY, p.lines);
    const here = at ?? place(x);
    p.at = p.at.map((v, i) => v + (here[i] - v) * share);
    p.odds += ((odds ?? womanOdds(x)) - p.odds) * share;
    if (!p.fixed) p.sounds = p.odds > 0 ? "woman" : "man";
    return p;
  }
}
