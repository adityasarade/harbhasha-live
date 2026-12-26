import { createSarvamClient } from "../../../core/sarvam";
import { failure, ownKey, rateLimit, Refusal, sameSiteOnly, visitorAddress } from "../_lib/http";

/** Checks a visitor's own key with the smallest paid call there is, about a fiftieth of a paisa. */
export async function POST(request: Request): Promise<Response> {
  try {
    sameSiteOnly(request);
    const key = ownKey(request);
    if (!key) throw new Refusal(401, "key_refused", "Paste your Sarvam API key first.");
    await rateLimit(visitorAddress(request), "key");
    await createSarvamClient(key).judge({ state: { said: "six" }, questions: { ok: { type: "noul", instructions: "Is this a word?" } } }, { signal: request.signal });
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return failure(error, true);
  }
}
