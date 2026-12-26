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
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return Math.round(mime === "audio/wav" ? (wavInfo(bytes)?.durationMs ?? 0) : mp3Ms(bytes));
}
