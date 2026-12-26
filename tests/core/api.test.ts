import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Budget, MemoryLimitStore, RedisLimitStore } from "../../src/core/guard";
import { wav } from "./fake";

vi.mock("next/server", () => ({ connection: async () => {} }));

describe("budget", () => {
  it("counts the estimate at once, then the real cost, and refuses what would not fit", async () => {
    const budget = new Budget(new MemoryLimitStore(), 10, 10);
    const first = await budget.hold("a", 6);
    expect(await budget.hold("b", 5)).toMatchObject({ limit: "daily" });
    if (!("settle" in first)) throw new Error("Expected a reservation");
    await first.settle(2);
    await first.settle(0); // Only the first settlement counts.
    expect(await budget.today()).toBe(2);
    expect(await budget.hold("b", 8)).toHaveProperty("settle");
    expect(await budget.hold("b", 0.01)).toMatchObject({ limit: "daily" });
  });

  it("shares daily and visitor holds across consumers and concurrent admission", async () => {
    const store = new MemoryLimitStore();
    const a = new Budget(store, 11, 8);
    const b = new Budget(store, 11, 8);
    const [first, sameVisitor, otherVisitor] = await Promise.all([
      a.hold("a", 6), b.hold("a", 3), b.hold("b", 5),
    ]);
    expect(first).toHaveProperty("settle");
    expect(sameVisitor).toMatchObject({ limit: "visitor" });
    expect(otherVisitor).toHaveProperty("settle");
    expect(await b.today()).toBe(11);
  });

  it("starts again at midnight in India", async () => {
    let now = Date.parse("2026-12-26T18:29:00Z");
    const budget = new Budget(new MemoryLimitStore(() => now), 10, 10, () => now);
    const late = await budget.hold("a", 10);
    now += 120_000;
    expect(await budget.today()).toBe(0);
    if (!("settle" in late)) throw new Error("Expected a reservation");
    await late.settle(3); // Yesterday's line does not touch today.
    expect(await budget.today()).toBe(0);
    expect(await budget.hold("a", 10)).toHaveProperty("settle");
  });
});

it("stops for good at the overall cap, even on a new day", async () => {
  let now = Date.parse("2026-12-26T06:00:00Z");
  const budget = new Budget(new MemoryLimitStore(() => now), 10, 10, () => now, 12);
  const first = await budget.hold("a", 9);
  if (!("settle" in first)) throw new Error("Expected a reservation");
  await first.settle(8);
  now += 86_400_000;
  expect(await budget.today()).toBe(0);
  expect(await budget.hold("a", 5)).toMatchObject({ limit: "total" });
  expect(await budget.hold("a", 4)).toHaveProperty("settle");
  expect(await budget.ever()).toBe(12);
});

it("rate limits each caller separately and says how long to wait", async () => {
  const store = new MemoryLimitStore();
  const check = (visitor: string, at: number) => store.check(visitor, 2, 1000, at);
  expect(await Promise.all([check("a", 0), check("a", 0), check("b", 0)])).toEqual([0, 0, 0]);
  expect(await check("a", 400)).toBe(600);
  expect(await check("a", 1001)).toBe(0);
});

