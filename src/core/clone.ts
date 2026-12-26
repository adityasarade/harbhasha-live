import { SarvamHttp } from "./sarvam";
import type { LangCode } from "./types";

export const voiceCloningAllowed = () => process.env.ALLOW_VOICE_CLONING === "true";

/** Validate the whole PCM container before trusting the length of its audio. */
export function cloneClipDuration(bytes: ArrayBuffer): number | null {
  if (bytes.byteLength < 44) return null;
  const wav = new DataView(bytes);
  const tag = (at: number) => wav.getUint32(at);
  if (tag(0) !== 0x52494646 || tag(8) !== 0x57415645 || wav.getUint32(4, true) !== bytes.byteLength - 8) return null;

  let rate = 0;
  let frameBytes = 0;
  let dataBytes: number | undefined;
  let at = 12;
  while (at + 8 <= bytes.byteLength) {
    const kind = tag(at);
    const size = wav.getUint32(at + 4, true);
    const end = at + 8 + size + (size % 2);
    if (end > bytes.byteLength) return null;
    if (kind === 0x666d7420) { // fmt
      if (rate || size < 16 || wav.getUint16(at + 8, true) !== 1 || wav.getUint16(at + 22, true) !== 16) return null;
      const channels = wav.getUint16(at + 10, true);
      if (channels !== 1 && channels !== 2) return null;
      frameBytes = channels * 2;
      rate = wav.getUint32(at + 12, true);
      if (!rate || wav.getUint16(at + 20, true) !== frameBytes || wav.getUint32(at + 16, true) !== rate * frameBytes) return null;
    } else if (kind === 0x64617461) { // data
      if (!rate || dataBytes !== undefined || size % frameBytes) return null;
      dataBytes = size;
    }
    at = end;
  }
  return at === bytes.byteLength && dataBytes !== undefined ? (dataBytes / frameBytes / rate) * 1000 : null;
}

/** Saves a cloned voice. The caller must already have the speaker's consent. Never retried, so one click cannot make two voices. */
export async function createVoice(file: Blob, fileName: string, name: string, language: LangCode, signal?: AbortSignal, http = new SarvamHttp()): Promise<string> {
  const out = await http.send<{ data: { voice_id: string } }>("/voices/create", {
    signal,
    timeoutMs: 45_000,
    retry: false,
    form: () => {
      const form = new FormData();
      form.set("file", file, fileName);
      form.set("name", name);
      form.set("language", language);
      return form;
    },
  });
  return out.data.voice_id;
}
