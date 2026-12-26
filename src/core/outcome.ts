/**
 * The worst thing this product can air is a wicket that did not happen. This check reads what each line claims about
 * the ball (how the batter got out, or that he did not, or a four or a six) and compares the two.
 * Words for Indian languages come from the phrasebooks. Anything unclear passes here and is left to Prism.
 */
import { getPhrasebook } from "./phrasebook";
import { englishCounts, hasScore } from "./roles";
import { fold, words } from "./text";
import type { LangCode } from "./types";

type Dismissal = "bowled" | "caught" | "lbw" | "stumped" | "run out" | "hit wicket";

interface Claims {
  how: Set<Dismissal>;
  /** Says "out" without saying how. */
  out: boolean;
  /** Says plainly that the batter is not out. */
  survives: boolean;
  dropped: boolean;
  four: boolean;
  six: boolean;
}

const ENGLISH: Record<Dismissal, RegExp> = {
  bowled: /\b(?:clean |been |is |was |gets |got |he's |and |out )bowled\b|\bbowled(?: (?:him|her|them|out|round|through)\b|\s*[!.,]|$)|\bclean(?:s|ed)\b.{0,8}\bup\b|\bcastle[ds]\b|\bknock(?:s|ed) (?:him|her) over\b|\bthrough the gate\b|\b(?:chop|drag|play)(?:s|ped|ged|ed)?(?: \w+){0,2} on(?:to)?\b|\btimber\b|\b(?:stumps?|bails?)\b.{0,20}\b(?:cartwheel|out of the ground|shatter|flying|fly|knocked|rattled)/i,
  caught: /\bcaught\b|\bcatch(?:es)?\b|\btak(?:en|es|e)\b|\bhole[ds]? out\b|\bedge[ds]?\b|\bin the air\b|\bdrop(?:s|ped)\b|\bput (?:it |him )?down\b|\bgrabs?\b|\bnicks?\b|\bnicked\b|\bsitter\b|\bheld\b|\bpicks? out\b/i,
  lbw: /\blbw\b|\bleg before\b|\bplumb\b|(?<!\bbat and (?:the |his )?)\bpads?\b|\bin front\b/i,
  stumped: /\bstumped\b|\bstumping\b/i,
  "run out": /\brun[- ]?out\b|\bdirect hit\b|\bshort of (?:the|his|her) (?:crease|ground)\b/i,
  "hit wicket": /\bhit[- ]wicket\b/i,
};
/** Out, with no word on how. A translation may then name the way without inventing the wicket. */
const OUT_SOMEHOW = /\bgone\b(?! (?:down|fishing|all|for|over|to|past))|\bfinger\b|\bwalk(?:s|ing)\b|\bhas to go\b|\bout!|\b(?:that's|he's|she's|is|given) out\b|\bwickets?\b(?!-| in hand| left| remaining)|\bdismiss|\breview|\b\d+ (?:down|for \d+)\b|\ball out\b/i;
const SURVIVES = /\bnot out\b|\bsafe\b|\bsurviv|\bno[- ]ball\b|\bfree hit\b|\bwon't count\b|\bget(?:s|ting)? away\b|\bgot away\b|\boverturn/i;
const DROPPED = /\bdropped\b(?! short)|\bput (?:it |him |that )?down\b|\bspill(?:s|ed)\b|\bgrassed\b|\bfail(?:s|ed) to (?:hold|catch|take)\b|\bcouldn't hold\b/i;
const FOUR = /\bfours?\b|\b4s?\b|\bboundar|\bfence\b|\bropes?\b/i;
const SIX = /\bsix(?:es)?\b|\b6s?\b|\ball the way\b|\bmaximum\b|\btier\b|\bstands\b|\bstadium\b|\bboundar|\bropes?\b/i;

/** A four or six that counts something: "six down" is wickets, and "the last four overs" is no boundary. */
const COUNTED = /(?<=\b(?:\d+|(?:twen|thir|for|fif|six|seven|eigh|nine)ty(?:[- ]\w+)?|\w+teen|hundred|ten|eleven|twelve) for )(?:four|six|[46])\b|\b(?:needs?|needing|requires?|at number) (?:another |just |only )?(?:four|six|[46])\b|\b(?:four|six|[46])\b(?=\s+(?:down|more\b|needed|required|to (?:win|go|get)|(?:more |good |legal |quick )?(?:balls?|wickets?|overs|deliveries|points?|men|fielders|slips|minutes|years|times|matches|players)\b|from \d|off \d))/gi;

function readEnglish(line: string): Claims {
  const text = line.replace(COUNTED, " # ");
  return {
    how: new Set((Object.keys(ENGLISH) as Dismissal[]).filter((k) => ENGLISH[k].test(line))),
    out: OUT_SOMEHOW.test(line) || hasScore(line) || englishCounts(line).some((c) => c.role === "wickets lost"),
    survives: SURVIVES.test(line),
    dropped: DROPPED.test(line),
    four: FOUR.test(text),
    six: SIX.test(text),
  };
}

/** "Not" in each language. "आउट नहीं" is not "out". */
const NOT = new Set(["नहीं", "ना", "नाही", "નથી", "ના", "নয়", "না", "নন", "ਨਹੀਂ", "ନୁହେଁ", "ନାହିଁ", "இல்ல", "இல்லை", "కాదు", "లేదు", "ಅಲ್ಲ", "ಇಲ್ಲ", "അല്ല", "ഇല്ല"].map(fold));

const phrase = (text: string) => ` ${words(text).map(fold).filter(Boolean).join(" ")}`;

interface Lexicon {
  how: Partial<Record<Dismissal, string[]>>;
  catch: string[];
  out: string[];
  survives: string[];
  dropped: string[];
  four: string[];
  six: string[];
  /** The word "wicket" standing alone, as in "विकेट गई". */
  wicket: string[];
  deliveries: [name: string, says: string[]][];
}

/** Kinds of ball the writer likes to add for colour, and the English that would justify each. */
const DELIVERIES: Record<string, RegExp> = {
  yorker: /yorker|toe|block ?hole|\bfull\b/i,
  bouncer: /bouncer|\bshort\b|\bhead\b|helmet/i,
  googly: /googl|wrong/i,
  "full toss": /full/i,
};

/** Caption languages have no phrasebook. Their words for a wicket or a six are close enough to a neighbour's to catch an invented one. */
const NEIGHBOUR: Partial<Record<LangCode, LangCode>> = { "as-IN": "bn-IN", "ne-IN": "hi-IN", "mai-IN": "hi-IN", "doi-IN": "hi-IN", "sd-IN": "hi-IN", "kok-IN": "mr-IN" };

const lexicons = new Map<LangCode, Lexicon | null>();

/** Turns phrasebook entries such as "त्रिफळाचीत! / बोल्ड!" into folded search phrases. */
function lexicon(lang: LangCode): Lexicon | null {
  const cached = lexicons.get(lang);
  if (cached !== undefined) return cached;
  const book = getPhrasebook(NEIGHBOUR[lang] ?? lang, "cricket");
  let built: Lexicon | null = null;
  if (book && lang !== "en-IN") {
    const say = (en: string) => (book.terms.find((t) => t.en === en)?.say ?? "").split(/[/,]/).map(phrase).filter((p) => p.trim());
    const lastWord = (en: string) => say(en).map((p) => ` ${p.trim().split(" ").at(-1)}`);
    // Bengali "চার" is both "four runs" and the number 4, so it proves nothing.
    const plainNumber = (p: string) => (lang === "bn-IN" || lang === "as-IN") && p === phrase("চার");
    built = {
      how: { bowled: [...say("bowled"), ...say("cleaned up")], lbw: say("lbw"), stumped: say("stumped"), "run out": say("run out") },
      catch: [...lastWord("taken at slip"), ...say("caught")],
      out: ["run out", "not out"].flatMap((en) => say(en).filter((p) => p.trim().includes(" ")).map((p) => `${p.slice(p.lastIndexOf(" "))} `)),
      survives: [...say("not out"), ...say("in the air and safe").slice(-1)],
      dropped: say("dropped"),
      four: say("four").filter((p) => !plainNumber(p)),
      six: say("six"),
      wicket: lastWord("mid-wicket").map((p) => `${p} `),
      deliveries: Object.keys(DELIVERIES).map((name) => [name, say(name)]),
    };
  }
  lexicons.set(lang, built);
  return built;
}

/** "Middle stump out" is not "stump out", which is how several languages say stumped. */
const ONE_STUMP = / (?:मि[टड]\S*|ओ[फप]\S*|आप|लेग\S*|मधल\S*|बीच|बिचल\S*)$/;

function readIndian(text: string, words: Lexicon): Claims {
  const line = phrase(text);
  const says = (list: string[] = []) => list.some((p) => line.includes(p));
  const how = new Set<Dismissal>();
  for (const kind of ["bowled", "lbw", "run out"] as const) if (says(words.how[kind])) how.add(kind);
  if (words.how.stumped?.some((p) => line.includes(p) && !ONE_STUMP.test(line.slice(0, line.indexOf(p))))) how.add("stumped");
  if (says(words.catch)) how.add("caught");
  const out = words.out.some((p) => `${line} `.includes(p)) && !line.split(" ").some((word) => NOT.has(word));
  return { how, out, survives: says(words.survives), dropped: says(words.dropped), four: says(words.four), six: says(words.six) };
}

/** What a line claims about the ball, or null for a language with no phrasebook. */
export function claims(text: string, lang: LangCode): Claims | null {
  if (lang === "en-IN") return readEnglish(text);
  const words = lexicon(lang);
  return words && readIndian(text, words);
}

/** True when an English line talks about a dismissal, a near miss or a boundary. Used to pick safe examples. */
export const mentionsWicket = (english: string) => readEnglish(english).how.size > 0 || OUT_SOMEHOW.test(english);

const BOWLED_OUT = /\b(?:clean )?bowled (?:him|her)\b|\bclean bowled\b|^bowled\b/i;

export function outcomeProblem(source: string, sourceLang: LangCode, line: string, lang: LangCode): string | null {
  const was = claims(source, sourceLang);
  const now = claims(line, lang);
  if (!was || !now) return null;
  const english = sourceLang === "en-IN";

  const lives = was.survives || was.dropped;
  const invented = [...now.how].find((kind) => !was.how.has(kind));
  // From an Indian language the words we know are fewer, so only a swap counts, not a wicket we failed to notice.
  const sourceIsClear = english ? was.how.size > 0 || lives || !was.out : was.how.size > 0 && [...was.how].every((kind) => !now.how.has(kind));
  if (invented && sourceIsClear) return `It says ${invented}, which the original does not. Keep exactly what happened to the batter.`;

  const saysOut = now.out && !now.survives && !now.dropped;
  if (lives && saysOut) return "It says the batter is out, but he is not.";
  if (english && saysOut && !was.out && was.how.size === 0) return "It says the batter is out, which the original does not.";
  if (english && now.dropped && !was.dropped && !/let[- ]?off|\bchance\b|second life/i.test(source)) return "It says a catch was dropped, which the original does not.";
  const wicket = was.how.size > 0 && !lives;
  if (wicket && now.dropped) return "The catch was not dropped.";

  // On 27 December 2026 "Bowled him right through the gate" aired in Hindi as "the bowler put the ball between bat and pad".
  if (english && BOWLED_OUT.test(source) && !lives && now.how.size === 0 && !now.out) return "It never says the batter is bowled, which is the whole point of the line.";

  if (was.six && !was.four && now.four && !now.six) return "It says four, but it was a six.";
  if (was.four && !was.six && now.six && !now.four) return "It says six, but it was a four.";
  if (english && !was.six && !was.four && (now.four || now.six)) return "It adds a boundary that the original does not mention.";
  return english ? (embellishment(source, line, lang, was) ?? positionProblem(source, line)) : null;
}

/** Colour the writer made up: a fallen wicket, or a yorker nobody bowled. English source only, where the words are known. */
function embellishment(source: string, line: string, lang: LangCode, was: Claims): string | null {
  const words = lang === "en-IN" ? null : lexicon(lang);
  if (!words) return null;
  const said = `${phrase(line)} `;
  const quiet = was.how.size === 0 && !was.out && !/wicket|stump|bail|keeper/i.test(source);
  if (quiet && words.wicket.some((p) => said.includes(p))) return "It mentions a wicket, which the original does not.";
  const added = words.deliveries.find(([name, says]) => !DELIVERIES[name].test(source) && says.some((p) => said.includes(p)));
  return added ? `It calls the ball a ${added[0]}, which the original does not.` : null;
}

/** Long-on and long-off sit on opposite sides, and the writer mixes them up. Folding makes one pattern fit every script. */
function positionProblem(source: string, line: string): string | null {
  const folded = phrase(line);
  const saysOn = / ल[ाो][ंङ]?ग?\s?[ओआअ]न/.test(folded);
  const saysOff = / ल[ाो][ंङ]?ग?\s?[ओआअ][फप]/.test(folded);
  const isOn = /\blong[- ]on\b/i.test(source);
  const isOff = /\blong[- ]off\b/i.test(source);
  if (!isOn && !isOff && (saysOn || saysOff)) return "It names a place on the field that the original does not.";
  if (isOff && !isOn && saysOn && !saysOff) return "The place is long-off, not long-on.";
  if (isOn && !isOff && saysOff && !saysOn) return "The place is long-on, not long-off.";
  return null;
}
