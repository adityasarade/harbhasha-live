import { wavInfo } from "../../../core/audio";
import { estimateRupees, runLine } from "../../../core/pipeline";
import type { LineRequest } from "../../../core/types";
import { failure, holdBudget, logError, rateLimit, readForm, Refusal, sameSiteOnly } from "../_lib/http";
import { limits } from "../_lib/limits";
import { firstIssue, lineMeta } from "../_lib/schema";

export const maxDuration = 60;

/** 30 seconds of 16 kHz mono 16-bit audio is 960 KB. The rest is room for the header and the form. */
const MAX_AUDIO_BYTES = 1_000_000;
const MAX_BODY_BYTES = MAX_AUDIO_BYTES + 60_000;
const MAX_AUDIO_MS = 30_000;

async function parse(request: Request): Promise<LineRequest> {
  const form = await readForm(request, MAX_BODY_BYTES);
  const raw = form.get("meta");
  let json: unknown;
  try {
    json = JSON.parse(typeof raw === "string" ? raw : "");
  } catch {
    throw new Refusal(400, "bad_meta", "meta must be JSON.");
  }
  const meta = lineMeta.safeParse(json);
  if (!meta.success) throw new Refusal(400, "bad_meta", firstIssue(meta.error));

  const file = form.get("audio");
  if (file === null) {
    if (!meta.data.text) throw new Refusal(400, "no_line", "Send either audio or text.");
    return meta.data;
  }
  if (meta.data.text) throw new Refusal(400, "two_lines", "Send either audio or text, not both.");
  if (!(file instanceof File) || file.size > MAX_AUDIO_BYTES) throw new Refusal(413, "too_large", "A line can be 30 seconds at most.");
  const audio = new Uint8Array(await file.arrayBuffer());
  const info = wavInfo(audio);
  if (!info || info.durationMs < 100) throw new Refusal(415, "not_wav", "The audio must be a WAV file.");
  if (info.durationMs > MAX_AUDIO_MS + 200) throw new Refusal(413, "too_long", "A line can be 30 seconds at most.");
  return { ...meta.data, audio };
}

export async function POST(request: Request): Promise<Response> {
  try {
    sameSiteOnly(request);
    rateLimit(request, limits.line);
    const line = await parse(request);
    const hold = holdBudget(estimateRupees(line));

    const stop = new AbortController();
    const events = runLine(line, { signal: AbortSignal.any([request.signal, stop.signal]), onError: logError });
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { value, done } = await events.next();
          if (done) return controller.close();
          // If the caller leaves before "done", the held estimate stays spent, so hanging up early is not free.
          if (value.type === "done") hold.settle(value.rupees);
          controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
        } catch (error) {
          logError(error);
          controller.error(new Error("The line was interrupted."));
        }
      },
      cancel: () => stop.abort(),
    });
    return new Response(body, {
      headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
    });
  } catch (error) {
    return failure(error);
  }
}
