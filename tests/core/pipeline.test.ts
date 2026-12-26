import { describe, expect, it } from "vitest";
import { estimateRupees, groups, runLine } from "../../src/core/pipeline";
import { base64Of, bytesOf, encodeWav, samplesOf } from "../../src/core/audio";
import { VOICED } from "../../src/core/languages";
import { limiter } from "../../src/core/pace";
import { SarvamError } from "../../src/core/sarvam";
import { voiceprint } from "../../src/core/voiceprint";
import type { LangCode, LineRequest } from "../../src/core/types";
import { READING, collect, fakeClient, line, of, wav, type Script } from "./fake";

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
    const { events, count } = await run({ score: (q) => (q.includes("एक बड़ा छक्का") ? 0.9 : 0.5), translate: () => "एक बड़ा छक्का!" });
    expect(of(events, "line")).toMatchObject([{ status: "literal", text: "एक बड़ा छक्का!", faithful: 0.9 }]);
    expect(count("write")).toBe(2);
    expect(count("translate")).toBe(1);
  });

  it("tries the formal translation if the colloquial one changes a number, and holds the line back if both do", async () => {
    const chase = { text: "They need 23 from 12", targets: ["hi-IN"] as LangCode[] };
    const formal = await run({ write: {}, translate: (_, colloquial) => (colloquial ? "12 में 24 चाहिए" : "12 में 23 चाहिए") }, chase);
    expect(of(formal.events, "line")).toMatchObject([{ status: "literal", text: "12 में 23 चाहिए" }]);
    const none = await run({ write: {}, translate: () => "12 में 24 चाहिए" }, chase);
    expect(of(none.events, "line")).toEqual([]);
    expect(of(none.events, "error")).toMatchObject([{ lang: "hi-IN", stage: "check" }]);
  });

  it.each([
    ["Kohli is not out.", "रोहित बोल्ड!"],
    ["That's four!", "छक्का!"],
  ])("holds back a translation with the wrong facts: %s -> %s", async (text, wrong) => {
    const { events } = await run({ write: {}, translate: () => wrong }, { text, names: ["Virat Kohli", "Rohit Sharma"], speak: true });
    expect([of(events, "line"), of(events, "audio")]).toEqual([[], []]);
    expect(of(events, "error")).toMatchObject([{ lang: "hi-IN", stage: "check" }]);
  });

  it("holds back a translation that Prism rejects, and a caption with an invented six", async () => {
    const spoken = await run({ score: () => 0.5, translate: () => "एक बड़ा छक्का!" });
    expect(of(spoken.events, "line")).toEqual([]);
    expect(spoken.count("translate")).toBe(2);
    const caption = await run({ translate: () => "छक्का!" }, { text: "That's four!", targets: ["ne-IN"] });
    expect(of(caption.events, "line")).toEqual([]);
    expect(of(caption.events, "error")).toMatchObject([{ lang: "ne-IN", stage: "check" }]);
  });

  it("shows Prism the plain meaning only after it has passed the checks itself", async () => {
    const states = async (plain: string, score = 0.95) => {
      const { calls } = await run({ write: { "hi-IN": ["ऊपर, ऊपर!", "गेंद बहुत ऊँची गई!"], plain }, score: (q) => (q.includes("ऊपर, ऊपर") ? 0.3 : q.includes(plain) ? score : 0.95) }, { text: "Up, up and away!" });
      return calls.filter((c) => c.call === "judge" && !c.detail.startsWith(READING)).map((c) => c.detail.includes('"meaning"'));
    };
    expect(await states("The ball went very high.")).toEqual([false, true]);
    expect(await states("The ball went very high.", 0.5)).toEqual([false, false]);
    expect(await states("The batter is caught.")).toEqual([false, false]);
  });

  it("rewrites a line that Prism says is in another language", async () => {
    const { events } = await run({ language: (q) => (q.includes("ओए") ? 0.1 : 0.97), write: { "hi-IN": ["ओए छक्का!", "क्या छक्का!"] } });
    expect(of(events, "line")).toMatchObject([{ status: "repaired", text: "क्या छक्का!" }]);
  });

  it("does not air an unchecked line when Prism is down", async () => {
    const { events, count } = await run({ fail: (call) => (call === "judge" ? new SarvamError("upstream", 503) : undefined), translate: () => "छक्का!" });
    expect(of(events, "line")).toMatchObject([{ status: "literal", reason: "The fact check was not available." }]);
    expect([count("judge"), count("write")]).toEqual([2, 1]);
  });
});

