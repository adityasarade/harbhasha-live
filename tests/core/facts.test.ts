import { describe, expect, it } from "vitest";
import { englishProblem, factProblem, nameProblem, namesIn, numberProblem } from "../../src/core/facts";
import { getPhrasebook } from "../../src/core/phrasebook";
import { asciiDigits, guessLanguage, scriptProblem, sounds, tidy } from "../../src/core/text";
import type { LangCode } from "../../src/core/types";

const CHASE = "They need twenty three runs from twelve balls, with four wickets in hand.";

describe("numbers", () => {
  it("reads digits in every Indian script", () => {
    expect(asciiDigits("२३ ২৩ ੨੩ ૨૩ ୨୩ ௨௩ ౨౩ ೨೩ ൨൩ ۲۳ ᱒᱓ ꯲꯳")).toBe(Array(12).fill("23").join(" "));
  });

  it.each<[LangCode, string]>([
    ["hi-IN", "बारह गेंदों में तेइस रन चाहिए, हाथ में चार विकेट हैं।"],
    ["hi-IN", "१२ गेंदों में २३ रन चाहिए, हाथ में ४ विकेट हैं।"],
    ["mr-IN", "बारा चेंडूत तेवीस धावा हव्यात, हातात चार विकेट."],
    ["gu-IN", "12 બોલમાં 23 રન જોઈએ, હાથમાં 4 વિકેટ છે."],
    ["bn-IN", "১২ বলে ২৩ রান লাগবে, হাতে ৪ উইকেট।"],
    ["te-IN", "పన్నెండు బంతుల్లో ఇరవై మూడు పరుగులు కావాలి, 4 వికెట్లు ఉన్నాయి."],
    ["ta-IN", "12 பால்ல 23 ரன் வேணும், கையில 4 விக்கெட் இருக்கு."],
  ])("accepts the right numbers in %s", (lang, line) => {
    expect(numberProblem(CHASE, "en-IN", line, lang)).toBeNull();
  });

  it.each<[LangCode, string, string]>([
    ["hi-IN", "बारह गेंदों में चौबीस रन चाहिए, हाथ में चार विकेट हैं।", "23"],
    ["bn-IN", "১২ বলে ৩৩ রান লাগবে, হাতে ৪ উইকেট।", "23"],
    ["mr-IN", "12 बॉलमध्ये 23 रन हवेत, हातात 5 विकेट आहेत.", "4"],
    ["mr-IN", "12 बॉलमध्ये 23 रन हवेत, हातात पाच विकेट आहेत.", "4"],
    ["gu-IN", "12 બોલમાં 23 રન જોઈએ, 4 વિકેટ, 145 ની સ્પીડ.", "145"],
  ])("rejects a changed or added number in %s", (lang, line, number) => {
    expect(numberProblem(CHASE, "en-IN", line, lang)).toContain(number);
  });

  it("does not demand a digit for a boundary, a place on the field or a milestone", () => {
    expect(numberProblem("Swept away for a massive six!", "en-IN", "स्वीप मारा, छक्का!", "hi-IN")).toBeNull();
    expect(numberProblem("Taken at second slip!", "en-IN", "स्लिप में कैच!", "hi-IN")).toBeNull();
    expect(numberProblem("He brings up his fifty.", "en-IN", "अर्धशतक पूरा!", "hi-IN")).toBeNull();
  });

  it("keeps decimals, scores and spoken speeds", () => {
    expect(numberProblem("145.5 kilometres an hour", "en-IN", "145.5 किलोमीटर प्रति घंटा", "hi-IN")).toBeNull();
    expect(numberProblem("145.5 kilometres an hour", "en-IN", "144.5 किलोमीटर प्रति घंटा", "hi-IN")).toContain("145.5");
    expect(numberProblem("That was one forty two kilometres an hour", "en-IN", "142 की रफ़्तार!", "hi-IN")).toBeNull();
    expect(numberProblem("भारत 87 पर 3", "hi-IN", "India are 87 for 3", "en-IN")).toBeNull();
    expect(numberProblem("भारत 87 पर 3", "hi-IN", "India are 78 for 3", "en-IN")).toContain("87");
  });
});

