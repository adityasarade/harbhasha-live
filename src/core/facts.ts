/** The part of the fact check that needs no model: numbers, names and script. Each check returns a reason in plain words, or null. */
import type { Domain, LangCode } from "./types";
import { NUMBER_WORDS } from "./number-words";
import { outcomeProblem } from "./outcome";
import { englishCounts, englishNumbers, numbersSaid, roleProblem, scoresAsDigits } from "./roles";
import { asciiDigits, fold, scriptProblem, sounds, words } from "./text";

export { scoresAsDigits };

const digitNumbers = (text: string) =>
  (asciiDigits(text).match(/\d+(?:,\d{2,3})*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, "")));

const FOLDED = Object.fromEntries(
  Object.entries(NUMBER_WORDS).map(([lang, list]) => [lang, list.map((w) => fold(w.replace(/\s/g, "")))]),
) as Partial<Record<LangCode, string[]>>;

/** Numbers said as words. */
function spokenNumbers(text: string, lang: LangCode): number[] {
  return lang === "en-IN" ? englishNumbers(text) : numbersSaid(text, lang).map((said) => said.n);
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
 * "second slip" is a place: those fail only when a different number stands in for the missing one. A number that counts
 * runs, wickets, overs or balls must always survive, however small.
 * 50 and 100 are otherwise left to Prism, since they are usually said as "half-century" and "century".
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

  // Only where the target's small number words are known, or "चार" in Nepali would count as missing.
  const counted = sourceLang === "en-IN" ? englishCounts(source).filter(({ n }) => n > 10 || lang === "en-IN" || FOLDED[lang]) : [];
  // "Four runs" may rightly become "चौका", and "no runs" or "one ball" may lose the digit.
  const lost = counted.find(({ n, role }) => !has(n) && !(role === "runs" && (n === 4 || n === 6)) && !((n === 1 && role !== "wickets lost") || n === 0));
  if (lost) return `The number ${lost.n} (${lost.role}) is missing or changed. Write it in digits.`;

  const allowed = new Set(wanted);
  if (sourceLang !== "en-IN" || /\b(?:one|single|first|last|final|another|an? (?:run|ball|over|wicket))\b/i.test(source)) allowed.add(1);
  for (const n of wanted) if (!Number.isInteger(n)) for (const part of String(n).split(".")) allowed.add(Number(part));
  if (sourceLang === "en-IN") for (const [pattern, values] of IMPLIED) if (pattern.test(source)) values.forEach((v) => allowed.add(v));

  const extraDigit = digits.find((n) => !allowed.has(n));
  if (extraDigit !== undefined) return `The number ${extraDigit} is not in the original.`;
  const extraWord = spoken.find((n) => !digits.includes(n) && !allowed.has(n) && (n > 10 || (n > 2 && missing.some((m) => m <= 10))));
  if (extraWord !== undefined) return `The number ${extraWord} is not in the original.`;
  return null;
}

const ALIASES: Record<string, string[]> = { india: ["भारत", "हिंदुस्तान", "इंडिया", "India", "இந்தியா"] };

/** The words of each name that this line says. */
function heardNames(source: string, names: readonly string[]): { name: string; said: string[] }[] {
  const tokens = words(source);
  const lower = new Set(tokens.map((t) => t.toLowerCase().replace(/'s$/, "")));
  const heard = new Set(tokens.filter((t) => !/\p{Script=Latin}/u.test(t)).map(sounds));
  const found = names
    .map((name) => ({ name, said: nameWords(name).filter((w) => lower.has(w.toLowerCase()) || (sounds(w).length > 2 && heard.has(sounds(w)))) }))
    .filter(({ said }) => said.length > 0);
  // "Rohit Sharma" is not also Ishant Sharma: drop a name when another one explains the same words and more.
  return found.filter((a) => !found.some((b) => b.said.length > a.said.length && a.said.every((w) => b.said.some((v) => v.toLowerCase() === w.toLowerCase()))));
}

/** Names from the squad list that this line actually mentions. */
export const namesIn = (source: string, names: readonly string[]): string[] => heardNames(source, names).map(({ name }) => name);

/** Initials and very short words match too much to be useful. */
const nameWords = (name: string) => words(name).filter((w) => w.length > 2 && !/^[A-Z]{2,4}$/.test(w) && sounds(w).length > 1);

/**
 * A name counts as kept if any part of it is spoken: "Virat Kohli" may be called just "कोहली". When two players share a
 * surname and the original says which one, the part that tells them apart must be spoken.
 */
export function nameProblem(source: string, line: string, lang: LangCode, names: readonly string[]): string | null {
  const heard = words(line).map(sounds).filter(Boolean);
  if (heard.length === 0) return null; // A script this check cannot read.
  for (const { name, said } of heardNames(source, names)) {
    const others = new Set(names.filter((n) => n !== name).flatMap(nameWords).map((w) => w.toLowerCase()));
    const own = nameWords(name).filter((w) => !others.has(w.toLowerCase()));
    const shared = own.length < nameWords(name).length;
    const mustHear = shared && said.some((w) => own.includes(w)) ? own : nameWords(name);
    const kept = mustHear.flatMap((w) => [w, ...(ALIASES[w.toLowerCase()] ?? [])]).some((part) => {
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

/** The longest line that may air. estimateRupees relies on it. */
export const longestLine = (sourceChars: number) => sourceChars * 2 + 60;

/** Everything code can check on its own. */
export function factProblem(source: string, sourceLang: LangCode, line: string, lang: LangCode, names: readonly string[] = [], domain: Domain = "general"): string | null {
  if (!line.trim()) return "It was empty.";
  if (line.length > longestLine(source.length)) return "It was far longer than the original.";
  return (
    numberProblem(source, sourceLang, line, lang) ??
    (domain === "cricket" ? (outcomeProblem(source, sourceLang, line, lang) ?? roleProblem(source, sourceLang, line, lang)) : null) ??
    nameProblem(source, line, lang, names) ??
    scriptProblem(line, lang) ??
    englishProblem(line, lang)
  );
}
