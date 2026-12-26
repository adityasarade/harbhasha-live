/**
 * How a line was said, measured from the commentator's own voice, and the same manner given to the dub.
 *
 * Bulbul reads a line well but in its own way each time: it cannot hear the original. So the rise and fall of the voice, the
 * swell of its loudness and how far a line was drawn out are measured here, always against that person's usual voice, and
 * the dub is bent towards them. Only broad movement is copied, about half a second at a time. Word by word it would be
 * wrong, because another language puts its words in another order.
 */
import { UsualLevel } from "./level";
import { median, pitchTrack, TRACK_MS } from "./voiceprint";

/** Small numbers only. A voice cannot be rebuilt or recognised from them. */
export interface Manner {
  /** Semitones above this person's usual pitch, at even steps from the first sound to the last. */
  pitch: number[];
  /** Decibels above the average of this line, at the same steps. */
  level: number[];
  /** From the first sound to the last. */
  spokenMs: number;
}

export const STEPS = 12;
const RATE = 16_000;

/** How much of the difference is copied. All of it sounds like an impression, and the dub has a melody of its own to keep. */
const SHARE = 0.7;
/** The most the whole line may be raised or lowered, in semitones. Past this a voice sounds processed, sooner when going down. */
const RAISE = 2.5;
const LOWER = 1.5;
/** The most any part of it may move on top of that. */
const SWING = 2;
const LOUDEST = 4;
/** Someone this far above their usual is excited, and a dub that is even more so is left there. */
const EXCITED = 2;
/** A dub that is shorter than a drawn-out line may be stretched this much. */
const SLOWEST = 1.1;
/** A line this much longer than its dub was not drawn out. It had pauses in it. */
const PAUSED = 1.5;
/** Speech is voiced about half the time. Below this share, what was measured is mostly crowd. */
const VOICED = 0.3;
/** Nobody speaks this far from their usual, so it was not a voice. */
const NOT_A_VOICE = 12;

const semitones = (hz: number, from: number) => 12 * Math.log2(hz / from);
const average = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

interface Track {
  /** Hz for each step of TRACK_MS, 0 where there is no clear voice. */
  hz: number[];
  /** dB for the same steps. */
  db: number[];
  first: number;
  last: number;
  middle: number;
}

/** Null when there is too little clear voice to follow. */
function follow(samples: Float32Array): Track | null {
  const { hz: raw, db } = pitchTrack(samples);
  const voiced = raw.filter((v) => v > 0);
  if (voiced.length * TRACK_MS < 400) return null;
  const middle = median(voiced);
  // A frame an octave out is a mistake of the measuring, not of the voice.
  const hz = raw.map((v, i) => {
    if (!v) return 0;
    const near = raw.slice(Math.max(0, i - 3), i + 4).filter((x) => x > 0);
    const m = median(near);
    return near.length >= 3 && Math.abs(semitones(m, middle)) < 11 ? m : 0;
  });
  const first = hz.findIndex((v) => v > 0);
  const last = hz.findLastIndex((v) => v > 0);
  const clear = hz.filter((v) => v > 0).length;
  return last - first < 20 || clear < VOICED * (last - first) ? null : { hz, db, first, last, middle };
}

/** The broad movement of `values` between two frames, leaving out the ones that are null. */
function broad(values: (number | null)[], first: number, last: number): number[] {
  const width = (last - first) / STEPS;
  return Array.from({ length: STEPS }, (_, s) => {
    const centre = first + (s + 0.5) * width;
    let sum = 0;
    let weight = 1e-9;
    for (let i = first; i <= last; i++) {
      const v = values[i];
      if (v === null) continue;
      const w = Math.exp(-0.5 * ((i - centre) / width) ** 2);
      sum += v * w;
      weight += w;
    }
    return sum / weight;
  });
}

