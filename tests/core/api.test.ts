import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Budget, RateLimiter } from "../../src/core/guard";
import { wav } from "./fake";

describe("budget", () => {
  it("counts the estimate at once, then the real cost, and refuses what would not fit", () => {
    const budget = new Budget(10);
    const first = budget.hold(6)!;
    expect(budget.hold(5)).toBeNull();
    first.settle(2);
    first.settle(0); // Only the first settlement counts.
    expect(budget.today).toBe(2);
    expect(budget.hold(8)).not.toBeNull();
    expect(budget.hold(0.01)).toBeNull();
  });

  it("starts again at midnight in India", () => {
    let now = Date.parse("2026-12-26T18:29:00Z"); // 23:59 in India
    const budget = new Budget(10, () => now);
    const late = budget.hold(10)!;
    now += 120_000;
    expect(budget.today).toBe(0);
    late.settle(3); // Yesterday's line does not touch today.
    expect(budget.today).toBe(0);
  });
});

it("rate limits each caller separately and says how long to wait", () => {
  let now = 0;
  const limiter = new RateLimiter(2, 1000, () => now);
  expect([limiter.check("a"), limiter.check("a"), limiter.check("b")]).toEqual([0, 0, 0]);
  now = 400;
  expect(limiter.check("a")).toBe(600);
  now = 1001;
  expect(limiter.check("a")).toBe(0);
});

describe("routes", () => {
  const upstream = vi.fn();
  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as { harbhashaLimits?: unknown }).harbhashaLimits;
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    vi.stubEnv("DAILY_RUPEE_CAP", "60");
    vi.stubGlobal("fetch", upstream.mockReset());
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const post = (fields: Record<string, string | Blob>, headers: Record<string, string> = {}) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    return new Request("http://localhost/api", { method: "POST", body: form, headers });
  };
  const meta = (over: object = {}) => JSON.stringify({ id: "1", text: "Six!", source: "en-IN", targets: ["hi-IN"], domain: "cricket", ...over });
  const code = async (response: Response) => [response.status, (await response.json()).error.code];

  it("refuses bad lines before spending anything", async () => {
    const { POST } = await import("../../src/app/api/line/route");
    expect(await code(await POST(post({ meta: "{" })))).toEqual([400, "bad_meta"]);
    expect(await code(await POST(post({ meta: meta({ targets: [] }) })))).toEqual([400, "bad_meta"]);
    expect(await code(await POST(post({ meta: meta({ targets: Array(12).fill("hi-IN") }) })))).toEqual([400, "bad_meta"]);
    expect(await code(await POST(post({ meta: meta({ text: "a".repeat(601) }) })))).toEqual([400, "bad_meta"]);
    expect(await code(await POST(post({ meta: meta({ surprise: 1 }) })))).toEqual([400, "bad_meta"]);
    expect(await code(await POST(post({ meta: meta({ voices: { "hi-IN": { speaker: "nobody" } } }) })))).toEqual([400, "bad_meta"]);
    expect(await code(await POST(post({ meta: meta({ text: undefined }) })))).toEqual([400, "no_line"]);
    expect(await code(await POST(post({ meta: meta({ text: undefined }), audio: new Blob(["not audio at all, just some words that go on"]) })))).toEqual([415, "not_wav"]);
    expect(await code(await POST(post({ meta: meta({ text: undefined }), audio: new Blob([wav(31_000, 8000) as Uint8Array<ArrayBuffer>]) })))).toEqual([413, "too_long"]);
    expect(await code(await POST(post({ meta: meta() }, { "sec-fetch-site": "cross-site" })))).toEqual([403, "cross_site"]);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("answers 402 when the day's budget is gone", async () => {
    vi.stubEnv("DAILY_RUPEE_CAP", "0.001");
    const { POST } = await import("../../src/app/api/line/route");
    expect(await code(await POST(post({ meta: meta() })))).toEqual([402, "budget_reached"]);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("answers 429 with Retry-After when one address sends too many lines", async () => {
    vi.stubEnv("DAILY_RUPEE_CAP", "0");
    const { POST } = await import("../../src/app/api/line/route");
    for (let i = 0; i < 30; i++) await POST(post({ meta: meta() }));
    const limited = await POST(post({ meta: meta() }));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("never shows the key or what Sarvam said", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    upstream.mockImplementation(async () => new Response("upstream says test-key is bad", { status: 403 }));
    const { POST } = await import("../../src/app/api/line/route");
    const body = await (await POST(post({ meta: meta() }))).text();
    expect(body).toContain('"type":"error"');
    expect(body).not.toMatch(/test-key|upstream says/);
  });

  it("does not clone a voice without consent", async () => {
    const { POST } = await import("../../src/app/api/clone/route");
    const clip = new Blob([wav(12_000, 16_000) as Uint8Array<ArrayBuffer>], { type: "audio/wav" });
    for (const consent of [{}, { consent: "false" }, { consent: "on" }]) {
      expect(await code(await POST(post({ file: clip, name: "A", language: "hi-IN", ...consent } as Record<string, string | Blob>)))).toEqual([400, "no_consent"]);
    }
    expect(upstream).not.toHaveBeenCalled();
    upstream.mockResolvedValue(Response.json({ data: { voice_id: "svc-1" } }, { status: 201 }));
    const made = await POST(post({ file: clip, name: "A", language: "hi-IN", consent: "true" }));
    expect(await made.json()).toEqual({ voiceId: "svc-1" });
  });
});
