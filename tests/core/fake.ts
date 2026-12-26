import { SarvamError, type PrismAnswer, type SarvamClient } from "../../src/core/sarvam";
import type { LangCode, LineEvent, LineRequest } from "../../src/core/types";

/** A silent 22.05 kHz mono 16-bit WAV. */
export function wav(ms: number, rate = 22050): Uint8Array {
  const data = Math.round((ms / 1000) * rate) * 2;
  const bytes = new Uint8Array(44 + data);
  const view = new DataView(bytes.buffer);
  const put = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  put(0, "RIFF"); view.setUint32(4, 36 + data, true); put(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  put(36, "data"); view.setUint32(40, data, true);
  return bytes;
}

/** Marks the call that reads the line before it is written, which is not a fact check. */
export const READING = "reading the line";

export interface Script {
  /** What the writer says, per language. A list gives the first try, then the rewrite. */
  write?: Partial<Record<LangCode | "plain", string | string[]>>;
  /** Prism's score for a line, by its text. Defaults to 0.95. */
  score?: (question: string) => number;
  /** Prism's belief that a line is in the right language. Defaults to 0.97. */
  language?: (question: string) => number;
  translate?: (to: LangCode, colloquial: boolean, text: string) => string;
  /** Length of the spoken audio at pace 1. */
  speakMs?: number;
  heard?: { text: string; lang: string | null };
  /** What Prism makes of the line before it is written. Unsure unless a test says otherwise. */
  read?: { kind?: string; big?: number; sport?: string };
  fail?: (call: keyof SarvamClient, detail: string) => SarvamError | undefined;
  delay?: (call: keyof SarvamClient, detail: string) => number;
}

export function fakeClient(script: Script) {
  const calls: { call: keyof SarvamClient; detail: string }[] = [];
  const tries: Partial<Record<string, number>> = {};
  const begin = async (call: keyof SarvamClient, detail: string) => {
    calls.push({ call, detail });
    const ms = script.delay?.(call, detail) ?? 0;
    if (ms) await new Promise((r) => setTimeout(r, ms));
    const error = script.fail?.(call, detail);
    if (error) throw error;
  };
  const client: SarvamClient = {
    async listen() {
      await begin("listen", "");
      return { text: script.heard?.text ?? "", lang: script.heard?.lang ?? null, rupees: 0.01 };
    },
    async write({ keys, user }) {
      await begin("write", `${keys.join(",")}\n${user}`);
      const lines = Object.fromEntries(
        keys.map((k) => {
          const text = script.write?.[k as LangCode] ?? "";
          const n = (tries[k] = (tries[k] ?? 0) + 1);
          return [k, Array.isArray(text) ? text[Math.min(n, text.length) - 1] : text];
        }),
      );
      return { lines, rupees: 0.01 };
    },
    async judge({ state, questions }) {
      if ("big" in questions) {
        await begin("judge", `${READING}\n${JSON.stringify(state)}`);
        const choice = (name = "unsure"): PrismAnswer => ({ type: "choice", choice: name, confidence: 0.9, probabilities: { [name]: 0.9 } });
        return { answers: { kind: choice(script.read?.kind), big: { type: "noul", noul: script.read?.big ?? 0.5 }, ...("sport" in questions ? { sport: choice(script.read?.sport) } : {}) }, rupees: 0.001 };
      }
      await begin("judge", `${Object.keys(questions).join(",")}\n${JSON.stringify(state)}`);
      const answers = Object.fromEntries(
        Object.entries(questions).map(([k, q]): [string, PrismAnswer] => {
          const p = script.score?.(q.instructions) ?? 0.95;
          return [k, q.type === "noul" ? { type: "noul", noul: p } : { type: "choice", choice: "fine", confidence: p, probabilities: { fine: p, what: 1 - p, own: script.language?.(q.instructions) ?? 0.97 } }];
        }),
      );
      return { answers, rupees: 0.001 };
    },
    async translate({ to, colloquial, text, gender }) {
      await begin("translate", `${to} ${colloquial ? "colloquial" : "formal"} ${gender}: ${text}`);
      return { text: script.translate?.(to, colloquial, text) ?? `plain ${to}`, rupees: 0.1 };
    },
    async speak({ lang, pace }) {
      await begin("speak", `${lang} ${pace}`);
      return { base64: Buffer.from(wav((script.speakMs ?? 2000) / (pace ?? 1))).toString("base64"), mime: "audio/wav", rupees: 0.1 };
    },
  };
  return { client, calls, /** Reading the line first is not a fact check, so it is not counted as one. */
    count: (call: keyof SarvamClient) => calls.filter((c) => c.call === call && !c.detail.startsWith(READING)).length };
}

export const line = (over: Partial<LineRequest> = {}): LineRequest => ({
  id: "1", text: "That's a massive six!", source: "en-IN", targets: ["hi-IN"], domain: "cricket", speak: false, ...over,
});

export async function collect(events: AsyncGenerator<LineEvent>): Promise<LineEvent[]> {
  const out: LineEvent[] = [];
  for await (const e of events) out.push(e);
  return out;
}

export const of = <T extends LineEvent["type"]>(events: LineEvent[], type: T) => events.filter((e) => e.type === type) as Extract<LineEvent, { type: T }>[];