it("sends one atomic Redis reservation, settles its original keys, and reads the shared day", async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ result: 0 }))
    .mockResolvedValueOnce(Response.json({ result: 2 }))
    .mockResolvedValueOnce(Response.json({ result: 0 }))
    .mockResolvedValueOnce(Response.json({ result: 1_500_000 }));
  vi.stubGlobal("fetch", send);
  try {
    const now = Date.parse("2026-12-26T18:29:00Z");
    const store = new RedisLimitStore("https://redis.example", "token");
    const budget = new Budget(store, 60, 8, () => now);
    const hold = await budget.hold("visitor-a", 7);
    expect(await budget.hold("visitor-a", 2)).toEqual({ limit: "visitor", retryMs: 60_000 });
    if (!("settle" in hold)) throw new Error("Expected a reservation");
    await hold.settle(1.5);
    expect(await budget.today()).toBe(1.5);

    const command = (i: number) => JSON.parse(send.mock.calls[i][1]?.body as string);
    const [op, reserve, keyCount, totalKey, visitorKey, everKey, ...args] = command(0);
    expect([op, keyCount, ...args]).toEqual(["EVAL", 3, "7000000", "60000000", "8000000", String(now + 60_000), String(Number.MAX_SAFE_INTEGER)]);
    expect(everKey).toBe("harbhasha:budget-total");
    expect(reserve).toContain("PEXPIREAT");
    expect(visitorKey).toBe(`${totalKey}:visitor:visitor-a`);
    expect(command(2).slice(2)).toEqual([3, totalKey, visitorKey, everKey, "-5500000"]);
    expect(command(3).slice(2)).toEqual([1, totalKey]);
    expect(send.mock.calls[0]).toEqual(["https://redis.example", expect.objectContaining({
      method: "POST", headers: expect.objectContaining({ authorization: "Bearer token" }),
    })]);
  } finally {
    vi.unstubAllGlobals();
  }
});