describe("names", () => {
  const squad = ["Virat Kohli", "Jasprit Bumrah", "Rohit Sharma", "India"];

  it("hears the same name in different scripts", () => {
    for (const name of ["बुमराह", "ബുംറ", "பும்ரா", "ਬੁਮਰਾਹ", "బుమ్రా"]) expect(sounds(name)).toBe(sounds("Bumrah"));
  });

  it("looks only for names the line mentions", () => {
    expect(namesIn("Rohit survives on 47", squad)).toEqual(["Rohit Sharma"]);
    expect(nameProblem("What a shot!", "क्या शॉट!", "hi-IN", squad)).toBeNull();
  });

  it("accepts part of a name, an inflected name and a country's own name", () => {
    expect(nameProblem("Kohli drives", "कोहलीने ड्राइव्ह मारला", "mr-IN", squad)).toBeNull();
    expect(nameProblem("Bumrah to bowl", "பும்ரா பந்து வீசுகிறார்", "ta-IN", squad)).toBeNull();
    expect(nameProblem("India need 24", "भारत को 24 चाहिए", "hi-IN", squad)).toBeNull();
  });

  it("needs the part that tells two players with one surname apart", () => {
    const two = ["Rohit Sharma", "Ishant Sharma"];
    expect(namesIn("Rohit Sharma on strike", two)).toEqual(["Rohit Sharma"]);
    expect(nameProblem("Rohit Sharma on strike", "ईशांत शर्मा स्ट्राइक पर", "hi-IN", two)).toContain("Rohit Sharma");
    expect(nameProblem("Rohit Sharma on strike", "रोहित स्ट्राइक पर", "hi-IN", two)).toBeNull();
    expect(nameProblem("Sharma on strike", "शर्मा स्ट्राइक पर", "hi-IN", two)).toBeNull();
    expect(nameProblem("Rohit Sharma on strike", "शर्मा स्ट्राइक पर", "hi-IN", ["Rohit Sharma"])).toBeNull();
  });

  it("rejects another player's name", () => {
    expect(nameProblem("Rohit survives on 47", "വിരാട് കോഹ്‌ലി 47-ൽ രക്ഷപ്പെട്ടു", "ml-IN", squad)).toContain("Rohit Sharma");
  });
});

