/** Script helpers. The main Indian scripts share one layout in Unicode, so most checks can run on a single folded form. */
import { byCode, VOICED } from "./languages";
import type { LangCode } from "./types";

type Script = "Latn" | "Deva" | "Beng" | "Guru" | "Gujr" | "Orya" | "Taml" | "Telu" | "Knda" | "Mlym" | "Arab" | "Olck" | "Mtei";

const SCRIPT_OF: Record<LangCode, Script> = {
  "en-IN": "Latn", "hi-IN": "Deva", "mr-IN": "Deva", "ne-IN": "Deva", "kok-IN": "Deva", "sa-IN": "Deva", "mai-IN": "Deva",
  "brx-IN": "Deva", "doi-IN": "Deva", "bn-IN": "Beng", "as-IN": "Beng", "pa-IN": "Guru", "gu-IN": "Gujr", "od-IN": "Orya",
  "ta-IN": "Taml", "te-IN": "Telu", "kn-IN": "Knda", "ml-IN": "Mlym", "ur-IN": "Arab", "ks-IN": "Arab", "sd-IN": "Deva",
  "sat-IN": "Olck", "mni-IN": "Mtei",
};

const SCRIPT_TEST: Record<Script, RegExp> = {
  Latn: /\p{Script=Latin}/u, Deva: /\p{Script=Devanagari}/u, Beng: /\p{Script=Bengali}/u, Guru: /\p{Script=Gurmukhi}/u,
  Gujr: /\p{Script=Gujarati}/u, Orya: /\p{Script=Oriya}/u, Taml: /\p{Script=Tamil}/u, Telu: /\p{Script=Telugu}/u,
  Knda: /\p{Script=Kannada}/u, Mlym: /\p{Script=Malayalam}/u, Arab: /\p{Script_Extensions=Arabic}/u, Olck: /\p{Script=Ol_Chiki}/u,
  Mtei: /\p{Script=Meetei_Mayek}/u,
};

/** Letters per script. */
function scripts(text: string): Map<Script, number> {
  const counts = new Map<Script, number>();
  for (const ch of text) {
    if (!/\p{L}/u.test(ch)) continue;
    for (const name of Object.keys(SCRIPT_TEST) as Script[]) {
      if (SCRIPT_TEST[name].test(ch)) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
        break;
      }
    }
  }
  return counts;
}

// Everyday words that only one of the two languages uses.
const MARATHI =
  /ळ|(?:^|\s)(?:आहे|आहेत|आणि|नाही|झाला|झाली|झालं|गेला|गेली|मारला|होता|पण|त्याने|त्यांनी|केला|केली|केलं|झेल|\S+(?:च्या|वरून|मध्ये|साठी))(?=$|[\s.,!?।])/u;
const HINDI = /(?:^|\s)(?:है|हैं|और|में|नहीं|गए|गया|लेकिन)(?=$|[\s.,!?।])/u;

/** Best guess for typed text with no stated language. Devanagari is read as Hindi unless it carries clear Marathi words. */
export function guessLanguage(text: string): LangCode {
  const top = [...scripts(text)].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Latn";
  if (top === "Deva") return MARATHI.test(text) ? "mr-IN" : "hi-IN";
  const first: Record<Exclude<Script, "Deva">, LangCode> = {
    Latn: "en-IN", Beng: "bn-IN", Guru: "pa-IN", Gujr: "gu-IN", Orya: "od-IN", Taml: "ta-IN", Telu: "te-IN", Knda: "kn-IN",
    Mlym: "ml-IN", Arab: "ur-IN", Olck: "sat-IN", Mtei: "mni-IN",
  };
  return first[top];
}

const BLOCK: Partial<Record<Script, number>> = {
  Deva: 0x900, Beng: 0x980, Guru: 0xa00, Gujr: 0xa80, Orya: 0xb00, Taml: 0xb80, Telu: 0xc00, Knda: 0xc80, Mlym: 0xd00,
};
// Tamil has one letter where the others have four.
const TAMIL_LETTER: Record<number, number> = { 0x16: 0x15, 0x17: 0x15, 0x18: 0x15, 0x1b: 0x1a, 0x1d: 0x1c, 0x20: 0x1f, 0x21: 0x1f, 0x22: 0x1f, 0x25: 0x24, 0x26: 0x24, 0x27: 0x24, 0x2b: 0x2a, 0x2c: 0x2a, 0x2d: 0x2a };
/**
 * The word commentators really use, for the ones the writer keeps respelling. A viewer picked out "बाउलर": the voice reads
 * it as a strange word, and on Hindi TV it is गेंदबाज़ anyway. Endings such as the plural ों are kept.
 */
