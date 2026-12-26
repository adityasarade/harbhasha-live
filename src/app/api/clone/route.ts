import { cloneClipDuration, createVoice, voiceCloningAllowed } from "../../../core/clone";
import { SarvamHttp } from "../../../core/sarvam";
import { failure, fileFrom, holdBudget, ownKey, rateLimit, readForm, Refusal, sameSiteOnly, visitorAddress } from "../_lib/http";
import { cloneFields, firstIssue } from "../_lib/schema";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE } from "../_lib/upload";

export const maxDuration = 60;

/** Sarvam does not publish a price for saving a voice. Keep the allowance reserved as spent. */
const CLONE_RUPEES = 2;

export async function POST(request: Request): Promise<Response> {
  let own = false;
  try {
    const key = ownKey(request);
    own = Boolean(key);
    if (!key && !voiceCloningAllowed()) throw new Refusal(403, "cloning_disabled", "Voice cloning is off.");
    sameSiteOnly(request);
    const visitor = visitorAddress(request);
    const form = await readForm(request, MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE);
    if (form.get("consent") !== "true") throw new Refusal(400, "no_consent", "The person whose voice this is must agree first.");
    const fields = cloneFields.safeParse({ name: form.get("name"), language: form.get("language"), consent: form.get("consent") });
    if (!fields.success) throw new Refusal(400, "bad_fields", firstIssue(fields.error));
    const file = fileFrom(form, "file");
    const ms = cloneClipDuration(await file.arrayBuffer());
    if (ms === null) throw new Refusal(415, "wrong_type", "Send a 16-bit PCM WAV clip.");
    if (ms < 10_000 || ms > 15_000) throw new Refusal(400, "wrong_length", "Use a 10 to 15 second clip.");

    await rateLimit(visitor, "clone");
    if (!key) await holdBudget(visitor, CLONE_RUPEES);
    const voiceId = await createVoice(file.slice(0, file.size, "audio/wav"), "voice.wav", fields.data.name, fields.data.language, request.signal, new SarvamHttp(key));
    return Response.json({ voiceId });
  } catch (error) {
    return failure(error, own);
  }
}
