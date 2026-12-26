import { describe, expect, it } from "vitest";
import { groups, runLine } from "../../src/core/pipeline";
import { limiter } from "../../src/core/pace";
import { SarvamError } from "../../src/core/sarvam";
import type { LangCode, LineRequest } from "../../src/core/types";
import { collect, fakeClient, line, of, wav, type Script } from "./fake";

const SIX: Partial<Record<LangCode, string>> = { "hi-IN": "क्या शॉट, छक्का!", "mr-IN": "काय फटका, षटकार!", "gu-IN": "શું શોટ, સિક્સર!", "ta-IN": "என்ன ஷாட், சிக்ஸர்!" };
const run = async (script: Script, req: Partial<LineRequest> = {}) => {
  const fake = fakeClient({ write: SIX, ...script });
  return { ...fake, events: await collect(runLine(line(req), { client: fake.client })) };
};

describe("fact check, repair and fallback", () => {
  it("airs a faithful line at the first try", async () => {
    const { events, count } = await run({});
    expect(of(events, "line")).toMatchObject([{ lang: "hi-IN", status: "aired", faithful: 0.95 }]);
    expect(events.at(-1)?.type).toBe("done");
    expect(count("write")).toBe(1);
  });

  it("rewrites once with the reason, then airs as repaired", async () => {
    const { events, calls } = await run({ write: { "hi-IN": ["क्या शॉट, चौका!", "क्या शॉट, छक्का!"] } });
    expect(of(events, "line")).toMatchObject([{ status: "repaired", text: "क्या शॉट, छक्का!", rejected: "क्या शॉट, चौका!", reason: "It says four, but it was a six." }]);
    const second = calls.filter((c) => c.call === "write")[1].detail;
    expect(second).toContain("क्या शॉट, चौका!");
    expect(second).toContain("It says four");
  });

  it("falls back to the plain translation when Prism rejects both tries", async () => {
    const { events, count } = await run({ score: () => 0.5, translate: () => "एक बड़ा छक्का!" });
    expect(of(events, "line")).toMatchObject([{ status: "literal", text: "एक बड़ा छक्का!", faithful: null }]);
    expect(count("write")).toBe(2);
    expect(count("translate")).toBe(1);
  });

  it("tries the formal translation if the colloquial one changes a number, and holds the line back if both do", async () => {
    const chase = { text: "They need 23 from 12", targets: ["hi-IN"] as LangCode[] };
    const formal = await run({ score: () => 0, write: {}, translate: (_, colloquial) => (colloquial ? "12 में 24 चाहिए" : "12 में 23 चाहिए") }, chase);
    expect(of(formal.events, "line")).toMatchObject([{ status: "literal", text: "12 में 23 चाहिए" }]);
    const none = await run({ score: () => 0, write: {}, translate: () => "12 में 24 चाहिए" }, chase);
    expect(of(none.events, "line")).toEqual([]);
    expect(of(none.events, "error")).toMatchObject([{ lang: "hi-IN", stage: "check" }]);
  });

  it("does not air an unchecked line when Prism is down", async () => {
    const { events, count } = await run({ fail: (call) => (call === "judge" ? new SarvamError("upstream", 503) : undefined), translate: () => "छक्का!" });
    expect(of(events, "line")).toMatchObject([{ status: "literal", reason: "The fact check was not available." }]);
    expect([count("judge"), count("write")]).toEqual([2, 1]);
  });
});

