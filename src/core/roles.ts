/**
 * What each number in a line counts. A line can keep every number and still be wrong: "12 from 6 balls" and
 * "6 from 12 balls" hold the same two. Prism catches those swaps, but on 26 December 2026 it scored "99 needed to win"
 * 0.90 to 0.94 for a chase of 99 with 66 already made, and "six down" called as a boundary six 0.93 in Telugu.
 */
import { asciiDigits, fold, words } from "./text";
import { NUMBER_WORDS, SPOKEN_VARIANTS } from "./number-words";
import type { LangCode } from "./types";

const UNITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

/** Numbers spelled out in English: "twenty three" is 23, "one forty two" is 142, "two hundred and six" is 206. */
export function englishNumbers(text: string): number[] {
  const found: number[] = [];
  let value = 0;
  let last: "none" | "unit" | "teen" | "tens" | "hundred" = "none";
  const flush = () => {
    if (last !== "none") found.push(value);
    value = 0;
    last = "none";
  };
  const tokens = text.toLowerCase().replace(/-/g, " ").match(/[a-z]+|[^a-z\s]/g) ?? [];
  tokens.forEach((token, i) => {
    const unit = UNITS.indexOf(token);
    const ten = TENS.indexOf(token, 2);
    if (unit >= 0) {
      if (!((last === "tens" && unit > 0 && unit < 10) || last === "hundred")) flush();
      value += unit;
      last = unit < 10 ? "unit" : "teen";
    } else if (ten >= 0) {
      if (last === "unit" && value >= 1 && value <= 9) value *= 100;
      else if (last !== "hundred") flush();
      value += ten * 10;
      last = "tens";
    } else if (token === "hundred" && (last === "unit" || last === "teen")) {
      value *= 100;
      last = "hundred";
    } else if (!(token === "and" && last === "hundred" && [...UNITS, ...TENS.slice(2)].includes(tokens[i + 1] ?? ""))) {
      flush();
      const ordinal = ORDINALS.indexOf(token, 1);
      if (ordinal > 0) found.push(ordinal);
    }
  });
  flush();
  return found;
}

const NUMBER_WORD = [...UNITS, ...TENS.slice(2), "hundred"].join("|");
const NUMBER_RUN = new RegExp(`\\b(?:${NUMBER_WORD})(?:[\\s-]+(?:and\\s+)?(?:${NUMBER_WORD}))*\\b`, "gi");
const SCORE = new RegExp(`(\\d+) for (${UNITS.slice(0, 11).join("|")})\\b`, "gi");

const digits = (text: string, from: number) =>
  text.replace(NUMBER_RUN, (run) => {
    const found = englishNumbers(run);
    return found.length === 1 && found[0] >= from ? String(found[0]) : run;
  });

/**
 * Writes scores as digits before plain translation: "sixty six for five" becomes "66 for 5".
 * Given words, sarvam-translate turned "ninety nine" into 89 in Assamese and lost the wickets in Nepali. Given digits, it kept both.
 * Small numbers on their own stay as words, because "one knee" and "for six" are not scores.
 */
export function scoresAsDigits(text: string): string {
  return digits(text, 11).replace(SCORE, (_, runs: string, wickets: string) => `${runs} for ${UNITS.indexOf(wickets.toLowerCase())}`);
}

export type Role = "runs" | "wickets lost" | "wickets in hand" | "wickets" | "overs" | "balls" | "needed" | "target" | "margin";
type Unit = "runs" | "wickets" | "overs" | "balls";
export interface Count {
  n: number;
  role: Role;
}

const UNIT_OF: Record<Role, Unit> = {
  runs: "runs", needed: "runs", target: "runs", margin: "runs", overs: "overs", balls: "balls",
  wickets: "wickets", "wickets lost": "wickets", "wickets in hand": "wickets",
};

/** For the writer. The target is the one that goes wrong most. */
const MEANING: Record<Role, string> = {
  runs: "runs", wickets: "wickets", "wickets lost": "wickets lost", "wickets in hand": "wickets in hand", overs: "overs", balls: "balls",
  needed: "runs still needed", margin: "runs between the two teams",
  target: "the target, meaning the total to reach. It is not how many runs are still needed",
};