const SAY: Partial<Record<LangCode, [RegExp, string][]>> = {
  "hi-IN": [
    [/(?<![\p{L}\p{M}])(?:बाउलर|बौलर|बोलर|बॉलर)(?=ों?(?![\p{L}\p{M}])|(?![\p{L}\p{M}]))/gu, "गेंदबाज़"],
    [/(?<![\p{L}\p{M}])(?:बैट्समैन|बैट्समेन|बैटर|बल्लेबाज)(?=ों?(?![\p{L}\p{M}])|(?![\p{L}\p{M}]))/gu, "बल्लेबाज़"],
    [/(?<![\p{L}\p{M}])यार्कर(?![\p{L}\p{M}])/gu, "यॉर्कर"],
    [/पैदल यात्रा/gu, "वापसी"],
  ],
  "mr-IN": [
    [/(?<![\p{L}\p{M}])(?:बाउलर|बौलर)/gu, "बॉलर"],
    // मॅच is feminine in Marathi.
    [/(?<![\p{L}\p{M}])हा मॅच(?![\p{L}\p{M}])/gu, "ही मॅच"],
  ],
  "gu-IN": [
    [/(?<![\p{L}\p{M}])(?:બાઉલર|બૉલર)/gu, "બોલર"],
    // વિકેટ is feminine in Gujarati, and બોલ is masculine.
    [/([\p{L}\p{M}]+)ો વિકેટ પડ્યો/gu, "$1ી વિકેટ પડી"],
    [/બોલ આવી રહી છે/gu, "બોલ આવી રહ્યો છે"],
  ],
};
const BALL: Partial<Record<Script, string>> = { Deva: "बॉल", Beng: "বল", Guru: "ਬਾਲ", Gujr: "બોલ", Orya: "ବଲ", Taml: "பால்", Telu: "బాల్", Knda: "ಬಾಲ್", Mlym: "ബോൾ" };
const DANDA_LANGS = new Set<LangCode>(["hi-IN", "bn-IN", "as-IN", "od-IN", "pa-IN", "ne-IN", "sa-IN", "mai-IN", "brx-IN", "doi-IN", "kok-IN", "sat-IN", "mni-IN"]);

/**
 * When the writer handles several languages at once it sometimes slips a letter from a neighbour's script into a word,
 * as in "రోహિత్". The scripts line up in Unicode, so those letters can be moved across without another model call.
 * A whole word in another script is moved only if it is a name. Any other such word is another language, and respelling
 * it would hide that: a Punjabi line once aired as Hindi this way. Those words stay, for scriptProblem to reject.
 */
const bare = (sentence: string) => sentence.replace(/[!।.?\s]+$/, "");

export function tidy(text: string, lang: LangCode, names: readonly string[] = []): string {
  const own = SCRIPT_OF[lang];
  const home = BLOCK[own];
  // Seen once in 240 lines: "<wav>...</wav>" around the line, and a line that opened with a lone "!".
  let out = text.normalize("NFC").replace(/<[^<>]*>/g, "").replace(/^[\s!?.,।]+/, "");
  if (home !== undefined) {
    const nameWords = names.flatMap((name) => words(name)).filter((w) => w.length > 2);
    const nameSounds = new Set(nameWords.map(sounds).filter((s) => s.length > 1));
    out = out.replace(/[\p{L}\p{M}]+/gu, (word) => {
      const latin = word.match(/\p{Script=Latin}+/gu);
      if (latin && latin[0].length < word.length) {
        // "बumrah": the writer changed scripts halfway through a name. The voice reads names in English letters well.
        const tail = latin.join("").toLowerCase();
        return (tail.length > 2 && nameWords.find((name) => name.toLowerCase().endsWith(tail))) || word;
      }
      const homely = [...word].some((ch) => SCRIPT_TEST[own].test(ch));
      return homely || nameSounds.has(sounds(word)) ? move(word, own, home) : word;
    });
  }
  // The writer slips Hindi's "what a" into Marathi, and leaves this one word in English letters.
  if (lang === "mr-IN") out = out.replace(/(?<![\p{L}\p{M}])क्या(?![\p{L}\p{M}])/gu, "काय");
  for (const [heard, say] of SAY[lang] ?? []) out = out.replace(heard, say);
  if (BALL[own]) out = out.replace(/\bballs?\b/gi, BALL[own]);
  if (!DANDA_LANGS.has(lang)) out = out.replace(/\s*[।॥]+/g, ".");
  if (VOICED.some((l) => l.code === lang)) out = asciiDigits(out);
  out = out.replace(/।[।.]+/g, "।").replace(/([!?])\s*[।.,]+/g, "$1").trim();
  // The writer sometimes opens and closes with the same shout: "Bowled! Through the gate! Bowled!"
  const [first, ...rest] = out.split(/(?<=[!।.?])\s+/);
  return rest.length > 1 && bare(rest.at(-1)!) === bare(first) ? [first, ...rest.slice(0, -1)].join(" ") : out;
}

