import { describe, expect, it } from "vitest";
import { outcomeProblem } from "../../src/core/outcome";
import { boundaryWords, relevant } from "../../src/core/prompts";
import { getPhrasebook } from "../../src/core/phrasebook";
import type { LangCode } from "../../src/core/types";

type Case = [source: string, line: string, lang: LangCode];

describe("outcome check on English commentary", () => {
  it.each<Case>([
    ["Beaten all ends up! That one did plenty off the seam.", "पूर्णपणे चकला! अखेर त्रिफळाचीत!", "mr-IN"],
    ["No ball! He's overstepped, so that wicket won't count.", "नो बॉल! पायचीत!", "mr-IN"],
    ["Chopped on! He's dragged it back onto his own stumps.", "આઉટ! પોતાની જ વિકેટ પર, સ્ટમ્પ આઉટ!", "gu-IN"],
    ["He's holed out to long-off.", "झेल देऊन बसला लाँग ऑनला.", "mr-IN"],
    ["He's gone down on one knee and swept it for six.", "আউট! এক হাঁটু গেড়ে সুইপ করে বিশাল ছক্কা!", "bn-IN"],
    ["Huge appeal, but the umpire says not out.", "ज़ोरदार अपील और अंपायर ने आउट दे दिया!", "hi-IN"],
    ["Dropped! That was a sitter.", "कैच पकड़ लिया, आउट!", "hi-IN"],
    ["Edged, and taken at second slip!", "किनारा लगा, लेकिन कैच छूट गया!", "hi-IN"],
    ["That's a massive six!", "क्या शॉट, चौका!", "hi-IN"],
    ["Driven through the covers for four!", "கவர் டிரைவ், சிக்ஸர்!", "ta-IN"],
    ["They need 23 from 12 with four wickets in hand. Dot ball.", "रन आउट!", "hi-IN"],
    ["Beaten all ends up! That one did plenty off the seam.", "पूर्णपणे चकला! विकेट गेली.", "mr-IN"],
    ["They are having a long chat.", "लॉन्ग ऑन पर लंबी बातचीत हो रही है.", "hi-IN"],
    ["What a peach of a delivery!", "क्या कमाल की यॉर्कर!", "hi-IN"],
    ["Edged, but it drops well short of first slip.", "एज लगा, पर पहली स्लिप से पहले कैच छूट गया!", "hi-IN"],
  ])("fails: %s -> %s", (source, line, lang) => {
    expect(outcomeProblem(source, "en-IN", line, lang)).not.toBeNull();
  });

  it.each<Case>([
    ["Bowled him! Right through the gate!", "He is bowled. The ball passed between the bat and the pad.", "en-IN"],
    ["Bowled him! Through the gate, and the middle stump is out of the ground!", "बोल्ड! गेंद बल्ले और पैड के बीच से, और मिडिल स्टंप बाहर!", "hi-IN"],
    ["Chopped on! He's dragged it back onto his own stumps.", "બોલ્ડ! પોતાના જ સ્ટમ્પ પર!", "gu-IN"],
    ["He's cleaned him up with a beauty.", "त्रिफळा उडवला!", "mr-IN"],
    ["Up goes the finger! He's gone.", "अंपायर की उंगली उठ गई, आउट!", "hi-IN"],
    ["That's plumb, he has to go.", "एलबीडब्ल्यू! बिल्कुल सामने!", "hi-IN"],
    ["Edged, and taken at second slip!", "बॅटची कड लागली, स्लिपमध्ये झेल!", "mr-IN"],
    ["Dropped! That was a sitter.", "अरे, कैच छूट गया!", "hi-IN"],
    ["Beaten all ends up!", "बल्लेबाज़ पूरी तरह चकमा खा गए!", "hi-IN"],
    ["Gone all the way! That's out of the stadium.", "સીધો બાઉન્ડ્રીની બહાર, સિક્સર!", "gu-IN"],
    ["5 down for 40, now 188 for 6.", "40 पर 5 आउट, अब 188 पर 6!", "hi-IN"],
    ["Run out! Direct hit!", "ரன் அவுட்! டைரக்ட் ஹிட்!", "ta-IN"],
    ["Huge appeal for lbw, but the umpire says not out.", "એલબીડબલ્યુ માટે મોટી અપીલ, પણ અમ્પાયર આઉટ નથી આપતા.", "gu-IN"],
    ["Bumrah with a perfect yorker.", "बुमराह की शानदार यॉर्कर!", "hi-IN"],
    ["Caught at deep mid-wicket.", "डीप मिड विकेट पर कैच!", "hi-IN"],
  ])("passes: %s -> %s", (source, line, lang) => {
    expect(outcomeProblem(source, "en-IN", line, lang)).toBeNull();
  });
});