function measure(track: Track, usualHz: number): { pitch: number[]; level: number[] } {
  const { hz, db, first, last } = track;
  const voicedDb = hz.map((v, i) => (v ? db[i] : null));
  const spoken = voicedDb.filter((v) => v !== null);
  const usualDb = average(spoken);
  return {
    pitch: broad(hz.map((v) => (v ? semitones(v, usualHz) : null)), first, last),
    level: broad(voicedDb.map((v) => (v === null ? null : v - usualDb)), first, last),
  };
}

/** Follows one person from line to line, so that "high" means high for them. */
class UsualPitch {
  private recent: number[] = [];

  /** `samples` are mono at 16 kHz. Undefined when the voice was not clear enough to copy. */
  add(samples: Float32Array): Manner | undefined {
    const track = follow(samples);
    if (!track) return undefined;
    // Until two lines have been heard there is no usual, so only the shape of the line is known.
    const usual = this.recent.length < 2 ? track.middle : median(this.recent);
    if (Math.abs(semitones(track.middle, usual)) > NOT_A_VOICE) return undefined;
    this.recent = [...this.recent, track.middle].slice(-12);
    const { pitch, level } = measure(track, usual);
    const round = (x: number[], limit: number) => x.map((v) => Number(clamp(v, -limit, limit).toFixed(1)));
    return { pitch: round(pitch, 24), level: round(level, 24), spokenMs: (track.last - track.first + 1) * TRACK_MS };
  }
}

/** What the microphone knows about one person: how loud and how high they usually are. */
export class UsualVoice {
  private level = new UsualLevel();
  private pitch = new UsualPitch();

  /** One line of theirs, mono at 16 kHz. */
  hear(samples: Float32Array): { voiceDb?: number; manner?: Manner } {
    const voiceDb = this.level.add(Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length));
    const manner = this.pitch.add(samples);
    return { ...(voiceDb === undefined ? {} : { voiceDb }), ...(manner ? { manner } : {}) };
  }
}

/** How far above their usual the person was over the whole line, in semitones. */
export const liftOf = (manner: Manner) => average(manner.pitch);

/** The value at `at`, from 0 to 1, on a line drawn through the middle of each step. */
function along(steps: number[], at: number): number {
  const x = clamp(at * steps.length - 0.5, 0, steps.length - 1);
  const i = Math.min(Math.floor(x), steps.length - 2);
  return steps[i] + (steps[i + 1] - steps[i]) * (x - i);
}

export interface Bend {
  /** Semitones to add at each step. */
  pitch: number[];
  /** dB to add at each step. */
  level: number[];
  /** Length after, over length before. */
  stretch: number;
}

/** What has to change for the dub to be said like the original. `usualHz` is the dubbing voice's own usual pitch. */
export function bendFor(manner: Manner, dub: Track, usualHz: number | undefined, longest = 1): Bend {
  const own = measure(dub, usualHz ?? dub.middle);
  const [wanted, there] = [average(manner.pitch), average(own.pitch)];
  // A voice whose usual is not known keeps its own height and takes only the shape.
  const height = usualHz ? clamp(SHARE * (wanted - there), wanted > EXCITED ? 0 : -LOWER, RAISE) : 0;
  const drawnOut = manner.spokenMs / ((dub.last - dub.first + 1) * TRACK_MS);
  return {
    pitch: manner.pitch.map((want, i) => height + clamp(SHARE * (want - wanted - (own.pitch[i] - there)), -SWING, SWING)),
    level: manner.level.map((want, i) => clamp(SHARE * (want - own.level[i]), -LOUDEST, LOUDEST)),
    stretch: drawnOut > PAUSED ? 1 : clamp(drawnOut, 1, Math.min(SLOWEST, longest)),
  };
}

/**
 * The dub, said in the manner of the original. `samples` are mono at `rate`. Null when the dub has too little clear voice
 * to work with, and then the dub should air as it is. `longest` is how many times its own length there is room for.
 */
export function mimic(samples: Float32Array, rate: number, manner: Manner, usualHz?: number, longest = 1): Float32Array | null {
  const track = follow(to16k(samples, rate));
  if (!track) return null;
  return bend(samples, rate, track, bendFor(manner, track, usualHz, longest));
}

