import { byCode } from "../../src/core/languages";
import type { LineEvent, LineRequest } from "../../src/core/types";
import { wav } from "./lines";

export interface Engine {
  runLine(request: LineRequest): AsyncIterable<LineEvent>;
}

export async function loadEngine(kind: "sarvam" | "fake"): Promise<Engine> {
  if (kind === "fake") return { runLine: fakeLine };
  // Resolve at runtime so fake runs also work in checkouts without the core engine.
  const modulePath = "../../src/core/pipeline";
  const pipeline = await import(modulePath) as Partial<Engine>;
  if (typeof pipeline.runLine !== "function") throw new Error("Core pipeline does not export runLine");
  return { runLine: pipeline.runLine };
}

async function* fakeLine(request: LineRequest): AsyncGenerator<LineEvent> {
  const { id, targets, source } = request;
  yield { type: "heard", id, lang: source === "auto" ? "en-IN" : source, text: "[FAKE] Test commentary", ms: 0 };
  for (const lang of targets) {
    yield { type: "line", id, lang, text: `[FAKE] ${lang} test commentary`, status: "aired", faithful: null, ms: 0 };
    if (!byCode(lang).voice || request.speak === false) continue;

    const samples = Math.round((request.sourceMs ?? 600) * 16);
    const pcm = Buffer.alloc(samples * 2);
    const pitch = 220 + [...lang].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 220;
    for (let i = 0; i < samples; i++) {
      const fade = Math.min(1, i / 160, (samples - 1 - i) / 160);
      pcm.writeInt16LE(Math.round(6000 * fade * Math.sin(2 * Math.PI * pitch * i / 16_000)), i * 2);
    }
    yield {
      type: "audio", id, lang, mime: "audio/wav", base64: wav(pcm).toString("base64"),
      durationMs: samples / 16, pace: 1, ms: 0,
    };
  }
  yield { type: "done", id, totalMs: 0, rupees: 0 };
}