describe("outcome check on Indian commentary", () => {
  it("fails a swapped dismissal, a reversed one and a swapped boundary", () => {
    expect(outcomeProblem("बोल्ड! क्या गेंद थी!", "hi-IN", "Caught! What a ball!", "en-IN")).not.toBeNull();
    expect(outcomeProblem("कैच छूट गया! कोहली बच गए!", "hi-IN", "Bowled him! Kohli is gone!", "en-IN")).not.toBeNull();
    expect(outcomeProblem("छक्का! लॉन्ग ऑन के ऊपर से!", "hi-IN", "That's four over long-on!", "en-IN")).not.toBeNull();
  });
  it("passes faithful lines, and stays quiet when it is unsure", () => {
    expect(outcomeProblem("रन आउट! सीधा थ्रो!", "hi-IN", "धावचीत! थेट फेक!", "mr-IN")).toBeNull();
    expect(outcomeProblem("डंडे उड़ा दिए, क्या गेंद!", "hi-IN", "Bowled him! What a ball!", "en-IN")).toBeNull();
  });
});

describe("picking phrasebook entries", () => {
  const terms = (line: string) => relevant(getPhrasebook("mr-IN", "cricket")!, line).terms.map((t) => t.en);

  it("follows simple inflections", () => {
    for (const line of ["Edged!", "He edges it", "A thick edge"]) expect(terms(line)).toContain("edged");
    expect(terms("He swept that one")).toContain("sweep");
  });
  it("is not fooled by a word in another sense", () => {
    expect(terms("Four wickets in hand")).not.toContain("four");
    expect(terms("The middle stump is out of the ground")).not.toContain("stumped");
    expect(terms("It drops well short of first slip")).not.toContain("dropped");
    expect(terms("He has dropped it!")).toContain("dropped");
    expect(terms("Past the outside edge")).not.toContain("edged");
    expect(terms("The bowler is bowling well")).not.toContain("bowled");
    expect(terms("They are having a long chat")).not.toContain("long-on");
    expect(terms("Over long on!")).toContain("long-on");
  });
  it("reads a transcribed 6 as the shot, but leaves scores and counts alone", () => {
    expect(boundaryWords("That is a massive 6 over long on.")).toBe("That is a massive six over long on.");
    expect(boundaryWords("They run hard, and it is 4!")).toBe("They run hard, and it is four!");
    for (const same of ["188 for 6 after 16 overs, 4 wickets in hand", "87/4", "They need 6 from 4 balls", "145.6 kilometres"]) expect(boundaryWords(same)).toBe(same);
  });
  it("never sends a wicket example for a line without a wicket", () => {
    const book = getPhrasebook("mr-IN", "cricket")!;
    expect(relevant(book, "Beaten all ends up! That one did plenty off the seam.").examples).toEqual([]);
    expect(relevant(book, "Nice evening for cricket").examples).toEqual([]);
    expect(relevant(book, "Edged and caught at gully!").examples.length).toBeGreaterThan(0);
  });
});

describe("a wicket that goes missing", () => {
  it("turns away a line that never says the batter is bowled", () => {
    const source = "Bowled him right through the gate.";
    expect(outcomeProblem(source, "en-IN", "बॉलर ने बैट्समैन को बॉल, उसके बैट और पैड के बीच के गैप से डाली।", "hi-IN")).toMatch(/never says/);
    expect(outcomeProblem(source, "en-IN", "बोल्ड! बल्ले और पैड के बीच से अंदर घुस गई गेंद!", "hi-IN")).toBeNull();
    expect(outcomeProblem("Bowled him a full toss, and it's safe.", "en-IN", "फुल टॉस, और बच गए।", "hi-IN")).toBeNull();
  });
});