const N = "(\\d+(?:\\.\\d)?)";
/** Tried in order, and each number takes the first role that fits. */
const PATTERNS: [RegExp, Role[]][] = [
  [new RegExp(`\\b${N} down for ${N}`, "gi"), ["wickets lost", "runs"]],
  // "Hits one for six" is a shot, so a score needs at least ten runs.
  [/\b(\d{2,3}) (?:for|after losing) (\d|10)\b(?! (?:balls?|overs?|deliveries|runs?))/gi, ["runs", "wickets lost"]],
  [/\b(\d{1,3})\/(\d|10)\b/g, ["runs", "wickets lost"]],
  [new RegExp(`\\b${N} (?:wickets? )?down\\b(?! (?:to|on|the)\\b)`, "gi"), ["wickets lost"]],
  [new RegExp(`\\b${N} wickets? (?:in hand|left|remaining|standing)`, "gi"), ["wickets in hand"]],
  [new RegExp(`\\b${N} wickets?\\b`, "gi"), ["wickets"]],
  // Not "over": that would read "six over long-on" as six overs.
  [new RegExp(`\\b${N} (?:more )?overs\\b`, "gi"), ["overs"]],
  [new RegExp(`\\b${N} (?:more |legal )?(?:balls?|deliveries)\\b`, "gi"), ["balls"]],
  [new RegExp(`\\b(?:chas(?:e|ing)|target)(?: (?:is|of|was|down|a|the|target|total))* ${N}`, "gi"), ["target"]],
  [new RegExp(`\\b(?:needs?|needing|requires?|requiring|wants?)(?: (?:a|another|just|only|still|further))* ${N}(?: (?:more |runs? )*(?:from|off|in) ${N})?`, "gi"), ["needed", "balls"]],
  [new RegExp(`\\b${N} (?:more |runs? )*(?:is |are )?(?:needed|required|to win|to get)(?: (?:from|off|in) ${N})?`, "gi"), ["needed", "balls"]],
  [new RegExp(`\\b(?:leads?|leading|ahead|trails?|trailing|behind|wins?|won|beat|beats)\\b[^.!?\\d]{0,30}\\bby ${N}`, "gi"), ["margin"]],
  [new RegExp(`\\b${N} (?:more )?runs?\\b`, "gi"), ["runs"]],
];

/** What each number in an English line counts. Numbers with no clear role are left out. */
export function englishCounts(text: string): Count[] {
  const line = digits(text, 0);
  const taken = new Set<number>();
  const found: Count[] = [];
  for (const [pattern, roles] of PATTERNS) {
    for (const match of line.matchAll(pattern)) {
      let from = 0;
      roles.forEach((role, i) => {
        const value = match[i + 1];
        if (value === undefined) return;
        const at = match.index + match[0].indexOf(value, from);
        from = at - match.index + value.length;
        if (taken.has(at)) return;
        taken.add(at);
        found.push({ n: Number(value), role });
      });
    }
  }
  return found;
}

/** One line for the writer's prompt, or nothing. */
export function describeCounts(text: string): string {
  return englishCounts(text).map(({ n, role }) => `${n} = ${MEANING[role]}`).join("; ");
}

/** True when the line gives a score, such as 66 for 5. */
export const hasScore = (text: string) => {
  const roles = englishCounts(text).map((c) => c.role);
  return roles.includes("runs") && roles.includes("wickets lost");
};

