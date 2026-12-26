import { isIP } from "node:net";
import { StoreUnavailable, type Hold } from "../../../core/guard";
import { SarvamError } from "../../../core/sarvam";
import { budget, isVercel, limitStore, rates } from "./limits";

/** An answer to send as it is. Its message is always our own wording. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryMs?: number,
  ) {
    super(message);
  }
}

export const refuse = (e: Refusal) =>
  Response.json(
    { error: { code: e.code, message: e.message } },
    {
      status: e.status,
      headers: { "cache-control": "no-store", ...(e.retryMs ? { "retry-after": String(Math.ceil(e.retryMs / 1000)) } : {}) },
    },
  );

/** Turns any failure into a safe answer. Upstream detail goes to the server log only. */
export function failure(error: unknown, own = false): Response {
  if (error instanceof Refusal) return refuse(error);
  if (error instanceof StoreUnavailable) return refuse(new Refusal(503, "limits_unavailable", error.message));
  logError(error);
  if (error instanceof SarvamError) {
    if (own && error.kind === "auth") return refuse(new Refusal(401, "key_refused", "Sarvam did not accept your API key."));
    if (own && error.kind === "credits") return refuse(new Refusal(402, "key_empty", "Your Sarvam account has run out of credits."));
    if (error.kind === "rejected") return refuse(new Refusal(422, "not_accepted", "This file could not be used. Try a clearer one."));
    if (error.kind === "rate") return refuse(new Refusal(429, "busy", "Too many requests right now. Try again in a minute.", 30_000));
    return refuse(new Refusal(error.kind === "timeout" ? 504 : 502, "upstream", error.message));
  }
  return refuse(new Refusal(500, "server", "Something went wrong."));
}

export function logError(error: unknown) {
  if (error instanceof SarvamError) console.error(`[sarvam] ${error.kind} ${error.status ?? ""} ${error.detail ?? ""}`);
  else console.error(error);
}

/** Stops other sites from spending this demo's money through their visitors' browsers. */
export function sameSiteOnly(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") throw new Refusal(403, "cross_site", "This demo only answers its own page.");
}

export function visitorAddress(request: Request): string {
  if (!isVercel()) return "local";
  // These two headers are set by Vercel. A generic forwarding header is never used.
  for (const name of ["x-vercel-forwarded-for", "x-real-ip"]) {
    const ip = request.headers.get(name)?.trim() ?? "";
    if (isIP(ip)) return ip;
  }
  throw new Refusal(503, "visitor_unavailable", "Could not check your visitor limit. Try again later.");
}

export const KEY_HEADER = "x-sarvam-key";

/**
 * A visitor's own Sarvam key, if they sent one. It is used for this request and then forgotten: never stored, never logged.
 * Work done with it is on their account, so the demo's budget does not apply.
 */
export function ownKey(request: Request): string | undefined {
  const key = request.headers.get(KEY_HEADER)?.trim();
  if (!key) return undefined;
  if (!/^[\w-]{16,200}$/.test(key)) throw new Refusal(401, "key_refused", "That does not look like a Sarvam API key.");
  return key;
}

/** For work paid for with the visitor's own key. */
export const NO_LIMIT: Hold = { cover: async () => undefined, settle: async () => {} };

export async function rateLimit(visitor: string, route: keyof typeof rates) {
  const [max, windowMs] = rates[route];
  const wait = await limitStore().check(`${route}:${visitor}`, max, windowMs, Date.now());
  if (wait > 0) throw new Refusal(429, "rate_limited", "Too many requests. Wait a moment and try again.", wait);
}

export async function holdBudget(visitor: string, rupees: number): Promise<Hold> {
  const hold = await budget().hold(visitor, rupees);
  if (!("limit" in hold)) return hold;
  if (hold.limit === "visitor") throw new Refusal(402, "visitor_budget_reached", "You have reached your daily allowance. Try again at midnight, India time.", hold.retryMs);
  if (hold.limit === "total") throw new Refusal(402, "total_budget_reached", "The demo has used all the money set aside for it. The sample match still plays.");
  throw new Refusal(402, "budget_reached", "The demo's budget is used up. Try again at midnight, India time.", hold.retryMs);
}

/** Reads a form without ever holding more than `maxBytes`, whatever the content-length header claims. */
export async function readForm(request: Request, maxBytes: number, sizeMessage = "That is too large to send."): Promise<FormData> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) throw new Refusal(415, "not_a_form", "Send this as multipart/form-data.");
  const tooBig = () => new Refusal(413, "too_large", sizeMessage);
  if (Number(request.headers.get("content-length")) > maxBytes) throw tooBig();
  if (!request.body) throw new Refusal(400, "empty", "The request was empty.");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  try {
    return await new Response(new Blob(chunks), { headers: { "content-type": type } }).formData();
  } catch {
    throw new Refusal(400, "bad_form", "The form could not be read.");
  }
}

export function fileFrom(form: FormData, field: string): File {
  const file = form.get(field);
  if (!(file instanceof File) || file.size === 0) throw new Refusal(400, "no_file", "No file was sent.");
  return file;
}

/** What the bytes say, not what the browser claims. */
export async function sniff(file: File): Promise<string | null> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const text = String.fromCharCode(...b);
  if (text.startsWith("%PDF-")) return "application/pdf";
  if (text.startsWith("\x89PNG")) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (text.startsWith("RIFF") && text.slice(8, 12) === "WAVE") return "audio/wav";
  return null;
}
