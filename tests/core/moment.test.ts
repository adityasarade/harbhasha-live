import { describe, expect, it } from "vitest";
import { UsualLevel } from "../../src/core/level";
import { DELIVERY, momentOf } from "../../src/core/moment";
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
    ["Lovely cover drive, and they scamper through for a single.", "lift"],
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

  it("speaks a wicket louder, faster and higher than a score", () => {
    for (const knob of ["pace", "pitch", "loudness"] as const) expect(DELIVERY.peak[knob]).toBeGreaterThan(DELIVERY.calm[knob]);
    expect([defaultVoice("en-IN", "peak"), defaultVoice("en-IN", "calm")]).toEqual(["ashwin_en_sports_energetic", "ashwin_en_sports"]);
    expect(defaultVoice("hi-IN", "calm")).toBe(defaultVoice("hi-IN", "peak"));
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
