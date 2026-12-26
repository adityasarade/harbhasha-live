export const AUDIO_RATE = 48_000;
export const toSamples = (ms: number) => Math.round(ms * AUDIO_RATE / 1000);
export const toMs = (samples: number) => samples * 1000 / AUDIO_RATE;

export function placeDub(sourceStart: number, length: number, previousEnd: number, committedThrough = 0) {
  const start = Math.max(sourceStart, previousEnd, committedThrough);
  return { start, end: start + length, drift: start - sourceStart };
}

export interface Dub {
  start: number;
  end: number;
  pcm: Buffer;
}

export function mixBed(start: number, bed: Buffer, dubs: readonly Dub[]): Buffer {
  const mixed = Buffer.from(bed);
  for (const dub of dubs) {
    const first = Math.max(start, dub.start);
    const last = Math.min(start + bed.length / 2, dub.end);
    for (let sample = first; sample < last; sample++) {
      const offset = (sample - start) * 2;
      const duck = 1 - 0.78 * Math.min(1, (sample - dub.start + 1) / 480, (dub.end - sample) / 480);
      const value = Math.round(mixed.readInt16LE(offset) * duck) + dub.pcm.readInt16LE((sample - dub.start) * 2);
      mixed.writeInt16LE(Math.max(-32768, Math.min(32767, value)), offset);
    }
  }
  return mixed;
}
