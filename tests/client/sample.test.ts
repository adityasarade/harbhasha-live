import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LANGUAGES, VOICED } from "../../src/core/languages";

interface Track { text: string; audio?: string; durationMs?: number }
const show: { video: string; lines: { id: string; startMs: number; tracks: Record<string, Track> }[] } = JSON.parse(readFileSync("public/sample/show.json", "utf8"));

describe("the sample match", () => {
  it("has its video, every language on every line, and a clip for every voiced one", () => {
    expect(existsSync(`public${show.video}`)).toBe(true);
    for (const { id, tracks } of show.lines) {
      for (const { code } of LANGUAGES) expect(tracks[code]?.text, `${id} ${code}`).toBeTruthy();
      for (const { code } of VOICED) expect(existsSync(`public${tracks[code].audio}`), `${id} ${code}`).toBe(true);
    }
  });

  it("never talks over the next line", () => {
    show.lines.forEach((line, i) => {
      const next = show.lines[i + 1]?.startMs ?? Infinity;
      for (const [lang, t] of Object.entries(line.tracks)) expect(line.startMs + (t.durationMs ?? 0), `${line.id} ${lang}`).toBeLessThanOrEqual(next);
    });
  });
});