describe("routes", () => {
  const upstream = vi.fn();
  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as { harbhashaLimits?: unknown }).harbhashaLimits;
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    vi.stubEnv("DAILY_RUPEE_CAP", "60");
    for (const name of ["VERCEL", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN", "ALLOW_VOICE_CLONING", "VISITOR_RUPEE_CAP"]) {
      vi.stubEnv(name, undefined);
    }
    vi.stubGlobal("fetch", upstream.mockReset());
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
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

  it("covers unexpectedly expensive calls before sending them and refunds unused headroom", async () => {
    const { lineBudget } = await import("../../src/app/api/_lib/lineBudget");
    const budget = new Budget(new MemoryLimitStore(), 3, 2);
    const hold = await budget.hold("a", 0.05);
    if (!("settle" in hold)) throw new Error("Expected a reservation");
    const meter = lineBudget(hold);
    const translation = { from: "en-IN", to: "hi-IN", colloquial: false } as const;
    await expect(meter.client.translate({ ...translation, text: "a".repeat(600) })).rejects.toThrow("daily allowance");
    expect(upstream).not.toHaveBeenCalled();

    let spentWhenSent = 0;
    upstream.mockImplementationOnce(async () => {
      spentWhenSent = await budget.today();
      return Response.json({ translated_text: "ठीक" });
    });
    const result = await meter.client.translate({ ...translation, text: "a".repeat(100) });
    expect(spentWhenSent).toBeCloseTo(0.4);
    await meter.settle();
    expect(await budget.today()).toBe(result.rupees);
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

  it("runs a line on the visitor's own key, outside the demo's budget, and never writes the key down", async () => {
    vi.stubEnv("DAILY_RUPEE_CAP", "0");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    upstream.mockImplementation(async () => new Response("key my-own-sarvam-key-1234 is bad", { status: 403 }));
    const { POST } = await import("../../src/app/api/line/route");
    const own = { "x-sarvam-key": "my-own-sarvam-key-1234" };
    const response = await POST(post({ meta: meta() }, own));
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('"account":"auth"');
    const sent = upstream.mock.calls.map(([, init]) => (init as RequestInit).headers as Record<string, string>);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((h) => h["api-subscription-key"] === "my-own-sarvam-key-1234")).toBe(true);
    expect(body + JSON.stringify(log.mock.calls)).not.toContain("my-own-sarvam-key-1234");
    // Without it, the demo's own cap still holds.
    expect(await code(await POST(post({ meta: meta() })))).toEqual([402, "budget_reached"]);
  });

  it("checks a key with Sarvam and says plainly what is wrong with it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { POST } = await import("../../src/app/api/key/route");
    const ask = (key?: string) => POST(new Request("http://localhost/api/key", { method: "POST", headers: key ? { "x-sarvam-key": key } : {} }));
    expect(await code(await ask())).toEqual([401, "key_refused"]);
    expect(await code(await ask("two words, not a key"))).toEqual([401, "key_refused"]);
    expect(upstream).not.toHaveBeenCalled();
    upstream.mockImplementation(async () => new Response("", { status: 403 }));
    expect(await code(await ask("a-well-formed-key-123"))).toEqual([401, "key_refused"]);
    upstream.mockImplementation(async () => new Response("", { status: 402 }));
    expect(await code(await ask("a-well-formed-key-123"))).toEqual([402, "key_empty"]);
    upstream.mockImplementation(async () => Response.json({ answers: {} }));
    expect((await ask("a-well-formed-key-123")).status).toBe(200);
  });

  it("does not clone a voice without consent, even with cloning enabled", async () => {
    vi.stubEnv("ALLOW_VOICE_CLONING", "true");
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
  it("refuses paid routes on Vercel without a shared store", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("ALLOW_VOICE_CLONING", "true");
    const [line, squad, clone] = await Promise.all([
      import("../../src/app/api/line/route"), import("../../src/app/api/squad/route"), import("../../src/app/api/clone/route"),
    ]);
    const headers = { "x-vercel-forwarded-for": "192.0.2.1" };
    const clip = new Blob([wav(12_000) as Uint8Array<ArrayBuffer>]);
    expect(await code(await line.POST(post({ meta: meta() }, headers)))).toEqual([503, "limits_unavailable"]);
    expect(await code(await squad.POST(post({ file: new Blob(["%PDF-"]) }, headers)))).toEqual([503, "limits_unavailable"]);
    expect(await code(await clone.POST(post({ file: clip, name: "A", language: "hi-IN", consent: "true" }, headers)))).toEqual([503, "limits_unavailable"]);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("uses Vercel's visitor IP and refuses before contacting Sarvam when Redis fails", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("KV_REST_API_URL", "https://store.example");
    vi.stubEnv("KV_REST_API_TOKEN", "store-token");
    const { POST } = await import("../../src/app/api/line/route");
    const rate = () => Response.json({ result: 0 });
    upstream.mockResolvedValueOnce(rate()).mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
    expect(await code(await POST(post({ meta: meta() }, {
      "x-vercel-forwarded-for": "192.0.2.1", "x-real-ip": "192.0.2.2", "x-forwarded-for": "192.0.2.3",
    })))).toEqual([503, "limits_unavailable"]);
    expect(upstream.mock.calls.map(([url]) => url)).toEqual(["https://store.example", "https://store.example"]);
    const command = (i: number) => JSON.parse(upstream.mock.calls[i][1].body);
    expect(command(0)[3]).toBe("harbhasha:rate:line:192.0.2.1");
    expect(command(1)[4]).toMatch(/:visitor:192\.0\.2\.1$/);

    expect(await code(await POST(post({ meta: meta() }, { "x-forwarded-for": "192.0.2.3" })))).toEqual([503, "visitor_unavailable"]);
    expect(upstream).toHaveBeenCalledTimes(2);
    upstream.mockResolvedValueOnce(Response.json({ result: 600 }));
    expect(await code(await POST(post({ meta: meta() }, { "x-real-ip": "192.0.2.2" })))).toEqual([429, "rate_limited"]);
    expect(command(2)[3]).toBe("harbhasha:rate:line:192.0.2.2");
  });

  it("reports unavailable shared spending checks without enabling cloning", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://store.example");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "store-token");
    upstream.mockResolvedValueOnce(Response.json({ error: "Redis error" }));
    const { GET } = await import("../../src/app/api/health/route");
    expect(await (await GET()).json()).toEqual({ ok: false, rupeesToday: null, rupeesCap: 60, allowVoiceCloning: false });
    vi.stubEnv("ALLOW_VOICE_CLONING", "true");
    upstream.mockResolvedValueOnce(Response.json({ result: 3_000_000 })).mockResolvedValueOnce(Response.json({ result: 9_000_000 }));
    expect(await (await GET()).json()).toEqual({ ok: true, rupeesToday: 3, rupeesCap: 60, allowVoiceCloning: true });
  });

  it("keeps cloning off by default and refuses cloned voice IDs on lines", async () => {
    const [clone, line] = await Promise.all([import("../../src/app/api/clone/route"), import("../../src/app/api/line/route")]);
    expect(await code(await clone.POST(post({})))).toEqual([403, "cloning_disabled"]);
    const voices = { "hi-IN": { cloneVoiceId: "svc-12345678-1234-1234-1234-123456789abc" } };
    expect(await code(await line.POST(post({ meta: meta({ voices }) })))).toEqual([403, "cloning_disabled"]);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("checks WAV duration and refuses MP3, FLAC and WAV with false lengths", async () => {
    vi.stubEnv("ALLOW_VOICE_CLONING", "true");
    const { POST } = await import("../../src/app/api/clone/route");
    const clone = (file: Blob) => POST(post({ file, name: "A", language: "hi-IN", consent: "true" }));
    for (const header of ["ID3", "fLaC"]) {
      expect(await code(await clone(new Blob([header])))).toEqual([415, "wrong_type"]);
    }
    for (const ms of [9_999, 15_001]) {
      expect(await code(await clone(new Blob([wav(ms) as Uint8Array<ArrayBuffer>])))).toEqual([400, "wrong_length"]);
    }
    const malformed = wav(17_000) as Uint8Array<ArrayBuffer>;
    new DataView(malformed.buffer).setUint32(40, 12 * 22_050 * 2, true);
    expect(await code(await clone(new Blob([malformed])))).toEqual([415, "wrong_type"]);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("reserves against the visitor cap before creating a voice", async () => {
    vi.stubEnv("ALLOW_VOICE_CLONING", "true");
    vi.stubEnv("VISITOR_RUPEE_CAP", "1.99");
    const { POST } = await import("../../src/app/api/clone/route");
    const file = new Blob([wav(12_000) as Uint8Array<ArrayBuffer>]);
    expect(await code(await POST(post({ file, name: "A", language: "hi-IN", consent: "true" })))).toEqual([402, "visitor_budget_reached"]);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("caps both multipart bodies at 4 MB even when the file alone fits", async () => {
    vi.stubEnv("ALLOW_VOICE_CLONING", "true");
    const [clone, squad] = await Promise.all([import("../../src/app/api/clone/route"), import("../../src/app/api/squad/route")]);
    const file = new Blob([new Uint8Array(3_999_999)]);
    const serialized = async (fields: Record<string, string | Blob>) => {
      const request = post(fields);
      const headers = new Headers(request.headers);
      headers.set("content-length", "1");
      return new Request(request.url, { method: "POST", headers, body: await request.blob() });
    };
    expect(await code(await clone.POST(await serialized({ file, name: "A", language: "hi-IN", consent: "true" })))).toEqual([413, "too_large"]);
    expect(await code(await squad.POST(await serialized({ file })))).toEqual([413, "too_large"]);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("aborts squad extraction at 50 seconds measured from submission", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { POST } = await import("../../src/app/api/squad/route");
    const delayed = (ms: number, value: object) => () => new Promise((resolve) => {
      setTimeout(() => resolve(Response.json(value)), ms);
    });
    let start!: () => void;
    const submitted = new Promise<void>((resolve) => { start = resolve; });
    let extraction: AbortSignal | undefined;
    upstream
      .mockImplementationOnce(() => {
        start();
        return delayed(19_000, { job_id: "job" })();
      })
      .mockImplementationOnce(delayed(7_000, { status: "completed" }))
      .mockImplementationOnce(delayed(9_000, { documents: [{ page_count: 1, pages: [{ blocks: [{ text: "Rohit Sharma" }] }] }] }))
      .mockImplementationOnce((_url, { signal }) => new Promise((_resolve, reject) => {
        extraction = signal;
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      }));
    const response = POST(post({ file: new Blob([new Uint8Array([0xff, 0xd8, 0xff])]) }));
    await submitted;
    await vi.advanceTimersByTimeAsync(49_999);
    expect(upstream).toHaveBeenCalledTimes(4);
    expect(extraction?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(extraction?.aborted).toBe(true);
    expect(await code(await response)).toEqual([504, "upstream"]);
  });

});
