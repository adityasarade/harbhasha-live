/** The part of the fact check that needs no model: numbers, names and script. Each check returns a reason in plain words, or null. */
import type { Domain, LangCode } from "./types";
import { NUMBER_WORDS } from "./number-words";
import { outcomeProblem } from "./outcome";
import { asciiDigits, fold, scriptProblem, sounds, words } from "./text";

const UNITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

/** Numbers spelled out in English: "twenty three" is 23, "one forty two" is 142, "two hundred and six" is 206. */
function englishNumbers(text: string): number[] {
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

/**
 * Writes scores as digits before plain translation: "sixty six for five" becomes "66 for 5".
 * Given words, sarvam-translate turned "ninety nine" into 89 in Assamese and lost the wickets in Nepali. Given digits, it kept both.
 * Small numbers on their own stay as words, because "one knee" and "for six" are not scores.
 */
export function scoresAsDigits(text: string): string {
  return text
    .replace(NUMBER_RUN, (run) => {
      const found = englishNumbers(run);
      return found.length === 1 && found[0] > 10 ? String(found[0]) : run;
    })
    .replace(SCORE, (_, runs: string, wickets: string) => `${runs} for ${UNITS.indexOf(wickets.toLowerCase())}`);
}

const digitNumbers = (text: string) =>
  (asciiDigits(text).match(/\d+(?:,\d{2,3})*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, "")));

const FOLDED = Object.fromEntries(
  Object.entries(NUMBER_WORDS).map(([lang, list]) => [lang, list.map((w) => fold(w.replace(/\s/g, "")))]),
) as Partial<Record<LangCode, string[]>>;

/** Whole words that are numbers in this language. Joins neighbours first, since Tamil and Telugu write 23 as two words. */
function spokenNumbers(text: string, lang: LangCode): number[] {
  if (lang === "en-IN") return englishNumbers(text);
  const table = FOLDED[lang];
  if (!table) return [];
  const tokens = words(text).map(fold);
  const found: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const pair = i + 1 < tokens.length ? table.indexOf(tokens[i] + tokens[i + 1]) : -1;
    if (pair > 20) {
      found.push(pair);
      i++;
      continue;
    }
    const one = table.indexOf(tokens[i]);
    if (one >= 0) found.push(one);
  }
  return found;
}

/** Things a commentator may turn into a number, or a number into: a hat-trick is 3 wickets, a fifty is 50. */
const IMPLIED: [RegExp, number[]][] = [
  [/fifty|half[- ]century/i, [50]],
  [/hundred|century|ton\b/i, [100]],
  [/hat[- ]?trick/i, [3]],
  [/double|twice|brace|couple|pair|both/i, [2]],
  [/dozen/i, [12]],
  [/nineties/i, [90]],
  [/duck|no run|nothing|dot ball/i, [0]],
];

/**
 * Numbers above 10 must survive exactly. Small ones are looser, because "six" may rightly become "छक्का" and
 * "second slip" is a place: those fail only when a different number stands in for the missing one.
 * 50 and 100 are left to Prism, since they are usually said as "half-century" and "century".
 */
export function numberProblem(source: string, sourceLang: LangCode, line: string, lang: LangCode): string | null {
  const wanted = new Set([...digitNumbers(source), ...spokenNumbers(source, sourceLang)]);
  const digits = digitNumbers(line);
  const spoken = spokenNumbers(line, lang);
  const said = new Set([...digits, ...spoken]);
  const flat = fold(line.replace(/\s/g, ""));
  const has = (n: number) =>
    said.has(n) ||
    (Number.isInteger(n) && n >= 3 && n < 100 && !!FOLDED[lang]?.[n] && flat.includes(FOLDED[lang][n])) ||
    // 15.3 overs may be read as 15 overs and 3 balls.
    (!Number.isInteger(n) && String(n).split(".").every((part) => said.has(Number(part))));

  const missing = [...wanted].filter((n) => !has(n));
  const bigMissing = missing.find((n) => (n > 10 || !Number.isInteger(n)) && n !== 50 && n !== 100);
  if (bigMissing !== undefined) return `The number ${bigMissing} is missing or changed.`;

  const allowed = new Set([...wanted, 1]);
  for (const n of wanted) if (!Number.isInteger(n)) for (const part of String(n).split(".")) allowed.add(Number(part));
  if (sourceLang === "en-IN") for (const [pattern, values] of IMPLIED) if (pattern.test(source)) values.forEach((v) => allowed.add(v));

  const extraDigit = digits.find((n) => !allowed.has(n));
  if (extraDigit !== undefined) return `The number ${extraDigit} is not in the original.`;
  const extraWord = spoken.find((n) => !allowed.has(n) && (n > 10 || (n > 2 && missing.some((m) => m <= 10))));
  if (extraWord !== undefined) return `The number ${extraWord} is not in the original.`;
  return null;
}

