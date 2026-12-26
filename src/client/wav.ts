/** Turns microphone samples into the 16 kHz mono WAV the API expects. */

import { encodeWav } from "../core/audio";

export { encodeWav };

export const API_SAMPLE_RATE = 16_000;
const ZERO_CROSSINGS = 8;

/** Windowed-sinc resampling. The low-pass keeps hiss above the new range from folding into speech. */
export function resample(input: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return input;
  const step = from / to;
  const cutoff = Math.min(1, to / from);
  const half = Math.ceil(ZERO_CROSSINGS / cutoff);
  const out = new Float32Array(Math.round(input.length / step));
  for (let i = 0; i < out.length; i++) {
    const centre = i * step;
    const first = Math.max(0, Math.ceil(centre - half));
    const last = Math.min(input.length - 1, Math.floor(centre + half));
    let sum = 0;
    let weight = 0;
    for (let j = first; j <= last; j++) {
      const x = j - centre;
      const angle = Math.PI * x * cutoff;
      const sinc = angle === 0 ? 1 : Math.sin(angle) / angle;
      const w = sinc * (0.5 + 0.5 * Math.cos((Math.PI * x) / half));
      sum += input[j] * w;
      weight += w;
    }
    out[i] = weight ? sum / weight : 0;
  }
  return out;
}

export const toApiWav = (samples: Float32Array, sampleRate: number) =>
  encodeWav(resample(samples, sampleRate, API_SAMPLE_RATE), API_SAMPLE_RATE);

export function concat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