function move(word: string, own: Script, home: number): string {
  return word.replace(/[\u0900-\u0963\u0970-\u0d7f]/g, (ch) => {
    const code = ch.charCodeAt(0);
    if (0x900 + Math.floor((code - 0x900) / 0x80) * 0x80 === home) return ch;
    const offset = offsetOf(ch);
    if (offset === null) return "";
    const moved = String.fromCharCode(home + (own === "Taml" ? TAMIL_LETTER[offset] ?? offset : offset));
    return /\p{Assigned}/u.test(moved) ? moved : "";
  });
}

/** Sarvam writes most Sindhi in Devanagari and some in Arabic letters. Both are right. */
const ALSO: Partial<Record<LangCode, Script>> = { "sd-IN": "Arab" };

/** False for a Sindhi line in Arabic letters. It is right, but a track should not switch letters if it can be helped. */
export const inUsualScript = (text: string, lang: LangCode) => !ALSO[lang] || !SCRIPT_TEST[ALSO[lang]].test(text);

/** Why the line is not properly written in the language's own script, or null. */
export function scriptProblem(text: string, lang: LangCode): string | null {
  const counts = scripts(text);
  const own = SCRIPT_OF[lang];
  const latin = counts.get("Latn") ?? 0;
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  // One stray letter or vowel mark is enough: the voice stumbles on it, and a whole word means another language.
  const ours = [own, "Latn" as const, ...(ALSO[lang] ? [ALSO[lang]] : [])];
  const stray = [...text.normalize("NFC")].find((ch) => /[\p{L}\p{M}]/u.test(ch) && !/\p{Script=Common}/u.test(ch) && !ours.some((name) => SCRIPT_TEST[name].test(ch)));
  if (stray) return `Some of it was in another script. Write only ${byCode(lang).name}, in ${byCode(lang).name} letters.`;
  // Written side by side in one call, Hindi and Marathi sometimes land in each other's place.
  if (lang === "hi-IN" && MARATHI.test(text) && !HINDI.test(text)) return "It was in Marathi. Write only Hindi.";
  if (lang === "mr-IN" && HINDI.test(text) && !MARATHI.test(text)) return "It was in Hindi. Write only Marathi.";
  // Bulbul reads English words in English letters well, so a few terms are fine. A word that switches halfway is not.
  if (own !== "Latn" && /(?!\p{Script=Latin})\p{L}\p{M}*\p{Script=Latin}{2}/u.test(text)) return `One word mixed English letters with ${byCode(lang).name} ones.`;
  if (own !== "Latn" && latin / total > 0.45) return `Too much of it was in English letters. Write every word in ${byCode(lang).name} script.`;
  return null;
}

/** Any script's digits to 0-9. */
export const asciiDigits = (text: string) =>
  text.replace(/\p{Nd}/gu, (ch) => {
    const code = ch.codePointAt(0)!;
    if (code < 0x80) return ch;
    // Indian blocks keep zero at xx66 or xxE6. Arabic, Ol Chiki and Meetei Mayek keep it at xxx0.
    return String(code >= 0x900 && code <= 0xd7f ? ((code - 0x966) % 0x80 + 0x80) % 0x80 : code & 0xf);
  });

const CHILLU: Record<number, number> = { 0x7a: 0x23, 0x7b: 0x28, 0x7c: 0x30, 0x7d: 0x32, 0x7e: 0x33, 0x7f: 0x15 };

/** Offset inside the shared Indian block layout, or null for any other character. */
function offsetOf(ch: string): number | null {
  const code = ch.codePointAt(0)!;
  if (code < 0x900 || code > 0xd7f) return null;
  const offset = (code - 0x900) % 0x80;
  const block = 0x900 + Math.floor((code - 0x900) / 0x80) * 0x80;
  if (block === 0xd00 && CHILLU[offset]) return CHILLU[offset];
  if (block === 0x980 && offset === 0x4e) return 0x24; // Bengali khanda ta
  if (block === 0x980 && (offset === 0x70 || offset === 0x71)) return offset === 0x70 ? 0x30 : 0x35; // Assamese ra and wa
  if (block === 0xa00 && offset === 0x70) return 0x02; // Gurmukhi tippi
  if (block === 0xa00 && offset === 0x71) return null; // Gurmukhi addak only doubles a letter
  if (block === 0xb00 && offset === 0x71) return 0x35; // Odia wa
  return offset;
}