const ALIASES: Record<string, string[]> = { india: ["भारत", "हिंदुस्तान", "इंडिया", "India", "இந்தியா"] };

/** Names from the squad list that this line actually mentions. */
export function namesIn(source: string, names: readonly string[]): string[] {
  const tokens = words(source);
  const lower = new Set(tokens.map((t) => t.toLowerCase().replace(/'s$/, "")));
  const heard = new Set(tokens.filter((t) => !/\p{Script=Latin}/u.test(t)).map(sounds));
  return names.filter((name) => nameWords(name).some((w) => lower.has(w.toLowerCase()) || (sounds(w).length > 2 && heard.has(sounds(w)))));
}

/** Initials and very short words match too much to be useful. */
const nameWords = (name: string) => words(name).filter((w) => w.length > 2 && !/^[A-Z]{2,4}$/.test(w) && sounds(w).length > 1);

/** A name counts as kept if any part of it is spoken: "Virat Kohli" may be called just "कोहली". */
export function nameProblem(source: string, line: string, lang: LangCode, names: readonly string[]): string | null {
  const heard = words(line).map(sounds).filter(Boolean);
  if (heard.length === 0) return null; // A script this check cannot read.
  for (const name of namesIn(source, names)) {
    const parts = nameWords(name).flatMap((w) => [w, ...(ALIASES[w.toLowerCase()] ?? [])]);
    const kept = parts.some((part) => {
      const want = sounds(part);
      return heard.some((h) => h.startsWith(want) || (want.length > 3 && nearly(h, want)));
    });
    if (!kept) return `The name ${name} is missing.`;
  }
  return null;
}

/** `heard` starts with `want`, give or take one sound. */
function nearly(heard: string, want: string): boolean {
  let i = 0;
  while (i < want.length && heard[i] === want[i]) i++;
  const changed = heard.slice(i + 1).startsWith(want.slice(i + 1));
  const dropped = heard.slice(i).startsWith(want.slice(i + 1));
  const added = heard.slice(i + 1).startsWith(want.slice(i));
  return changed || dropped || added;
}

/** Little English words that no Indian language borrows. Two of them mean an English sentence in Indian letters. */
const TAMIL_GLUE = new Set(["அண்ட்", "தட்", "இஸ்", "வித்", "ஹேஸ்", "திஸ்", "டேக்கன்", "ஃபார்", "ஃப்ரம்", "அட்"].map(fold));
const ENGLISH_GLUE = new Set(
  [
    "एंड", "अँड", "दैट", "धैट", "इज़", "इट्स", "दैट्स", "विद", "विथ", "हैज़", "हैव", "वॉज़", "दिस", "धिस", "द", "ध", "हिज़",
    "फॉर", "फ्रॉम", "टेकन", "गॉन", "थ्रू", "एट", "नीड", "व्हाट", "वॉट",
  ].map(fold),
);

export function englishProblem(line: string, lang: LangCode): string | null {
  if (lang === "en-IN") return null;
  if (words(line).map(fold).includes(fold("हिम"))) return 'It spelled the English word "him" in Indian letters.';
  // Tamil spelling is too coarse to share a list: its "is" is the Hindi word for "this".
  const glue = lang === "ta-IN" ? TAMIL_GLUE : ENGLISH_GLUE;
  const hits = new Set(words(line).map(fold).filter((w) => glue.has(w)));
  return hits.size >= 2 ? "It was an English sentence spelled in Indian letters." : null;
}

/** Everything code can check on its own. */
export function factProblem(source: string, sourceLang: LangCode, line: string, lang: LangCode, names: readonly string[] = [], domain: Domain = "general"): string | null {
  if (!line.trim()) return "It was empty.";
  if (line.length > source.length * 3 + 60) return "It was far longer than the original.";
  return (
    numberProblem(source, sourceLang, line, lang) ??
    (domain === "cricket" ? outcomeProblem(source, sourceLang, line, lang) : null) ??
    nameProblem(source, line, lang, names) ??
    scriptProblem(line, lang) ??
    englishProblem(line, lang)
  );
}
