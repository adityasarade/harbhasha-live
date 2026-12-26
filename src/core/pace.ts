import { SarvamError, type SarvamClient } from "./sarvam";

/** Spaces calls evenly, first come first served. Even spacing also avoids the bursts that trip a limit early. */
export function limiter(max: number, windowMs = 60_000): () => Promise<void> {
  let next = 0;
  return async () => {
    const at = Math.max(Date.now(), next);
    next = at + windowMs / max;
    await new Promise((resolve) => setTimeout(resolve, at - Date.now()));
  };
}

/** The key may be shared with other programs, so the limit can still be hit. Then wait and ask again. */
async function insist<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      if (!(error instanceof SarvamError) || error.kind !== "rate" || attempt >= 8) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5_000 + attempt * 2_000));
    }
  }
}

/**
 * Wraps a client so it waits for Sarvam's per-minute limits instead of running into them. For scripts that prepare
 * material ahead of time. Do not use it live: a late line is worth nothing. Share one wrapped client across all lines.
 */
export function patient(client: SarvamClient, perMinute = { write: 45, judge: 90, translate: 45, speak: 120, listen: 120 }): SarvamClient {
  const slots = Object.fromEntries(Object.entries(perMinute).map(([name, max]) => [name, limiter(max)])) as Record<keyof typeof perMinute, () => Promise<void>>;
  return {
    listen: async (req, call) => insist(async () => (await slots.listen(), client.listen(req, call))),
    write: async (req, call) => insist(async () => (await slots.write(), client.write(req, call))),
    judge: async (req, call) => insist(async () => (await slots.judge(), client.judge(req, call))),
    translate: async (req, call) => insist(async () => (await slots.translate(), client.translate(req, call))),
    speak: async (req, call) => insist(async () => (await slots.speak(), client.speak(req, call))),
  };
}