/** The word right after a number, in any language here. Compared as folded prefixes, so case endings do not matter. */
const UNIT_WORDS: Record<Unit, string[]> = {
  runs: ["रन", "धाव", "রান", "ਰਨ", "ਦੌੜ", "ରନ", "ரன்", "ஓட்ட", "పరుగు", "రన్", "ರನ್", "ಓಟ", "റൺ", "റണ്"],
  wickets: ["विकेट", "विकट", "गडी", "উইকেট", "ਵਿਕਟ", "ୱିକେଟ", "ଉଇକେଟ", "விக்கெட்", "వికెట్", "ವಿಕೆಟ್", "വിക്കറ്റ്"],
  overs: ["ओवर", "ओव्हर", "ओभर", "षटक", "ઓવર", "ওভার", "ਓਵਰ", "ଓଭର", "ஓவர்", "ఓవర్", "ಓವರ್", "ഓവർ", "ഓവറ"],
  balls: ["गेंद", "गेन्द", "बॉल", "चेंडू", "બોલ", "દડ", "বল", "ਗੇਂਦ", "ਬਾਲ", "ਬੌਲ", "ବଲ", "பந்த", "பால்", "బంతి", "బంతు", "బాల్", "ಎಸೆತ", "ಬಾಲ್", "ಚೆಂಡ", "പന്ത", "ബോൾ", "ബോള"],
};
const NEEDED = ["चाहिए", "चाहिये", "ज़रूरत", "दरकार", "आवश्यकता", "गरज", "જોઈએ", "જરૂર", "দরকার", "লাগবে", "চাই", "প্রয়োজন", "ਚਾਹੀਦ", "ਲੋੜ", "ਜ਼ਰੂਰਤ", "ଦରକାର", "ଆବଶ୍ୟକ", "வேணும்", "வேண்டும்", "தேவை", "కావాల", "అవసర", "ಬೇಕ", "ಅಗತ್ಯ", "വേണ", "ആവശ്യ"];
const TARGET = [
  "लक्ष्य", "टारगेट", "टार्गेट", "पीछा", "चेज़", "पाठलाग", "લક્ષ્ય", "ટાર્ગેટ", "પીછો", "લક્ષ્યાંક", "লক্ষ্য", "টার্গেট", "তাড়া", "ਟੀਚ", "ਟਾਰਗੇਟ", "ਪਿੱਛਾ", "ଲକ୍ଷ୍ୟ", "ଟାର୍ଗେଟ", "ପିଛା",
  "இலக்கு", "டார்கெட்", "சேஸ்", "துரத்த", "లక్ష్య", "టార్గెట్", "ఛేజ్", "ఛేద", "ಗುರಿ", "ಟಾರ್ಗೆಟ್", "ಚೇಸ್", "ಬೆನ್ನ", "ലക്ഷ്യ", "ടാർഗെറ്റ", "ചേസ്", "പിന്തുട",
];
const folded = (list: string[]) => list.map(fold);
const UNIT_FORMS = Object.entries(UNIT_WORDS).map(([unit, list]) => [unit as Unit, folded(list)] as const);
// In Marathi "5 बाद 66" is five wickets down, and "हव्या" is needed. In Hindi those words mean "after" and "air".
const MARATHI_WICKETS = fold("बाद");
const NEEDED_FORMS = folded(NEEDED);
const MARATHI_NEEDED = folded(["हवे", "हव्या", "हवा", "हवी"]);
const TARGET_FORMS = folded(TARGET);
/** "बोल्ड" starts like "बॉल". */
const BOWLED = fold("बोल्ड");

const starts = (word: string, forms: string[]) => forms.some((form) => word.startsWith(form));

const NUMBER_FORMS = Object.fromEntries(
  Object.entries(NUMBER_WORDS).map(([lang, list]) => [lang, list.map((w) => fold(w.replace(/\s/g, "")))]),
) as Partial<Record<LangCode, string[]>>;
const VARIANT_FORMS = Object.fromEntries(
  Object.entries(SPOKEN_VARIANTS).map(([lang, list]) => [lang, Object.fromEntries(Object.entries(list).map(([w, n]) => [fold(w), n]))]),
) as Partial<Record<LangCode, Record<string, number>>>;