describe("languages do not hold each other up", () => {
  const four: LangCode[] = ["hi-IN", "mr-IN", "gu-IN", "ta-IN"];

  it("asks for four languages in two calls, because Hindi and Marathi get mixed up in one", async () => {
    const { count } = await run({}, { targets: four });
    expect([count("write"), count("judge")]).toEqual([2, 2]);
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
    const ten = VOICED.map((l) => l.code).filter((c) => c !== "en-IN");
    const split = groups(ten, 4);
    expect(split.map((g) => g.length).sort()).toEqual([3, 3, 4]);
    expect(split.flat().sort()).toEqual([...ten].sort());
    for (const g of split) {
      for (const pair of [["hi-IN", "mr-IN"], ["hi-IN", "pa-IN"], ["mr-IN", "gu-IN"], ["ta-IN", "ml-IN"]] as LangCode[][]) expect(pair.every((l) => g.includes(l))).toBe(false);
    }
    expect(groups([], 4)).toEqual([]);
  });

  it("stops without a fallback when the key or the credits are gone", async () => {
    const { events, count } = await run({ fail: (call) => (call === "write" ? new SarvamError("credits", 402) : undefined) });
    expect(of(events, "error")).toMatchObject([{ stage: "write", message: "The Sarvam account has run out of credits" }]);
    expect(count("translate")).toBe(0);
  });
});