describe("language", () => {
  it("rejects English spelled in Indian letters but not everyday loanwords", () => {
    expect(englishProblem("एज्ड एंड टेकन ऐट सेकंड स्लिप, दैट इज़ अ पीच", "hi-IN")).not.toBeNull();
    expect(englishProblem("ધેટ્સ આઉટ ઓફ ધ સ્ટેડિયમ, ધેટ ઇઝ હ્યુજ", "gu-IN")).not.toBeNull();
    expect(englishProblem("बोल्ड हिम!", "hi-IN")).not.toBeNull();
    expect(englishProblem("पवेलियन एंड से गेंद, और किनारे के पार निकल जाती है, इस बार", "hi-IN")).toBeNull();
    expect(englishProblem("बल्ले का किनारा लगा, और सेकंड स्लिप में कैच!", "hi-IN")).toBeNull();
  });

  it("does not respell another language in this one's letters", () => {
    const punjabi = "आख़िरी ਚਾਰ ਓਵਰਾਂ 'ਚ ਉਨ੍ਹਾਂ ਨੂੰ 33 ਚਾਹੀਦੇ।"; // What the writer really put in the Hindi slot.
    expect(tidy(punjabi, "hi-IN")).toBe(punjabi);
    expect(scriptProblem(tidy(punjabi, "hi-IN"), "hi-IN")).not.toBeNull();
    expect(scriptProblem(tidy("അത് ரொம்ப പിന്നിലേക്ക് പോയി.", "ml-IN"), "ml-IN")).not.toBeNull();
  });

  it("moves a name, and finishes one that changes script halfway", () => {
    expect(tidy("बुमराह ફરી આવે છે", "gu-IN", ["Jasprit Bumrah"])).toBe("બુમરાહ ફરી આવે છે");
    expect(tidy("बumrah की यॉर्कर", "hi-IN", ["Jasprit Bumrah"])).toBe("Bumrah की यॉर्कर");
  });

  it("rejects one stray mark or letter from another script, but not Latin names or digits", () => {
    expect(scriptProblem("बॉलَर सिर्फ देखते रह गए।", "hi-IN")).not.toBeNull();
    expect(scriptProblem("ಎಜ್, पर ಫಸ್ಟ್ ಸ್ಲಿಪ್ ಗಿಂತ ಮುಂಚೆ!", "kn-IN")).not.toBeNull();
    expect(scriptProblem("Bumrah की गेंद, 145.6 की रफ़्तार!", "hi-IN")).toBeNull();
    expect(scriptProblem("بالر صرف بيهي ڏسي سگهي ٿي.", "sd-IN")).toBeNull();
    expect(scriptProblem("मैच पूरी चाल्ली कन्नै खुʼल्ला ऐ।", "doi-IN")).toBeNull(); // Dogri's own apostrophe.
    expect(scriptProblem("اُسے بولڈ کر دیا!", "ur-IN")).toBeNull();
  });

  it("moves stray letters from a neighbouring script and leaves whole foreign lines to be rejected", () => {
    expect(tidy("రోહિત్ 47", "te-IN")).toBe("రోహిత్ 47");
    expect(tidy("போல்டு। அவுட்।।", "ta-IN")).toBe("போல்டு. அவுட்.");
    expect(scriptProblem("Edged and taken at slip", "hi-IN")).not.toBeNull();
    expect(scriptProblem("बumrah पवेलियन एंड से आते हैं", "hi-IN")).not.toBeNull();
    expect(scriptProblem("वो deep square leg के ऊपर स्वीप मारते हैं, और छक्का!", "hi-IN")).toBeNull();
  });

  it("notices Marathi in the Hindi slot, and the reverse", () => {
    expect(scriptProblem("कुमारने चार्ज दिला आणि फटका मारला", "hi-IN")).toContain("Marathi");
    expect(scriptProblem("कट ऑन! त्याने स्वतःच्या स्टंप्सवर बॅक केला.", "hi-IN")).toContain("Marathi");
    expect(scriptProblem("रन आउट! बॅकवर्ड पॉईंटवरून डायरेक्ट हिट!", "hi-IN")).toContain("Marathi");
    expect(scriptProblem("गेंद बाउंड्री के पार गई और छक्का", "mr-IN")).toContain("Hindi");
    expect(scriptProblem("रोहित शर्मा लळा आणि प्यार", "mr-IN")).toBeNull();
  });

  it("guesses the language of typed text", () => {
    expect(guessLanguage("What a shot!")).toBe("en-IN");
    expect(guessLanguage("चेंडू सीमारेषेपार गेला आहे")).toBe("mr-IN");
    expect(guessLanguage("क्या शॉट है")).toBe("hi-IN");
    expect(guessLanguage("என்ன ஷாட்!")).toBe("ta-IN");
  });

  it("passes every hand-written phrasebook example", () => {
    for (const lang of ["hi", "mr", "gu", "bn", "pa", "od", "ta", "te", "kn", "ml"].map((l) => `${l}-IN` as LangCode)) {
      for (const { en, say } of getPhrasebook(lang, "cricket")!.examples) {
        expect(factProblem(en, "en-IN", say, lang, [], "cricket"), `${lang}: ${say}`).toBeNull();
      }
    }
  });
});
