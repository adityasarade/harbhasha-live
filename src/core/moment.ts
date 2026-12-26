/**
 * How big a moment a line is, and how to say it. A wicket must not sound like a score update.
 * The words decide first. How loud the commentator was, against their own usual level, can move it one step.
 */
import { claims } from "./outcome";
import type { Domain, LangCode, Moment, VoiceOptions } from "./types";

const STEPS: Moment[] = ["calm", "lift", "peak"];

const TRIUMPH = /(?<!\b(?:can|could|to|still|will|would|might|may|must|needs?|should) (?:still )?)\b(?:wins?(?! th(?:is|at|e toss)\b)|won(?! the toss)|champions?|hat[- ]?trick|century|hundred up|history|unbelievable|incredible|goal|super (?:tackle|raid)|all out)\b/i;
/** "Sixty six for five" is a score, not a six. */
const SCORES = /\b\w+ty[- ](?:one|two|three|four|five|six|seven|eight|nine)\b|\b(?:four|six|[46]) (?:for|down)\b|\bfor (?:four|six)\b(?=[^!]*\bovers?\b)/gi;
const EXCITED = /\b(?:what an?|lovely|brilliant|superb|beautiful|glorious|stunning|massive|huge|cracking|magnificent)\b/i;
const TENSE = /\b(?:pressure|nerves?|last (?:over|ball|raid)|final (?:over|ball|raid)|review|appeal|here (?:comes|we go)|(?:need|needs|needed|require[sd]?)\b.*\b(?:from|off|balls?|overs?)|do[- ]or[- ]die)\b/i;
const SOMBRE = /\b(?:injur(?:y|ed)|hurt|in pain|stretcher|physio|concussion|passed away|condolences|tribute)\b/i;
/** The wicket has already been called, so this is the talk after it. */
const AFTERWARDS = /\b(?:walk|believe|pavilion|replay|wicket is down|down now)\b/i;

/** At least this much louder or quieter than the speaker's usual level counts. Ordinary lines vary by 2 to 3 dB. */
const RAISED_DB = 4;
const LOWERED_DB = -6;

export function momentOf(text: string, lang: LangCode, domain: Domain, voiceDb?: number): Moment {
  if (domain === "news" || SOMBRE.test(text)) return SOMBRE.test(text) ? "sombre" : "calm";
  const said = domain === "cricket" ? claims(text.replace(SCORES, "#"), lang) : null;
  const loud = text.includes("!");
  const wicket = !!said && (said.how.size > 0 || (said.out && loud)) && !said.survives && !said.dropped && !AFTERWARDS.test(text);
  let step = 0;
  if (wicket || said?.six || TRIUMPH.test(text)) step = 2;
  else if (said?.four || said?.dropped || (said?.survives && loud) || EXCITED.test(text) || loud) step = 1;
  if (voiceDb !== undefined && voiceDb >= RAISED_DB) step = Math.min(2, step + 1);
  if (voiceDb !== undefined && voiceDb <= LOWERED_DB && step === 1) step = 0;
  return step === 0 && TENSE.test(text) ? "tense" : STEPS[step];
}

/**
 * What Bulbul is told for each moment. Measured on 26 December 2026: pace and loudness do what they say, pitch lifts most
 * voices a little, and temperature changes nothing that shows in pitch or length, so it is left alone.
 */
export const DELIVERY: Record<Moment, Required<Pick<VoiceOptions, "pace" | "pitch" | "loudness">>> = {
  peak: { pace: 1.1, pitch: 0.15, loudness: 1.4 },
  lift: { pace: 1.05, pitch: 0.08, loudness: 1.15 },
  tense: { pace: 1, pitch: 0.03, loudness: 0.95 },
  calm: { pace: 1, pitch: 0, loudness: 0.9 },
  sombre: { pace: 0.93, pitch: -0.05, loudness: 0.8 },
};

/** For the writer. The same facts, at the right temperature. */
export const TONE: Record<Moment, string> = {
  peak: "This is the biggest kind of moment. Explode: start with the event itself, in bursts of one to four words, each ending in \"!\". Drop helper verbs.",
  lift: "This is exciting. Be quick and warm, with one \"!\".",
  tense: "This is tense. Short, tight phrases that build suspense. No \"!\".",
  calm: "This is quiet play. Relaxed and conversational, as if chatting to the viewer. No \"!\".",
  sombre: "This is serious. Speak gently and plainly. No \"!\" and no excitement.",
};