describe("the budget reserve", () => {
  it("covers the worst path: two drafts, two translations and four takes of the longest line", () => {
    const text = "That is a massive six over long-on, and the crowd are on their feet!";
    const perLang = (text.length * 3 + 60) * 0.002 + 4 * (text.length * 2 + 60) * 0.002;
    const reserve = estimateRupees(line({ text, targets: ["hi-IN", "ta-IN"], speak: true }));
    expect(reserve).toBeGreaterThan(2 * perLang);
    expect(reserve).toBeLessThan(2 * perLang + 0.3);
    expect(estimateRupees(line({ text, targets: ["ur-IN"] }))).toBeGreaterThan(2 * text.length * 0.002);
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
    expect(calls.map((c) => c.detail)).toContain("ur-IN formal Male: That's a massive six!");
    expect(of(events, "audio")).toEqual([]);
  });

  it("captions from the plain meaning once Prism passes it, with or without a voiced language beside it", async () => {
    const req = { text: "Through the gate! She has to go!" };
    for (const targets of [["ne-IN"], ["hi-IN", "ne-IN"]] as LangCode[][]) {
      const sources = async (score: number) => {
        const { calls } = await run({ write: { "hi-IN": "बोल्ड!", plain: "She is bowled." }, translate: () => "बोल्ड!", score: (q) => (q.includes("Plain meaning") ? score : 0.95) }, { ...req, targets });
        return calls.filter((c) => c.call === "translate" && c.detail.startsWith("ne-IN")).map((c) => c.detail);
      };
      expect(await sources(0.95)).toEqual(["ne-IN formal Female: She is bowled."]);
      expect(await sources(0.5)).toEqual([`ne-IN formal Female: ${req.text}`]);
    }
  });

  it("still captions when the writer fails, and prefers Sindhi in its usual letters", async () => {
    const down = await run({ translate: () => "छक्का!", fail: (call) => (call === "write" ? new SarvamError("upstream") : undefined) }, { targets: ["ne-IN"] });
    expect(of(down.events, "line")).toHaveLength(1);
    const sindhi = await run({ write: { plain: "It is six." }, translate: (_, __, text) => (text === "It is six." ? "ڇڪو!" : "छको!") }, { targets: ["sd-IN"] });
    expect(of(sindhi.events, "line")).toMatchObject([{ text: "छको!" }]);
  });

  it("uses the detected language, and says so when nothing was heard", async () => {
    const heard = await run({ heard: { text: "छक्का!", lang: "hi-IN" } }, { text: undefined, audio: wav(1000), source: "auto", targets: ["hi-IN"] });
    expect(of(heard.events, "heard")).toMatchObject([{ lang: "hi-IN", text: "छक्का!" }]);
    const silent = await run({ heard: { text: "", lang: null } }, { text: undefined, audio: wav(1000), source: "auto" });
    expect(silent.events.map((e) => e.type)).toEqual(["error", "done"]);
  });

  it("hears the wicket when speech to text writes 'balled'", async () => {
    const said = { text: undefined, audio: wav(1000), targets: ["en-IN"] as LangCode[] };
    for (const heard of ["Balled him right through the gate.", "Bold him right through the gate.", "Bowed him right through the gate."]) {
      expect(of((await run({ heard: { text: heard, lang: "en-IN" } }, said)).events, "heard")).toMatchObject([{ text: "Bowled him right through the gate." }]);
    }
    expect(of((await run({ heard: { text: "A bold shot, and a ball to remember.", lang: "en-IN" } }, said)).events, "heard")).toMatchObject([{ text: "A bold shot, and a ball to remember." }]);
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

describe("reading the line before writing it", () => {
  it("tells the writer what kind of line it is, and says so to the page", async () => {
    const { events, calls } = await run({ read: { kind: "score", big: 0.03 }, write: { "hi-IN": "5 विकेट पर 66 रन" } }, { text: "Sixty six for five." });
    expect(of(events, "tone")).toMatchObject([{ kind: "score", moment: "calm", domain: "cricket" }]);
    expect(calls.find((c) => c.call === "write")!.detail).toContain("Reading out the score");
  });

  it("works out the sport when it is not told", async () => {
    const { events, calls } = await run({ read: { kind: "call", big: 0.9, sport: "kabaddi" }, write: { "hi-IN": "सुपर टैकल!" } }, { text: "Super tackle!", domain: "auto" });
    expect(of(events, "tone")).toMatchObject([{ domain: "kabaddi", moment: "peak" }]);
    expect(calls.find((c) => c.call === "write")!.detail).toContain("Super tackle!");
  });

  it("still calls the match when Prism cannot read the line", async () => {
    const down = new SarvamError("upstream", 503);
    const { events } = await run({ fail: (call, detail) => (call === "judge" && detail.startsWith(READING) ? down : undefined) });
    expect(of(events, "tone")).toEqual([]);
    expect(of(events, "line")).toMatchObject([{ status: "aired" }]);
  });
});

describe("following how the commentator said it", () => {
  const manner = { pitch: Array(12).fill(3), level: Array(12).fill(0), spokenMs: 2000 };

  it("asks for uncompressed sound only when there is a manner to copy", async () => {
    const formats = async (over: Partial<LineRequest>) => {
      const fake = fakeClient({ write: SIX });
      const seen: (string | undefined)[] = [];
      const client = { ...fake.client, speak: (req: Parameters<typeof fake.client.speak>[0]) => (seen.push(req.format), fake.client.speak(req)) };
      const events = await collect(runLine(line({ speak: true, ...over }), { client }));
      expect(of(events, "audio").length).toBeGreaterThan(0);
      return [...new Set(seen)];
    };
    expect(await formats({})).toEqual(["mp3"]);
    expect(await formats({ manner })).toEqual(["wav"]);
  });

  it("airs the dub as Bulbul spoke it when there is no voice in it to bend", async () => {
    const { events } = await run({ speakMs: 1500 }, { manner, speak: true });
    expect(of(events, "audio")[0]).toMatchObject({ mime: "audio/wav", durationMs: Math.round(1500 / 1.03) });
  });

  it("listens to the dub, and asks again when it has the wrong tone", async () => {
    const quiet = { pitch: Array(12).fill(0), level: Array(12).fill(0), spokenMs: 2000 };
    const heights = async (text: string, takes: number[], manner = quiet) => {
      const fake = fakeClient({ write: { "hi-IN": text === "That's a massive six!" ? "क्या शॉट, छक्का!" : "मौसम अच्छा है।" }, read: { kind: "chat", big: text.includes("six") ? 0.95 : 0.02 } });
      let n = 0;
      const client = {
        ...fake.client,
        speak: async () => {
          const hz = takes[n++];
          const samples = Float32Array.from({ length: 32_000 }, (_, i) => [1, 2, 3, 4, 5].reduce((sum, k) => sum + (Math.cos((2 * Math.PI * hz * k * i) / 16_000) / k) * 0.2, 0));
          return { base64: base64Of(encodeWav(samples, 16_000)), mime: "audio/wav" as const, rupees: 0.1 };
        },
      };
      const [audio] = of(await collect(runLine(line({ text, speak: true, manner }), { client })), "audio");
      const sound = samplesOf(bytesOf(audio.base64))!;
      return { n, hz: voiceprint(sound.samples)!.pitch };
    };
    const calm = await heights("It is a lovely day here.", [220, 135]);
    expect(calm.n).toBe(2);
    expect(calm.hz).toBeLessThan(145);
    expect((await heights("It is a lovely day here.", [140])).n).toBe(1);
    // A shout that came back flat gets two livelier takes, and the nearest airs.
    const shout = { ...quiet, pitch: Array(12).fill(7) };
    const six = await heights("That's a massive six!", [135, 150, 200], shout);
    expect(six.n).toBe(3);
    expect(six.hz).toBeGreaterThan(195);
    // A six may be as high as it likes.
    expect((await heights("That's a massive six!", [220])).n).toBe(1);
  });
});