/** The pitch of a clip at even steps, in semitones above `usualHz`. Undefined when there is no clear voice. */
export function contourOf(samples: Float32Array, usualHz: number): number[] | undefined {
  const track = follow(samples);
  return track ? measure(track, usualHz).pitch.map((v) => Number(v.toFixed(1))) : undefined;
}

/** How far above its own usual pitch a dub came back, in semitones. Null when there is no clear voice to tell. */
export function heightOf(samples: Float32Array, rate: number, usualHz: number): number | null {
  const track = follow(to16k(samples, rate));
  return track && semitones(track.middle, usualHz);
}

function to16k(x: Float32Array, rate: number): Float32Array {
  if (rate === RATE) return x;
  const step = rate / RATE;
  return Float32Array.from({ length: Math.floor(x.length / step) }, (_, i) => {
    let sum = 0;
    let n = 0;
    for (let j = Math.floor(i * step); j < Math.max((i + 1) * step, i * step + 1) && j < x.length; j++, n++) sum += x[j];
    return n ? sum / n : 0;
  });
}

/** Where there is no pitch, the sound is moved in pieces this long. */
const PLAIN_MS = 6;

/**
 * Pitch-synchronous overlap and add (TD-PSOLA). The sound is cut into pieces two pitch periods long, each centred on one
 * beat of the voice, and the pieces are laid down closer together or further apart. The pieces themselves are not resampled,
 * so the voice stays the same person's.
 */
function bend(x: Float32Array, rate: number, track: Track, change: Bend): Float32Array {
  const frame = (TRACK_MS / 1000) * rate;
  const hzAt = (at: number) => track.hz[clamp(Math.round(at / frame), 0, track.hz.length - 1)] ?? 0;
  const place = (at: number) => clamp((at / frame - track.first) / (track.last - track.first), 0, 1);
  const plain = (PLAIN_MS / 1000) * rate;

  // One mark for each beat of the voice, on the tallest peak near where the next is due.
  const marks: { at: number; period: number; voiced: boolean }[] = [];
  for (let at = 0; at < x.length; ) {
    const hz = hzAt(at);
    const period = hz ? rate / hz : plain;
    let mark = Math.round(at);
    if (hz) {
      const reach = marks.at(-1)?.voiced ? period * 0.2 : period * 0.5;
      let tallest = -Infinity;
      for (let i = Math.max(0, Math.round(at - reach)); i <= Math.min(x.length - 1, at + reach); i++) {
        if (x[i] > tallest) {
          tallest = x[i];
          mark = i;
        }
      }
    }
    if (marks.length && mark <= marks.at(-1)!.at) mark = marks.at(-1)!.at + Math.max(1, Math.round(period / 2));
    marks.push({ at: mark, period, voiced: hz > 0 });
    at = mark + period;
  }

  const length = Math.round(x.length * change.stretch);
  const out = new Float32Array(length);
  const cover = new Float32Array(length);
  let m = 0;
  for (let to = 0; to < length; ) {
    const from = to / change.stretch;
    while (m + 1 < marks.length && Math.abs(marks[m + 1].at - from) <= Math.abs(marks[m].at - from)) m++;
    const { at, period, voiced } = marks[m];
    const where = place(from);
    const half = Math.round(period);
    const gain = 10 ** (along(change.level, where) / 20);
    const centre = Math.round(to);
    for (let i = -half; i <= half; i++) {
      const source = at + i;
      const target = centre + i;
      if (source < 0 || source >= x.length || target < 0 || target >= length) continue;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / (half + 1));
      out[target] += x[source] * w * gain;
      cover[target] += w;
    }
    to += voiced ? period / 2 ** (along(change.pitch, where) / 12) : period;
  }

  let peak = 0;
  for (let i = 0; i < length; i++) {
    if (cover[i] > 1e-3) out[i] /= Math.max(cover[i], 0.3);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  if (peak > 0.97) for (let i = 0; i < length; i++) out[i] *= 0.97 / peak;
  return out;
}