// Spelling differences that do not change the word: long and short vowels, e/ai, o/au, nukta.
const SAME: Record<number, number> = {
  0x08: 0x07, 0x0a: 0x09, 0x0d: 0x0f, 0x0e: 0x0f, 0x10: 0x0f, 0x11: 0x13, 0x12: 0x13, 0x14: 0x13,
  0x40: 0x3f, 0x42: 0x41, 0x45: 0x47, 0x46: 0x47, 0x48: 0x47, 0x49: 0x4b, 0x4a: 0x4b, 0x4c: 0x4b,
  0x01: 0x02, 0x29: 0x28, 0x31: 0x30, 0x34: 0x33, 0x58: 0x15, 0x59: 0x16, 0x5a: 0x17, 0x5b: 0x1c, 0x5c: 0x21, 0x5d: 0x22, 0x5e: 0x2b, 0x5f: 0x2f,
};
const VIRAMA = 0x4d;
const NASALS = new Set([0x19, 0x1e, 0x23, 0x28, 0x2e]);

/** Folds a word in any main Indian script to one loose Devanagari spelling, so "तेईस" and "तेइस", or "एन्ड" and "એંડ", compare equal. */
export function fold(word: string): string {
  const codes: number[] = [];
  let other = "";
  for (const ch of word.normalize("NFC").toLowerCase()) {
    const offset = offsetOf(ch);
    if (offset === null) {
      if (/[\p{L}\p{N}]/u.test(ch)) other += ch;
      continue;
    }
    if (offset === 0x3c || offset === 0x03) continue; // nukta, visarga
    codes.push(SAME[offset] ?? offset);
  }
  let out = "";
  for (let i = 0; i < codes.length; i++) {
    if (codes[i] === VIRAMA) continue;
    if (codes[i + 1] === VIRAMA && codes[i + 2] === codes[i]) continue; // doubled letter
    out += String.fromCharCode(0x900 + (NASALS.has(codes[i]) && codes[i + 1] === VIRAMA && i + 2 < codes.length ? 0x02 : codes[i]));
  }
  return other + out;
}

export const words = (text: string) => text.match(/[\p{L}\p{M}\p{N}\u200c\u200d']+/gu) ?? [];

const SOUND = (offset: number): string => {
  if (offset === 0x02) return "N";
  if (offset < 0x15 || offset > 0x39) return "";
  if (offset <= 0x18) return "K";
  if (NASALS.has(offset)) return "N";
  if (offset <= 0x1d) return "S";
  if (offset <= 0x27) return "T";
  if (offset <= 0x2d || offset === 0x35) return "P";
  if (offset === 0x30) return "R";
  if (offset === 0x32 || offset === 0x33) return "L";
  if (offset >= 0x36 && offset <= 0x38) return "S";
  return ""; // ya, ha
};

/** Consonant sounds only, so "Bumrah", "बुमराह" and "பும்ரா" all give "PNR". Empty for scripts it cannot read. */
export function sounds(word: string): string {
  let out = "";
  if (/\p{Script=Latin}/u.test(word)) {
    out = word
      .toLowerCase()
      .replace(/'s$/, "")
      .replace(/^kn/, "n").replace(/^wr/, "r").replace(/ght/g, "t").replace(/tion/g, "sn").replace(/ph/g, "p")
      .replace(/tch|ch|sh|dge?|ge$|c(?=[eiy])/g, "s").replace(/w(?![aeiouy])/g, "").replace(/x/g, "ks")
      .replace(/[^a-z]|[aeiouyh]/g, "")
      .replace(/[kgcq]/g, "K").replace(/[jzs]/g, "S").replace(/[td]/g, "T").replace(/[pbfvw]/g, "P").replace(/[nm]/g, "N")
      .toUpperCase();
  } else {
    // Tamil and Malayalam write a hard t as a doubled or mixed r.
    for (const ch of word.normalize("NFC").replace(/ற்ற|റ്റ/g, "ட")) {
      const offset = offsetOf(ch);
      if (offset !== null) out += SOUND(SAME[offset] ?? offset);
    }
  }
  return out.replace(/(.)\1+/g, "$1");
}
