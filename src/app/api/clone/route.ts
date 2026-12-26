import { wavInfo } from "../../../core/audio";
import { createVoice } from "../../../core/clone";
import { failure, fileFrom, holdBudget, rateLimit, readForm, Refusal, sameSiteOnly, sniff } from "../_lib/http";
import { limits } from "../_lib/limits";
import { cloneFields, firstIssue } from "../_lib/schema";

export const maxDuration = 60;

const MAX_BYTES = 10_000_000;
/** Sarvam does not publish a price for saving a voice. This is a deliberately high guess, kept as spent. */
const CLONE_RUPEES = 2;
const EXTENSION: Record<string, string> = { "audio/wav": "wav", "audio/mpeg": "mp3", "audio/flac": "flac" };

export async function POST(request: Request): Promise<Response> {
  try {
    sameSiteOnly(request);
    const form = await readForm(request, MAX_BYTES);
    if (form.get("consent") !== "true") throw new Refusal(400, "no_consent", "The person whose voice this is must agree first.");
    const fields = cloneFields.safeParse({ name: form.get("name"), language: form.get("language"), consent: form.get("consent") });
    if (!fields.success) throw new Refusal(400, "bad_fields", firstIssue(fields.error));
    const file = fileFrom(form, "file");
    const type = await sniff(file);
    if (!type || !EXTENSION[type]) throw new Refusal(415, "wrong_type", "Send a WAV, MP3 or FLAC clip.");
    const bytes = await file.arrayBuffer();
    if (type === "audio/wav") {
      const ms = wavInfo(new Uint8Array(bytes))?.durationMs ?? 0;
      if (ms < 5_000 || ms > 30_000) throw new Refusal(400, "wrong_length", "The clip should be 10 to 15 seconds long.");
    }
    rateLimit(request, limits.clone);
    holdBudget(CLONE_RUPEES);
    const voiceId = await createVoice(new Blob([bytes], { type }), `voice.${EXTENSION[type]}`, fields.data.name, fields.data.language, request.signal);
    return Response.json({ voiceId });
  } catch (error) {
    return failure(error);
  }
}
