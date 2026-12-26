import { describe, expect, it } from "vitest";
import { captionAt, captionPieces } from "../../src/client/captions";
import { FakeTransport, fakeShow } from "../../src/client/fake";
import { applyEvent, captionFor, settled, type LiveLine } from "../../src/client/liveLines";
import { DEFAULT_SETTINGS, parseNames, voicesFor } from "../../src/client/settings";
import { channels, lineAt, planTrack } from "../../src/client/show";
import { failure } from "../../src/client/transport";

const blank = (id = "a", startMs = 1000): LiveLine => ({
  id, origin: "voice", startMs, endMs: startMs + 2000, targets: ["hi-IN"], results: {}, errors: [],
});

describe("captions", () => {
  const text = "He cannot believe it, and that is a very long walk all the way back to the pavilion for the captain tonight.";
  it("splits without losing words or passing the limit", () => {
    const pieces = captionPieces(text, 40);
    expect(pieces.join(" ")).toBe(text);
    expect(pieces.every((p) => p.length <= 40)).toBe(true);
  });
  it("moves through the pieces with the voice", () => {
    expect(captionAt(text, 0, 60)).toBe(captionPieces(text, 60)[0]);
    expect(captionAt(text, 1, 60)).toBe(captionPieces(text, 60).at(-1));
    expect(captionAt("", 0.5)).toBe("");
  });
});

describe("live lines", () => {
  it("keeps only what the events said", async () => {
    let line = blank();
    const req = { id: "a", text: "Four!", source: "en-IN", targets: ["hi-IN", "ur-IN"], domain: "cricket" } as const;
    for await (const ev of new FakeTransport(0).sendLine({ ...req, targets: [...req.targets] }, new AbortController().signal)) {
      line = applyEvent(line, ev, 5000);
    }
    expect(settled(line)).toBe(true);
    expect(line.heard).toBe("Four!");
    expect(line.results["hi-IN"]).toMatchObject({ status: "aired", captionAtMs: 5000, audio: { pace: 1 } });
    expect(line.results["ur-IN"]?.audio).toBeUndefined();
  });

  it("files errors under the language they belong to", () => {
    let line = applyEvent(blank(), { type: "error", id: "a", stage: "listen", message: "x" }, 0);
    line = applyEvent(line, { type: "error", id: "a", lang: "hi-IN", stage: "speak", message: "y" }, 0);
    expect(line.errors).toHaveLength(1);
    expect(line.results["hi-IN"]?.error?.stage).toBe("speak");
  });

  it("shows a caption when due, and follows the voice when it is late", () => {
    const line: LiveLine = { ...blank(), results: { "hi-IN": { text: "एक", captionAtMs: 5000 } } };
    expect(captionFor([line], "hi-IN", 10_900, 10_000)).toBeNull();
    expect(captionFor([line], "hi-IN", 11_100, 10_000)).toMatchObject({ text: "एक", lateMs: 0 });
    line.results["hi-IN"]!.play = { startMs: 14_000, endMs: 16_000, lateMs: 3000 };
    const next: LiveLine = { ...blank("b", 4500), results: { "hi-IN": { text: "दो", captionAtMs: 9000 } } };
    expect(captionFor([line, next], "hi-IN", 15_000, 10_000)).toMatchObject({ id: "a", lateMs: 3000, progress: 0.5 });
  });
});

describe("show", () => {
  const show = fakeShow();
  it("knows which languages speak", () => {
    const list = channels(show);
    expect(list).toHaveLength(23);
    expect(list.filter((c) => c.spoken)).toHaveLength(11);
  });
  it("captions follow the planned voice", () => {
    const plan = planTrack(show, "ta-IN");
    expect(lineAt(show, "ta-IN", plan, plan[2].startMs + 10)?.line.id).toBe("f2");
    expect(lineAt(show, "ta-IN", plan, 0)).toBeNull();
  });
});

describe("settings", () => {
  it("sends only what the person changed", () => {
    expect(voicesFor(["hi-IN"], DEFAULT_SETTINGS)).toEqual({});
    const s = { ...DEFAULT_SETTINGS, delivery: { pace: 1.1 }, clone: { voiceId: "v", name: "Me" }, useClone: true };
    expect(voicesFor(["as-IN", "ur-IN"], s)).toEqual({ "as-IN": { pace: 1.1, cloneVoiceId: "v" } });
    expect(parseNames("Rohit, Virat\n Virat ;;")).toEqual(["Rohit", "Virat"]);
  });
});

describe("failure", () => {
  const reply = (status: number, body: string, headers?: HeadersInit) => failure(new Response(body, { status, headers }));
  it("tells a rate limit from an empty budget", async () => {
    expect(await reply(429, "{}", { "retry-after": "7" })).toMatchObject({ kind: "rate", retryMs: 7000 });
    expect(await reply(429, '{"error":{"code":"daily_budget","message":"Done"}}')).toMatchObject({ kind: "budget", message: "Done" });
    expect(await reply(502, "<html>")).toMatchObject({ kind: "server" });
    expect(await reply(400, '{"error":"Too long"}')).toMatchObject({ kind: "refused", message: "Too long" });
  });
});
