/**
 * Thin fetch client for the Sarvam APIs this project uses.
 * No Next.js imports: the API routes, the broadcast CLI and the evals all share it.
 */
import type { LangCode } from "./types";

const BASE = "https://api.sarvam.ai";

/** Pay-as-you-go prices in rupees, before GST. Source: docs.sarvam.ai pricing, December 2026. */
export const PRICE = {
  sttPerMinute: 0.49,
  ttsPerChar: 2 / 1000,
  translatePerChar: 2 / 1000,
  chatInPerToken: 10 / 1e6,
  chatOutPerToken: 25 / 1e6,
  prismPerToken: 4 / 1e6,
  parsePerPage: 0.5,
} as const;

export type SarvamErrorKind = "auth" | "credits" | "rate" | "rejected" | "upstream" | "timeout" | "network" | "cancelled";

const MESSAGES: Record<SarvamErrorKind, string> = {
  auth: "The Sarvam API key is missing or not accepted",
  credits: "The Sarvam account has run out of credits",
  rate: "Sarvam's per-minute limit was reached",
  rejected: "Sarvam did not accept this request",
  upstream: "Sarvam is having trouble right now",
  timeout: "Sarvam took too long to answer",
  network: "Could not reach Sarvam",
  cancelled: "Cancelled",
};

/** `message` is always our own wording and safe to show. `detail` holds the upstream body: log it, never send it out. */
export class SarvamError extends Error {
  constructor(
    readonly kind: SarvamErrorKind,
    readonly status?: number,
    readonly detail?: string,
  ) {
    super(MESSAGES[kind]);
    this.name = "SarvamError";
  }
}

export interface Call {
  signal?: AbortSignal;
}

export interface PrismQuestion {
  type: "noul" | "choice";
  instructions: string;
  criteria?: Record<string, string>;
}
export type PrismAnswer = { type: "noul"; noul: number } | { type: "choice"; choice: string; confidence: number; probabilities: Record<string, number> };

export interface SpeakRequest {
  text: string;
  lang: LangCode;
  speaker?: string;
  cloneVoiceId?: string;
  pace?: number;
  pitch?: number;
  loudness?: number;
  temperature?: number;
  /** WAV when the sound will be worked on afterwards. MP3 otherwise, which is six times smaller. */
  format?: "mp3" | "wav";
}

/** What the pipeline needs from Sarvam. Tests pass a fake one. Every result carries its cost in rupees. */
export interface SarvamClient {
  listen(req: { audio: Uint8Array; lang: LangCode | "unknown"; keyterms?: string[]; durationMs: number }, call?: Call): Promise<{ text: string; lang: string | null; rupees: number }>;
  write(req: { system: string; user: string; keys: string[]; maxTokens: number }, call?: Call): Promise<{ lines: Record<string, string>; rupees: number }>;
  judge(req: { state: unknown; questions: Record<string, PrismQuestion> }, call?: Call): Promise<{ answers: Record<string, PrismAnswer>; rupees: number }>;
  translate(req: { text: string; from: LangCode; to: LangCode; colloquial: boolean; gender?: "Male" | "Female" }, call?: Call): Promise<{ text: string; rupees: number }>;
  speak(req: SpeakRequest, call?: Call): Promise<{ base64: string; mime: "audio/mpeg" | "audio/wav"; rupees: number }>;
}

interface SendOptions extends Call {
  method?: "GET" | "POST";
  json?: unknown;
  form?: () => FormData;
  timeoutMs: number;
  /** Set false for calls that must not run twice, such as creating a voice. */
  retry?: boolean;
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
  });

const kindOf = (status: number): SarvamErrorKind => {
  if (status === 401 || status === 403) return "auth";
  if (status === 402) return "credits";
  if (status === 429) return "rate";
  return status >= 500 ? "upstream" : "rejected";
};

export class SarvamHttp {
  constructor(private readonly key: string | undefined = process.env.SARVAM_API_KEY) {}

  /** One request, plus one retry on 429, 5xx or a dropped connection. Timeouts are not retried: a live line cannot wait twice. */
  async send<T>(path: string, options: SendOptions): Promise<T> {
    if (!this.key) throw new SarvamError("auth");
    for (let attempt = 0; ; attempt++) {
      let error: SarvamError;
      let retryAfterMs = 250;
      try {
        const timeout = AbortSignal.timeout(options.timeoutMs);
        const response = await fetch(BASE + path, {
          method: options.method ?? "POST",
          headers: { "api-subscription-key": this.key, ...(options.json === undefined ? {} : { "content-type": "application/json" }) },
          body: options.form ? options.form() : options.json === undefined ? undefined : JSON.stringify(options.json),
          signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
          cache: "no-store",
        });
        if (response.ok) return (await response.json()) as T;
        const after = Number(response.headers.get("retry-after"));
        if (after > 0) retryAfterMs = Math.min(after * 1000, 1500);
        // The detail is logged, so a key echoed back by the server must not be in it.
        error = new SarvamError(kindOf(response.status), response.status, (await response.text()).slice(0, 500).replaceAll(this.key, "[key]"));
      } catch (cause) {
        if (options.signal?.aborted) throw new SarvamError("cancelled");
        const timedOut = cause instanceof Error && cause.name === "TimeoutError";
        error = new SarvamError(timedOut ? "timeout" : "network", undefined, String(cause).replaceAll(this.key, "[key]"));
      }
      const worthRetrying = error.kind === "rate" || error.kind === "upstream" || error.kind === "network";
      if (attempt > 0 || !worthRetrying || options.retry === false) throw error;
      await wait(retryAfterMs, options.signal);
    }
  }
}

