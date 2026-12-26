/**
 * SIMULATED. Used by tests and by `?fake=1` in development, never in production.
 * Nothing here is real output: voices are plain tones and the page shows a "simulated" banner.
 */
import { byCode, LANGUAGES } from "../../core/languages";
import type { LangCode, LineEvent, LineRequest, LineStatus } from "../../core/types";
import { SAMPLE_CLIP, type Show, type ShowTrack } from "../show";
import type { Transport, VoiceList } from "../transport";
import { encodeWav } from "../wav";

const SAMPLE: Partial<Record<LangCode, string>> = {
  "en-IN": "Bowled him! Right through the gate, and the off stump is gone!",
  "hi-IN": "बोल्ड कर दिया! बल्ले और पैड के बीच से निकली गेंद, ऑफ स्टंप उखड़ गया!",
  "mr-IN": "त्रिफळाचीत! बॅट आणि पॅडच्या मधून चेंडू आत शिरला!",
  "gu-IN": "બોલ્ડ! બેટ અને પેડની વચ્ચેથી બોલ નીકળી ગયો!",
  "bn-IN": "বোল্ড! ব্যাট আর প্যাডের ফাঁক দিয়ে বল ঢুকে গেল!",
  "ta-IN": "போல்டு! பேட்டுக்கும் பேடுக்கும் நடுவில் பந்து புகுந்தது!",
  "te-IN": "బౌల్డ్! బ్యాట్‌కి ప్యాడ్‌కి మధ్యలోంచి బంతి దూసుకెళ్లింది!",
  "ur-IN": "بولڈ کر دیا! گیند بلے اور پیڈ کے درمیان سے نکل گئی!",
};
const sampleText = (lang: LangCode) => SAMPLE[lang] ?? `${byCode(lang).native} (${byCode(lang).name}, simulated)`;

/** A soft tone, a different pitch for each language, so nobody could take it for a voice. */
export function tone(lang: LangCode, ms: number): string {
  const rate = 8000;
  const hz = 220 + LANGUAGES.findIndex((l) => l.code === lang) * 22;
  const samples = Float32Array.from({ length: Math.round((rate * ms) / 1000) }, (_, i) => {
    const t = i / rate;
    return 0.12 * Math.sin(2 * Math.PI * hz * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)) * Math.min(1, t * 20);
  });
  let bin = "";
  for (const b of encodeWav(samples, rate)) bin += String.fromCharCode(b);
  return btoa(bin);
}

const STATUSES: LineStatus[] = ["aired", "repaired", "aired", "literal"];

export class FakeTransport implements Transport {
  readonly simulated = true;
  private sent = 0;

  constructor(private readonly speed = 1) {}

  async *sendLine(req: LineRequest, signal: AbortSignal): AsyncIterable<LineEvent> {
    const n = this.sent++;
    const began = performance.now();
    const wait = (ms: number) =>
      new Promise<number>((ok, no) => {
        if (signal.aborted) return no(signal.reason);
        setTimeout(() => ok(Math.round(performance.now() - began)), ms * this.speed);
      });
    const text = req.text ?? sampleText("en-IN");
    yield { type: "heard", id: req.id, text, lang: req.source === "auto" ? "en-IN" : req.source, ms: await wait(600) };
    for (const [i, lang] of req.targets.entries()) {
      const status = STATUSES[(n + i) % STATUSES.length];
      const failed = status !== "aired" && { rejected: `${sampleText(lang)} (6)`, reason: "Added a number that was not said: 6" };
      const ms = await wait(500);
      yield { type: "line", id: req.id, lang, text: sampleText(lang), status, faithful: status === "literal" ? null : 0.9, ...failed, ms };
    }
    for (const [i, lang] of req.targets.entries()) {
      if (!byCode(lang).voice || req.speak === false) continue;
      // Every fifth line is slow on purpose, to exercise the late path.
      const ms = await wait(n % 5 === 4 ? 9000 : 300);
      const durationMs = 2600 + i * 300;
      yield { type: "audio", id: req.id, lang, mime: "audio/wav", base64: tone(lang, durationMs), durationMs, pace: 1, ms };
    }
    yield { type: "done", id: req.id, totalMs: await wait(20), rupees: 0 };
  }

  async voices(): Promise<VoiceList> {
    const one = (code: LangCode) => [1, 2, 3].map((i) => ({ id: `fake-${code}-${i}`, name: `Simulated ${i}`, style: "Tone" }));
    return Object.fromEntries(LANGUAGES.filter((l) => l.voice).map((l) => [l.code, one(l.code)]));
  }
  async squad() {
    return ["Simulated Player One", "Simulated Player Two"];
  }
  async clone() {
    return "fake-clone";
  }
  async tryKey() {}
  async health() {
    return { ok: true, rupeesToday: 0, rupeesCap: 100, allowVoiceCloning: false };
  }
}

export function fakeShow(): Show {
  const at = [300, 5600, 12700, 16600, 26400, 30400, 35400, 42000, 46000, 52400];
  return {
    title: "Simulated match",
    video: SAMPLE_CLIP,
    holdMs: 10_000,
    credit: { text: "Footage: Acabashi, Wikimedia Commons, CC BY-SA 4.0", url: "https://creativecommons.org/licenses/by-sa/4.0/" },
    source: "en-IN",
    lines: at.map((startMs, i) => ({
      id: `f${i}`,
      startMs,
      endMs: startMs + 3200,
      heard: sampleText("en-IN"),
      tracks: Object.fromEntries(
        LANGUAGES.map((l): [LangCode, ShowTrack] => [
          l.code,
          {
            text: sampleText(l.code),
            status: STATUSES[i % 4],
            ...(l.voice && { audio: `data:audio/wav;base64,${tone(l.code, 3600)}`, durationMs: 3600 }),
          },
        ]),
      ),
    })),
  };
}
