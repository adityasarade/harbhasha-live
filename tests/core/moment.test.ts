import { describe, expect, it } from "vitest";
import { UsualLevel } from "../../src/core/level";
import { DELIVERY, momentOf } from "../../src/core/moment";
import { VOICED } from "../../src/core/languages";
import type { Reading } from "../../src/core/read";
import { tidy } from "../../src/core/text";
import { defaultVoice } from "../../src/core/voices";

const of = (text: string, db?: number) => momentOf(text, "en-IN", "cricket", db);

describe("how big a moment is", () => {
  it.each([
    ["Bowled him! Right through the gate!", "peak"],
    ["What a hit! Over the boundary for six!", "peak"],
    ["They win it! They win it with two balls to spare!", "peak"],
    ["That brings up his century, off just fifty eight balls!", "peak"],
    ["Short ball, he pulls it away, and that races to the fence for four!", "lift"],
    ["Oh, he's put it down! That was a sitter at mid-wicket.", "lift"],
    ["Lovely cover drive, and they scamper through for a single.", "calm"],
    ["The pressure is on. Here comes the next ball.", "tense"],
    ["They need thirty three from the last four overs.", "tense"],
    ["Sixty six for five after sixteen overs. The target is ninety nine.", "calm"],
    ["The sixth wicket is down, and either side can still win this.", "calm"],
    ["He cannot believe it, and that is a long walk back to the pavilion.", "calm"],
    ["Just a gentle push into the covers, no run.", "calm"],
    ["He's hurt here. The physio is coming out to take a look.", "sombre"],
  ])("%s", (text, moment) => expect(of(text)).toBe(moment));

  it("reads Indian languages too", () => {
    expect(momentOf("बोल्ड! बल्ले और पैड के बीच से निकल गई गेंद!", "hi-IN", "cricket")).toBe("peak");
    expect(momentOf("16 ओवर के बाद 5 विकेट पर 66 रन।", "hi-IN", "cricket")).toBe("calm");
  });

  it("follows a raised voice one step up, and never plays down a wicket", () => {
    expect(of("Just a gentle push into the covers, no run.", 6)).toBe("lift");
    expect(of("Bowled him! Right through the gate!", -9)).toBe("peak");
    expect(momentOf("Three people were injured.", "en-IN", "news", 8)).toBe("sombre");
  });

  it("is moved by what Prism makes of the line, not only by its words", () => {
    const read = (text: string, reading: Reading) => momentOf(text, "en-IN", "cricket", undefined, reading);
    // A look back at a six is a view. The six itself is a six, however Prism files it.
    expect(read("That six in the last over changed the match.", { kind: "analysis", big: 0.1 })).toBe("calm");
    expect(read("Over the boundary for six!", { kind: "analysis", big: 0.1 })).toBe("peak");
    expect(read("That's sailed miles over the ropes", { kind: "call", big: 0.95 })).toBe("peak");
    expect(read("The sixth wicket is down, and either side can still win this.", { kind: "call", big: 0.92 })).toBe("calm");
    expect(read("Oh, he's put it down! That was a sitter.", { kind: "call", big: 0.9 })).toBe("lift");
    expect(read("That over changed it, the last over of the spell.", { kind: "analysis", big: 0.1 })).toBe("calm");
    expect(read("He marks his run-up, the field comes in.", { kind: "buildup", big: 0.04 })).toBe("tense");
  });

  it("never bends a voice, and keeps every take steady", () => {
    for (const d of Object.values(DELIVERY)) expect([d.pitch, d.temperature]).toEqual([0, 0.05]);
    expect(DELIVERY.peak.loudness).toBeGreaterThan(DELIVERY.calm.loudness);
  });

  it("gives one person the same voice in every language", () => {
    for (const sounds of ["man", "woman"] as const) {
      expect(new Set(VOICED.map((l) => defaultVoice(l.code, { sounds, nth: 0 }))).size).toBe(1);
    }
    expect(defaultVoice("ur-IN")).toBeUndefined();
  });
});

it("measures loudness against the speaker's own usual level", () => {
  const usual = new UsualLevel();
  expect([usual.add(0.1), usual.add(0.1), usual.add(0.1)]).toEqual([undefined, undefined, undefined]);
  expect(usual.add(0.2)).toBeCloseTo(6, 0);
  expect(usual.add(0)).toBeUndefined();
});

it("keeps Hindi's \"what a\" out of Marathi and spells ball in the language's letters", () => {
  expect(tidy("क्या शॉट! 58 balls मध्ये", "mr-IN")).toBe("काय शॉट! 58 बॉल मध्ये");
  expect(tidy("<wav>! ਛੱਕਾ!</wav>", "pa-IN")).toBe("ਛੱਕਾ!");
  expect(tidy("क्या शॉट!।", "hi-IN")).toBe("क्या शॉट!");
});

it("says the word commentators use for bowler and batter, endings kept", () => {
  expect(tidy("बाउलर बस देखता रह गया।", "hi-IN")).toBe("गेंदबाज़ बस देखता रह गया।");
  expect(tidy("बैट्समैनों के लिए मुश्किल", "hi-IN")).toBe("बल्लेबाज़ों के लिए मुश्किल");
  expect(tidy("बाउलरने बॉल टाकला", "mr-IN")).toBe("बॉलरने बॉल टाकला");
  expect(tidy("कलरबॉलर नहीं", "hi-IN")).toBe("कलरबॉलर नहीं");
});
