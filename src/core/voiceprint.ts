/**
 * What one voice sounds like, in 16 numbers: its pitch, and the shape of its spectrum. Plain signal processing with no
 * model to download, so it runs in the browser in a few milliseconds and the voiceprint never leaves the device.
 */
export interface Voiceprint {
  /** Median pitch of the voiced sound, in Hz. */
  pitch: number;
  /** The tenth percentile. It stays near a person's natural pitch even when they shout. */
  low: number;
  /** Average mel cepstrum, coefficients 1 to 14. */
  shape: number[];
  /** How much clear voice this was measured from. */
  voicedMs: number;
}

const RATE = 16_000;
const FRAME = 512;
const HOP = 160;
const BANDS = 26;
const SHAPE = 14;
const LOWEST_HZ = 70;
const HIGHEST_HZ = 420;
/** Pitch is looked for at 8 kHz, which is plenty and four times cheaper. */
const HALF = RATE / 2;
const PITCH_WINDOW = 320;
/** Below this, the frame is breath, crowd or a bat, not a voice. */
const CLEAR = 0.55;

const hann = Float64Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));
const mel = (hz: number) => 1127 * Math.log(1 + hz / 700);
const hz = (m: number) => 700 * (Math.exp(m / 1127) - 1);

/** Band edges between 100 Hz and 7 kHz, as positions in the spectrum. */
const edges = Array.from({ length: BANDS + 2 }, (_, i) => (hz(mel(100) + ((mel(7000) - mel(100)) * i) / (BANDS + 1)) * FRAME) / RATE);
const cosines = Array.from({ length: SHAPE }, (_, k) => Array.from({ length: BANDS }, (_, b) => Math.cos((Math.PI * (k + 1) * (b + 0.5)) / BANDS)));

/** In-place FFT, length a power of two. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = (-2 * Math.PI) / size;
    for (let k = 0; k < size / 2; k++) {
      const c = Math.cos(step * k);
      const s = Math.sin(step * k);
      for (let a = k; a < n; a += size) {
        const b = a + size / 2;
        const x = re[b] * c - im[b] * s;
        const y = re[b] * s + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}

/** Pitch by autocorrelation, or 0 when the frame has none. Takes the shortest period that fits nearly as well as the best. */
function pitchAt(x: Float32Array, at: number): number {
  const from = Math.floor(HALF / HIGHEST_HZ);
  const to = Math.ceil(HALF / LOWEST_HZ);
  if (at + PITCH_WINDOW + to >= x.length) return 0;
  let energy = 0;
  for (let i = 0; i < PITCH_WINDOW; i++) energy += x[at + i] ** 2;
  const fit = new Float64Array(to + 2);
  let best = 0;
  for (let lag = from; lag <= to; lag++) {
    let both = 0;
    let other = 0;
    for (let i = 0; i < PITCH_WINDOW; i++) {
      both += x[at + i] * x[at + i + lag];
      other += x[at + i + lag] ** 2;
    }
    fit[lag] = both / Math.sqrt(energy * other + 1e-12);
    best = Math.max(best, fit[lag]);
  }
  if (best < CLEAR) return 0;
  for (let lag = from + 1; lag < to; lag++) {
    if (fit[lag] > best * 0.92 && fit[lag] >= fit[lag - 1] && fit[lag] >= fit[lag + 1]) return HALF / lag;
  }
  return 0;
}

/** How far apart the steps of a pitch track are. */
export const TRACK_MS = 10;

export const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];

/** Pitch in Hz (0 where there is no clear voice) and level in dB for every 10 ms of `samples`, mono at 16 kHz. */
export function pitchTrack(samples: Float32Array): { hz: number[]; db: number[] } {
  const half = halved(samples);
  const usual = half.reduce((sum, v) => sum + v * v, 0) / Math.max(1, half.length);
  const step = (HALF * TRACK_MS) / 1000;
  const hz: number[] = [];
  const db: number[] = [];
  for (let at = 0; at < half.length; at += step) {
    // The window is centred on the step.
    const from = Math.max(0, at - PITCH_WINDOW / 2);
    let energy = 0;
    for (let i = from; i < Math.min(half.length, from + PITCH_WINDOW); i++) energy += half[i] ** 2;
    energy /= PITCH_WINDOW;
    db.push(10 * Math.log10(energy + 1e-9));
    hz.push(energy < usual * 0.08 ? 0 : pitchAt(half, from));
  }
  return { hz, db };
}

function halved(samples: Float32Array): Float32Array {
  const half = new Float32Array(samples.length >> 1);
  for (let i = 0; i < half.length; i++) half[i] = (samples[2 * i] + samples[2 * i + 1]) / 2;
  return half;
}

/** `samples` are mono at 16 kHz, from -1 to 1. Null when there is too little clear voice to tell. */
export function voiceprint(samples: Float32Array, minVoicedMs = 300): Voiceprint | null {
  const half = halved(samples);
  const usual = half.reduce((sum, v) => sum + v * v, 0) / Math.max(1, half.length);
  const pitches: number[] = [];
  const total = new Float64Array(SHAPE);
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  const bands = new Float64Array(BANDS);
  for (let at = 0; at + FRAME <= samples.length; at += HOP) {
    let energy = 0;
    for (let i = at >> 1; i < (at + FRAME) >> 1; i++) energy += half[i] ** 2;
    if (energy / (FRAME / 2) < usual * 0.15) continue;
    const pitch = pitchAt(half, at >> 1);
    if (!pitch) continue;
    pitches.push(pitch);

    for (let i = 0; i < FRAME; i++) {
      re[i] = (samples[at + i] - (i ? 0.95 * samples[at + i - 1] : 0)) * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      const [lo, mid, hi] = [edges[b], edges[b + 1], edges[b + 2]];
      let power = 0;
      for (let k = Math.ceil(lo); k <= hi; k++) power += (re[k] ** 2 + im[k] ** 2) * (k < mid ? (k - lo) / (mid - lo) : (hi - k) / (hi - mid));
      bands[b] = Math.log(power + 1e-9);
    }
    for (let k = 0; k < SHAPE; k++) {
      let c = 0;
      for (let b = 0; b < BANDS; b++) c += bands[b] * cosines[k][b];
      total[k] += c / BANDS;
    }
  }
  const voicedMs = (pitches.length * HOP * 1000) / RATE;
  if (voicedMs < minVoicedMs) return null;
  const sorted = [...pitches].sort((a, b) => a - b);
  const part = (q: number) => sorted[Math.floor(q * (sorted.length - 1))];
  return { pitch: part(0.5), low: part(0.1), shape: Array.from(total, (v) => v / pitches.length), voicedMs };
}
