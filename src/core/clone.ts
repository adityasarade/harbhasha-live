import { SarvamHttp } from "./sarvam";
import type { LangCode } from "./types";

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
