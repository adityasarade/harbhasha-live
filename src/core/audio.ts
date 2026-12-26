/** Durations read from the bytes themselves, so fitting never trusts a guess. */

const tag = (view: DataView, at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));

export interface WavInfo {
  durationMs: number;
  sampleRate: number;
  channels: number;
}

/** Null when the bytes are not a readable PCM WAV. */
export function wavInfo(bytes: Uint8Array): WavInfo | null {
  if (bytes.byteLength < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (tag(view, 0) !== "RIFF" || tag(view, 8) !== "WAVE") return null;
  let bytesPerSecond = 0;
  let sampleRate = 0;
  let channels = 0;
  for (let at = 12; at + 8 <= bytes.byteLength; ) {
    const name = tag(view, at);
    const size = view.getUint32(at + 4, true);
    if (name === "fmt " && at + 24 <= bytes.byteLength) {
      channels = view.getUint16(at + 10, true);
      sampleRate = view.getUint32(at + 12, true);
      // Worked out rather than read, because the header's own figure can be wrong or forged.
      bytesPerSecond = (sampleRate * channels * view.getUint16(at + 22, true)) / 8;
    } else if (name === "data") {
      if (!bytesPerSecond) return null;
      // Streamed WAVs carry a placeholder size, so never believe more than is really there.
      return { durationMs: (Math.min(size, bytes.byteLength - at - 8) / bytesPerSecond) * 1000, sampleRate, channels };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

const MP3_RATES = [44100, 48000, 32000];
const MP3_KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MP3_KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

/** Adds up the frames of a layer III file. */
function mp3Ms(bytes: Uint8Array): number {
  let at = 0;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    at = 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]);
  }
  let ms = 0;
  while (at + 4 <= bytes.length) {
    const version = (bytes[at + 1] >> 3) & 3; // 3 = MPEG 1, 2 = MPEG 2, 0 = MPEG 2.5
    const layer = (bytes[at + 1] >> 1) & 3;
    const kbps = (version === 3 ? MP3_KBPS_V1 : MP3_KBPS_V2)[bytes[at + 2] >> 4];
    const base = MP3_RATES[(bytes[at + 2] >> 2) & 3];
    if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0 || version === 1 || layer !== 1 || !kbps || !base) {
      at++;
      continue;
    }
    const rate = base / (version === 3 ? 1 : version === 2 ? 2 : 4);
    const samples = version === 3 ? 1152 : 576;
    ms += (samples / rate) * 1000;
    at += Math.floor(((samples / 8) * kbps * 1000) / rate) + ((bytes[at + 2] >> 1) & 1);
  }
  return ms;
}

export function audioMs(base64: string, mime: "audio/mpeg" | "audio/wav"): number {
  const bytes = bytesOf(base64);
  return Math.round(mime === "audio/wav" ? (wavInfo(bytes)?.durationMs ?? 0) : mp3Ms(bytes));
}

/** 16-bit PCM, mono. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const ascii = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  }
  return bytes;
}

/** The sound in a 16-bit PCM WAV, mixed to one channel. Null for anything else. */
export function samplesOf(bytes: Uint8Array): { samples: Float32Array; rate: number } | null {
  const info = wavInfo(bytes);
  if (!info || !info.channels) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 12, bits = 0; at + 8 <= bytes.byteLength; ) {
    const name = tag(view, at);
    const size = view.getUint32(at + 4, true);
    if (name === "fmt ") bits = view.getUint16(at + 22, true);
    if (name === "data") {
      if (bits !== 16) return null;
      const { channels, sampleRate: rate } = info;
      const count = Math.floor(Math.min(size, bytes.byteLength - at - 8) / 2 / channels);
      const samples = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < channels; c++) samples[i] += view.getInt16(at + 8 + (i * channels + c) * 2, true) / 32768 / channels;
      }
      return { samples, rate };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

export const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

export function base64Of(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