/** Every number in a line of an Indian language with its position in the word list, whether in digits or in words. */
export function numbersSaid(text: string, lang: LangCode): { n: number; next: number }[] {
  const table = NUMBER_FORMS[lang] ?? [];
  const variants = VARIANT_FORMS[lang] ?? {};
  const tokens = tokensOf(text);
  const found: { n: number; next: number }[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const digit = tokens[i].match(/^\d+(?:,\d{2,3})*(?:\.\d+)?/);
    if (digit) {
      found.push({ n: Number(digit[0].replace(/,/g, "")), next: tokens[i].length > digit[0].length ? i : i + 1 });
      continue;
    }
    // Folding makes "who" in Malayalam and Tamil (ആര്, ஆரு) look like six (ആറ്, ஆறு), and "session" (सत्र) like 70 or 17.
    if (/^(?:ആര|ஆர|सत्र(?!ह)|સત્ર|সত্র)/u.test(tokens[i])) continue;
    const word = fold(tokens[i]);
    // Tamil and Telugu write 23 as two words.
    const pair = i + 1 < tokens.length ? table.indexOf(word + fold(tokens[i + 1])) : -1;
    if (pair > 20) {
      found.push({ n: pair, next: i + 2 });
      i++;
      continue;
    }
    const one = variants[word] ?? table.indexOf(word);
    if (one >= 0) found.push({ n: one, next: i + 1 });
  }
  return found;
}

const tokensOf = (text: string) => asciiDigits(text).match(/\d+(?:,\d{2,3})*(?:\.\d+)?[\p{L}\p{M}\u200c\u200d]*|[\p{L}\p{M}\u200c\u200d']+/gu) ?? [];

/** What each number is called in a line of an Indian language: the unit that follows it. */
function indianUnits(text: string, lang: LangCode): { n: number; unit: Unit }[] {
  const tokens = tokensOf(text).map((t) => fold(t.replace(/^[\d,.]+/, "")));
  return numbersSaid(text, lang).flatMap(({ n, next }) => {
    const word = tokens[next] ?? "";
    if (!word || word.startsWith(BOWLED)) return [];
    if (lang === "mr-IN" && word === MARATHI_WICKETS) return [{ n, unit: "wickets" as const }];
    const unit = UNIT_FORMS.find(([, forms]) => starts(word, forms))?.[0];
    return unit ? [{ n, unit }] : [];
  });
}

/** Whether every number still counts the same thing. Only clear contradictions fail. */
export function roleProblem(source: string, sourceLang: LangCode, line: string, lang: LangCode): string | null {
  const counts = sourceLang === "en-IN" ? englishCounts(source) : [];
  const was = sourceLang === "en-IN" ? counts.map(({ n, role }) => ({ n, unit: UNIT_OF[role] })) : indianUnits(source, sourceLang);
  if (was.length === 0) return null;
  const now = lang === "en-IN" ? englishCounts(line).map(({ n, role }) => ({ n, unit: UNIT_OF[role] })) : indianUnits(line, lang);
  for (const { n, unit } of now) {
    const allowed = was.filter((w) => w.n === n).map((w) => w.unit);
    if (allowed.length && !allowed.includes(unit)) return `It uses ${n} for ${unit}, but in the original ${n} counts ${allowed[0]}.`;
  }
  if (sourceLang !== "en-IN" || lang === "en-IN") return null;

  const said = words(line).map(fold);
  const needs = said.some((w) => starts(w, NEEDED_FORMS) || (lang === "mr-IN" && starts(w, MARATHI_NEEDED)));
  const aims = said.some((w) => starts(w, TARGET_FORMS));
  const target = counts.find((c) => c.role === "target");
  const needed = counts.find((c) => c.role === "needed");
  if (target && !needed && needs && !aims) return `It says ${target.n} are still needed, but ${target.n} is the target, the total to reach.`;
  if (needed && !target && aims && !needs) return `It says ${needed.n} is the target, but ${needed.n} is how many runs are still needed.`;

  const runs = counts.find((c) => c.role === "runs");
  const lost = counts.find((c) => c.role === "wickets lost");
  if ((lang === "hi-IN" || lang === "gu-IN") && runs && lost && new RegExp(`(?:^|\\D)${lost.n} (?:पर|પર) ${runs.n}(?!\\d)`).test(asciiDigits(line)))
    return `A score is said as ${runs.n} ${lang === "hi-IN" ? "पर" : "પર"} ${lost.n}, runs first, or with the word for wickets.`;
  return null;
}
