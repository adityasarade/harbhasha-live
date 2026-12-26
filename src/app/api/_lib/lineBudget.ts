import type { Hold } from "../../../core/guard";
import { createSarvamClient, PRICE, SarvamError, type SarvamClient } from "../../../core/sarvam";

const bytes = (text: string) => new TextEncoder().encode(text).byteLength;

/** The source transcript and translated text are unknown at admission. Cover each call before it can spend. */
export function lineBudget(hold: Hold) {
  const client = createSarvamClient();
  let charged = 0;
  let inFlight = 0;
  let admission = Promise.resolve();
  let unavailable = false;

  async function paid<T extends { rupees: number }>(estimate: number, signal: AbortSignal | undefined, send: () => Promise<T>): Promise<T> {
    // The HTTP client can retry once. Serialize admissions for parallel languages on the same hold.
    const maximum = estimate * 2;
    const ready = admission.then(async () => {
      signal?.throwIfAborted();
      const error = new SarvamError("upstream");
      error.message = "Spending checks are unavailable. Try again later.";
      if (unavailable) throw error;
      const limit = await hold.cover(charged + inFlight + maximum).catch(() => {
        unavailable = true;
        throw error;
      });
      if (limit) {
        const refusal = new SarvamError("credits");
        refusal.message = limit.limit === "visitor" ? "Your daily allowance is used up." : "The demo's budget is used up.";
        throw refusal;
      }
      inFlight += maximum;
    });
    admission = ready.catch(() => {});
    await ready;

    try {
      signal?.throwIfAborted();
      const result = await send();
      charged += result.rupees;
      return result;
    } catch (error) {
      // An interrupted provider call may have been billed even when it produced no result.
      if (error instanceof SarvamError && ["network", "timeout", "upstream", "cancelled"].includes(error.kind)) charged += maximum;
      throw error;
    } finally {
      inFlight -= maximum;
    }
  }

  const guarded: SarvamClient = {
    listen: (req, call) => paid(req.durationMs / 60_000 * PRICE.sttPerMinute, call?.signal, () => client.listen(req, call)),
    write: (req, call) => paid(
      // Count prompt bytes, plus room for the message framing and tokenized schema.
      (bytes(req.system) + bytes(req.user) + 512) * PRICE.chatInPerToken + req.maxTokens * PRICE.chatOutPerToken,
      call?.signal,
      () => client.write(req, call),
    ),
    judge: (req, call) => paid(
      (bytes(JSON.stringify(req)) + 512) * PRICE.prismPerToken,
      call?.signal,
      () => client.judge(req, call),
    ),
    translate: (req, call) => paid(req.text.length * PRICE.translatePerChar, call?.signal, () => client.translate(req, call)),
    speak: (req, call) => paid(req.text.length * PRICE.ttsPerChar, call?.signal, () => client.speak(req, call)),
  };

  return { client: guarded, settle: () => hold.settle(charged) };
}