describe("languages do not hold each other up", () => {
  const four: LangCode[] = ["hi-IN", "mr-IN", "gu-IN", "ta-IN"];

  it("asks for four languages in one call and checks them in one", async () => {
    const { count } = await run({}, { targets: four });
    expect([count("write"), count("judge")]).toEqual([1, 1]);
  });

  it("one bad line is repaired alone while the others air first", async () => {
    const { events } = await run(
      { write: { ...SIX, "mr-IN": ["चौकार!", "षटकार!"] }, delay: (call, detail) => (call === "write" && detail.startsWith("mr-IN\n") ? 40 : 0) },
      { targets: four },
    );
    const lines = of(events, "line");
    expect(lines.map((l) => l.lang).at(-1)).toBe("mr-IN");
    expect(lines.filter((l) => l.status === "aired")).toHaveLength(3);
  });

  it("a slow or failing voice touches only its own language", async () => {
    const { events } = await run(
      { fail: (call, detail) => (call === "speak" && detail.startsWith("gu-IN") ? new SarvamError("upstream", 500, "secret upstream text") : undefined), delay: (call, detail) => (call === "speak" && detail.startsWith("hi-IN") ? 50 : 0) },
      { targets: four, speak: true },
    );
    expect(of(events, "audio").map((a) => a.lang)).toEqual(expect.arrayContaining(["mr-IN", "ta-IN", "hi-IN"]));
    expect(of(events, "audio").at(-1)?.lang).toBe("hi-IN");
    expect(of(events, "error")).toMatchObject([{ lang: "gu-IN", stage: "speak" }]);
    expect(JSON.stringify(events)).not.toContain("secret");
  });

  it("splits larger sets evenly", () => {
    expect(groups([1, 2, 3, 4, 5], 4).map((g) => g.length)).toEqual([3, 2]);
    expect(groups([], 4)).toEqual([]);
  });

  it("stops without a fallback when the key or the credits are gone", async () => {
    const { events, count } = await run({ fail: (call) => (call === "write" ? new SarvamError("credits", 402) : undefined) });
    expect(of(events, "error")).toMatchObject([{ stage: "write", message: "The Sarvam account has run out of credits" }]);
    expect(count("translate")).toBe(0);
  });
});

describe("other paths", () => {
  it("passes the source language through untouched", async () => {
    const { events, count } = await run({}, { targets: ["en-IN"] });
    expect(of(events, "line")).toMatchObject([{ lang: "en-IN", text: "That's a massive six!", status: "aired" }]);
    expect(count("write")).toBe(0);
  });

  it("captions the languages Bulbul cannot speak", async () => {
    const { events, calls } = await run({ translate: () => "چھکا!" }, { targets: ["ur-IN"], speak: true });
    expect(of(events, "line")).toMatchObject([{ lang: "ur-IN", status: "literal" }]);
    expect(calls.map((c) => c.detail)).toContain("ur-IN formal");
    expect(of(events, "audio")).toEqual([]);
  });

  it("uses the detected language, and says so when nothing was heard", async () => {
    const heard = await run({ heard: { text: "छक्का!", lang: "hi-IN" } }, { text: undefined, audio: wav(1000), source: "auto", targets: ["hi-IN"] });
    expect(of(heard.events, "heard")).toMatchObject([{ lang: "hi-IN", text: "छक्का!" }]);
    const silent = await run({ heard: { text: "", lang: null } }, { text: undefined, audio: wav(1000), source: "auto" });
    expect(silent.events.map((e) => e.type)).toEqual(["error", "done"]);
  });

  it("speaks again only when the dub overruns, and never faster than 1.25", async () => {
    const fits = await run({ speakMs: 2000 }, { speak: true, sourceMs: 2000 });
    expect(fits.count("speak")).toBe(1);
    const long = await run({ speakMs: 4000 }, { speak: true, sourceMs: 2000 });
    expect(long.count("speak")).toBe(2);
    expect(of(long.events, "audio")).toMatchObject([{ pace: 1.25, durationMs: 3200 }]);
  });

  it("ends quietly when the caller hangs up", async () => {
    const stop = new AbortController();
    const { client } = fakeClient({ write: SIX, delay: () => 30 });
    setTimeout(() => stop.abort(), 10);
    const events = await collect(runLine(line(), { client, signal: stop.signal }));
    expect(events.map((e) => e.type)).toEqual(["heard"]);
  });
});

it("the limiter waits instead of failing", async () => {
  const slot = limiter(2, 60); // One every 30 ms.
  const started = Date.now();
  await Promise.all([slot(), slot(), slot()]);
  expect(Date.now() - started).toBeGreaterThanOrEqual(58);
});
