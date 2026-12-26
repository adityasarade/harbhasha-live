import { describe, expect, it } from "vitest";
import { factProblem } from "../../src/core/facts";
import { describeCounts, englishCounts } from "../../src/core/roles";
import type { LangCode } from "../../src/core/types";

const CHASE = "Sixty six for five after sixteen overs, chasing ninety nine to win.";
const check = (source: string, line: string, lang: LangCode) => factProblem(source, "en-IN", line, lang, [], "cricket");

describe("reading what numbers count", () => {
  it.each([
    [CHASE, { 66: "runs", 5: "wickets lost", 16: "overs", 99: "target" }],
    ["They need twelve from six balls.", { 12: "needed", 6: "balls" }],
    ["142 for 5, and they need 50 to win.", { 142: "runs", 5: "wickets lost", 50: "needed" }],
    ["They need thirty three from the last four overs.", { 33: "needed", 4: "overs" }],
    ["Six down now, and this match is wide open.", { 6: "wickets lost" }],
    ["Eighteen required off the final over, with 2 wickets in hand.", { 18: "needed", 2: "wickets in hand" }],
    ["India lead Australia by 23.", { 23: "margin" }],
    ["He hits one for six, down on one knee!", {}],
    ["Back to back: six, four, six!", {}],
  ])("%s", (line, roles) => expect(Object.fromEntries(englishCounts(line).map((c) => [c.n, c.role]))).toEqual(roles));

  it("tells the writer that a target is not runs still needed", () => {
    expect(describeCounts("Chasing 99 to win.")).toContain("not how many runs are still needed");
    expect(describeCounts("What a shot!")).toBe("");
  });
});

describe("numbers that keep their value but change their meaning", () => {
  it.each<[string, string, LangCode]>([
    ["142 for 5.", "1 विकेट पर 142 रन।", "hi-IN"],
    ["They need 12 from 6 balls.", "12 गेंदों में 6 रन चाहिए!", "hi-IN"],
    ["They need 12 from 6 balls.", "12 பந்தில் 6 ரன் வேணும்!", "ta-IN"],
    ["They need 12 from 6 balls.", "They need 6 from 12 balls.", "en-IN"],
    ["They need 50 to win.", "जीतने के लिए 1 रन चाहिए।", "hi-IN"],
    ["They need 50 to win.", "जीतने के लिए एक रन चाहिए।", "hi-IN"],
    [CHASE, "16 ओवर के बाद 5 विकेट पर 66, जीतने के लिए 99 चाहिए।", "hi-IN"],
    [CHASE, "16 ਓਵਰਾਂ ਬਾਅਦ 5 ਰਨ 'ਤੇ 66, 99 ਦਾ ਚੇਜ਼।", "pa-IN"],
    ["66 for 5 after 16 overs.", "5 पर 66, 16 ओवर के बाद।", "hi-IN"],
    ["Six down now, and this match is wide open.", "ছক্কা ডাউন, আর ম্যাচ এখন পুরো খোলা।", "bn-IN"],
    ["Six down now, and this match is wide open.", "సిక్స్ డౌన్, మ్యాచ్ ఇప్పుడు ఎవరిదైనా.", "te-IN"],
    ["Six down now, and this match is wide open.", "छक्का डाउन, मैच खुला है।", "hi-IN"],
    ["Six down now, and this match is wide open.", "சிக்ஸர் டவுன், மேட்ச் யாருக்கும் போகலாம்.", "ta-IN"],
  ])("fails: %s -> %s", (source, line, lang) => expect(check(source, line, lang)).not.toBeNull());

  it.each<[string, string, LangCode]>([
    ["142 for 5.", "5 विकेट पर 142 रन।", "hi-IN"],
    ["142 for 5.", "142 पर 5।", "hi-IN"],
    ["They need 12 from 6 balls.", "छह गेंदों में बारह रन चाहिए!", "hi-IN"],
    ["They need 12 from 6 balls.", "ஆறு பந்தில் 12 ரன் வேணும்!", "ta-IN"],
    [CHASE, "16 षटकांनंतर 5 बाद 66, लक्ष्य 99.", "mr-IN"],
    [CHASE, "16 ஓவர்ல 5 விக்கெட்டுக்கு 66, இலக்கு 99.", "ta-IN"],
    [CHASE, "16 ఓవర్ల తర్వాత 5 వికెట్లకు 66, లక్ష్యం 99.", "te-IN"],
    ["Six down now, and this match is wide open.", "৬ উইকেট পড়ে গেছে, ম্যাচ এখন যে কারও।", "bn-IN"],
    ["Six down now, and this match is wide open.", "छह विकेट गिर चुके हैं, मैच किसी का भी हो सकता है।", "hi-IN"],
    ["It's all about who blinks first.", "ആര് ആദ്യം തെറ്റ് ചെയ്യും എന്നതാണ് കാര്യം.", "ml-IN"],
    ["India lead Australia by 23, with the whole session to come.", "भारत ऑस्ट्रेलियापेक्षा 23 धावांनी पुढे, आणि पूर्ण सत्र बाकी आहे.", "mr-IN"],
    ["That's four runs.", "चौकार! बाउंड्री!", "mr-IN"],
    ["First four of the innings!", "पारी का पहला चौका!", "hi-IN"],
    ["That's a massive six over long-on!", "लॉन्ग ऑन के ऊपर से लंबा छक्का!", "hi-IN"],
  ])("passes: %s -> %s", (source, line, lang) => expect(check(source, line, lang)).toBeNull());

  it("works from an Indian source too", () => {
    expect(factProblem("6 गेंदों में 12 रन चाहिए!", "hi-IN", "12 चेंडूत 6 धावा हव्यात!", "mr-IN", [], "cricket")).not.toBeNull();
    expect(factProblem("6 गेंदों में 12 रन चाहिए!", "hi-IN", "6 चेंडूत 12 धावा हव्यात!", "mr-IN", [], "cricket")).toBeNull();
  });
});