const wavFile = (audio: Uint8Array) => new Blob([new Uint8Array(audio)], { type: "audio/wav" });

export function createSarvamClient(key?: string): SarvamClient {
  const http = new SarvamHttp(key);
  return {
    async listen({ audio, lang, keyterms, durationMs }, call) {
      const out = await http.send<{ transcript: string; language_code: string | null }>("/speech-to-text", {
        ...call,
        timeoutMs: 10_000,
        form: () => {
          const form = new FormData();
          form.set("model", "saaras:v4");
          form.set("mode", "transcribe");
          form.set("language_code", lang);
          if (keyterms?.length) form.set("keyterms", JSON.stringify(keyterms.slice(0, 50).map((k) => k.slice(0, 64))));
          form.set("file", wavFile(audio), "line.wav");
          return form;
        },
      });
      return { text: out.transcript?.trim() ?? "", lang: out.language_code, rupees: (durationMs / 60_000) * PRICE.sttPerMinute };
    },

    async write({ system, user, keys, maxTokens }, call) {
      const ask = (model: string) => http.send<{
        choices: { message: { content: string | null } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      }>("/v2/chat/completions", {
        ...call,
        timeoutMs: 8_000,
        retry: false,
        json: {
          model,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          temperature: 0.3,
          max_tokens: maxTokens,
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "lines",
              strict: true,
              schema: {
                type: "object",
                properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])),
                required: keys,
                additionalProperties: false,
              },
            },
          },
        },
      });
      // Each model has its own per-minute limit, so when one is busy the other answers at once. Both cost the same.
      const out = await ask("sarvam-105b-conversations").catch((error) => {
        if (error instanceof SarvamError && ["rate", "upstream", "network"].includes(error.kind)) return ask("sarvam-105b");
        throw error;
      });
      const rupees = (out.usage?.prompt_tokens ?? 0) * PRICE.chatInPerToken + (out.usage?.completion_tokens ?? 0) * PRICE.chatOutPerToken;
      return { lines: parseLines(out.choices?.[0]?.message?.content ?? "", keys), rupees };
    },

    async judge({ state, questions }, call) {
      const out = await http.send<{ answers: Record<string, PrismAnswer>; usage?: { input_tokens?: number } }>("/v2/systemone", {
        ...call,
        timeoutMs: 3_000,
        json: { model: "sarvam-prism", state, questions },
      });
      return { answers: out.answers ?? {}, rupees: (out.usage?.input_tokens ?? 0) * PRICE.prismPerToken };
    },

    async translate({ text, from, to, colloquial, gender }, call) {
      const out = await http.send<{ translated_text: string }>("/translate", {
        ...call,
        timeoutMs: 6_000,
        json: {
          input: text,
          source_language_code: from,
          target_language_code: to,
          model: colloquial ? "mayura:v1" : "sarvam-translate:v1",
          mode: colloquial ? "modern-colloquial" : "formal",
          ...(gender ? { speaker_gender: gender } : {}),
          // Otherwise the colloquial mode leaves half the sentence in English letters.
          ...(colloquial && to !== "en-IN" ? { output_script: "spoken-form-in-native" } : {}),
        },
      });
      return { text: out.translated_text?.trim() ?? "", rupees: text.length * PRICE.translatePerChar };
    },

    async speak({ text, lang, speaker, cloneVoiceId, pace, pitch, loudness, temperature, format = "mp3" }, call) {
      const rupees = text.length * PRICE.ttsPerChar;
      const mime = format === "wav" ? "audio/wav" : "audio/mpeg";
      if (cloneVoiceId) {
        const out = await http.send<{ audio_b64: string }>("/voices/clone", {
          ...call,
          timeoutMs: 12_000,
          form: () => {
            const form = new FormData();
            form.set("voice_id", cloneVoiceId);
            form.set("text", text);
            form.set("language_code", lang);
            form.set("output_audio_codec", format);
            form.set("enable_text_normalization", "true");
            if (pace !== undefined) form.set("pace", String(pace));
            return form;
          },
        });
        return { base64: out.audio_b64, mime, rupees };
      }
      const out = await http.send<{ audios: string[] }>("/text-to-speech", {
        ...call,
        timeoutMs: 10_000,
        json: {
          text,
          language_code: lang,
          model: "bulbul:v4-flash",
          speaker,
          pace,
          pitch,
          loudness,
          temperature,
          output_audio_codec: format,
          // Reads "23" and "142.5" aloud correctly. The writer is told to keep numbers as digits.
          enable_preprocessing: true,
        },
      });
      return { base64: out.audios[0], mime, rupees };
    },
  };
}

/** Structured output should be clean JSON, but a truncated reply is not. Keep whatever keys arrived. */
export function parseLines(content: string, keys: string[]): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1));
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(
      keys.flatMap((k) => {
        const value = (parsed as Record<string, unknown>)[k];
        return typeof value === "string" && value.trim() ? [[k, value.replace(/\s+/g, " ").trim()]] : [];
      }),
    );
  } catch {
    return {};
  }
}
