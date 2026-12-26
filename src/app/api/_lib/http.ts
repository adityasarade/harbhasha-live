import type { RateLimiter, Hold } from "../../../core/guard";
import { SarvamError } from "../../../core/sarvam";
import { limits } from "./limits";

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
export function failure(error: unknown): Response {
  if (error instanceof Refusal) return refuse(error);
  logError(error);
  if (error instanceof SarvamError) {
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

/**
 * The hosting platform sets these headers itself. On a server reached directly a caller could forge them, which is
 * why the daily cap, not this limit, is what protects the money.
 */
const address = (request: Request) =>
  request.headers.get("x-vercel-forwarded-for") ?? request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";

export function rateLimit(request: Request, limiter: RateLimiter) {
  const wait = limiter.check(address(request));
  if (wait > 0) throw new Refusal(429, "rate_limited", "That is a lot of requests. Wait a moment and try again.", wait);
}

export function holdBudget(rupees: number): Hold {
  const hold = limits.budget.hold(rupees);
  if (!hold) throw new Refusal(402, "budget_reached", "The demo has used its budget for today. It opens again at midnight, India time.", limits.budget.resetsIn);
  return hold;
}

/** Reads a form without ever holding more than `maxBytes`, whatever the content-length header claims. */
export async function readForm(request: Request, maxBytes: number): Promise<FormData> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) throw new Refusal(415, "not_a_form", "Send this as multipart/form-data.");
  const tooBig = () => new Refusal(413, "too_large", "That is too large to send.");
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
  if (text.startsWith("ID3") || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return "audio/mpeg";
  if (text.startsWith("fLaC")) return "audio/flac";
  return null;
}
