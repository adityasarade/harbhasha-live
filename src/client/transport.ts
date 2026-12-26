import type { LangCode, LineEvent, LineRequest } from "../core/types";
import { readNdjson } from "./ndjson";

export interface Voice {
  id: string;
  name: string;
  style: string;
}
export type VoiceList = Partial<Record<LangCode, Voice[]>>;

export interface Health {
  ok: boolean;
  rupeesToday: number;
  rupeesCap: number;
}

/** Everything the page asks of the server. The fake used in tests and development implements it too. */
export interface Transport {
  /** True only for the fake. The page must say so. */
  readonly simulated: boolean;
  sendLine(req: LineRequest, signal: AbortSignal): AsyncIterable<LineEvent>;
  voices(): Promise<VoiceList>;
  squad(file: File): Promise<string[]>;
  clone(input: { file: Blob; name: string; language: LangCode }): Promise<string>;
  health(): Promise<Health>;
}

export type FailureKind = "rate" | "budget" | "offline" | "network" | "server" | "refused";

export class TransportError extends Error {
  constructor(
    readonly kind: FailureKind,
    message: string,
    readonly retryMs?: number,
  ) {
    super(message);
  }
}

export class HttpTransport implements Transport {
  readonly simulated = false;

  async *sendLine(req: LineRequest, signal: AbortSignal): AsyncIterable<LineEvent> {
    const { audio, ...meta } = req;
    const form = new FormData();
    form.append("meta", JSON.stringify(meta));
    if (audio) form.append("audio", new Blob([audio as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "line.wav");
    const res = await call("/api/line", { method: "POST", body: form, signal });
    if (!res.body) throw new TransportError("server", "The server sent an empty reply.");
    try {
      yield* readNdjson<LineEvent>(res.body);
    } catch (e) {
      throw e instanceof TransportError ? e : lost();
    }
  }

  async voices() {
    return (await call("/api/voices")).json() as Promise<VoiceList>;
  }

  async squad(file: File) {
    const form = new FormData();
    form.append("file", await shrinkPhoto(file), file.name);
    const { names } = (await (await call("/api/squad", { method: "POST", body: form })).json()) as { names: string[] };
    return names;
  }

  async clone({ file, name, language }: { file: Blob; name: string; language: LangCode }) {
    const form = new FormData();
    form.append("file", file, file instanceof File ? file.name : "voice.wav");
    form.append("name", name);
    form.append("language", language);
    form.append("consent", "true");
    const { voiceId } = (await (await call("/api/clone", { method: "POST", body: form })).json()) as { voiceId: string };
    return voiceId;
  }

  async health() {
    return (await call("/api/health")).json() as Promise<Health>;
  }
}

const lost = () =>
  navigator.onLine
    ? new TransportError("network", "The connection dropped.")
    : new TransportError("offline", "You are offline.");

async function call(url: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (e) {
    if (init?.signal?.aborted) throw e;
    throw lost();
  }
  if (res.ok) return res;
  throw await failure(res);
}

/** The body may be `{ error: "text" }` or `{ error: { code, message } }`. Either is understood. */
export async function failure(res: Response): Promise<TransportError> {
  const raw = await res.text().catch(() => "");
  let code = "";
  let message = "";
  try {
    const body = JSON.parse(raw) as { code?: string; message?: string; error?: string | { code?: string; message?: string } };
    const err = typeof body.error === "object" ? body.error : { code: body.code, message: body.message ?? body.error };
    code = String(err?.code ?? "");
    message = String(err?.message ?? "");
  } catch {
    // Not JSON, for example a proxy error page. The status is all we have.
  }
  if (res.status === 402 || /budget|cap/i.test(code)) return new TransportError("budget", message);
  if (res.status === 429) {
    const after = Number(res.headers.get("retry-after"));
    return new TransportError("rate", message, after > 0 ? after * 1000 : undefined);
  }
  // These mean the request itself was wrong. Anything else is the server's trouble, not the person's.
  const kind = [400, 413, 415, 422].includes(res.status) ? "refused" : "server";
  return new TransportError(kind, message || `The server answered ${res.status}.`);
}

/** Phone photos are often larger than a serverless upload may be. Text stays readable at 2000 px. */
async function shrinkPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.size < 1_500_000) return file;
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b ?? file), "image/jpeg", 0.88));
  } catch {
    return file;
  }
}

/** The fake is compiled out of production builds: NODE_ENV is a constant there. */
export async function openTransport(): Promise<Transport> {
  if (process.env.NODE_ENV !== "production" && new URLSearchParams(location.search).get("fake") === "1") {
    const { FakeTransport } = await import("./fake");
    return new FakeTransport();
  }
  return new HttpTransport();
}
