/**
 * How big a moment a line is, and how to say it. Commentary is natural speech, so that is the default. A line is excited only
 * when a big play is happening in it, or when the commentator raised their own voice.
 */
import { claims } from "./outcome";
import type { Reading } from "./read";
import type { Domain, Kind, LangCode, Moment, VoiceOptions } from "./types";

const STEPS: Moment[] = ["calm", "lift", "peak"];

const TRIUMPH = /(?<!\b(?:can|could|to|still|will|would|might|may|must|needs?|should) (?:still )?)\b(?:wins?(?! th(?:is|at|e toss)\b)|won(?! the toss)|champions?|hat[- ]?trick|century|hundred up|history|unbelievable|incredible|goal|super (?:tackle|raid)|all out)\b/i;
/** "Sixty six for five" is a score, not a six. */
const SCORES = /\b\w+ty[- ](?:one|two|three|four|five|six|seven|eight|nine)\b|\b(?:four|six|[46]) (?:for|down)\b|\bfor (?:four|six)\b(?=[^!]*\bovers?\b)/gi;
const TENSE = /\b(?:pressure|nerves?|last (?:over|ball|raid)|final (?:over|ball|raid)|review|appeal|here (?:comes|we go)|(?:need|needs|needed|require[sd]?)\b.*\b(?:from|off|balls?|overs?)|do[- ]or[- ]die)\b/i;
const SOMBRE = /\b(?:injur(?:y|ed)|hurt|in pain|stretcher|physio|concussion|passed away|condolences|tribute)\b/i;
/** The wicket has already been called, so this is the talk after it. */
const AFTERWARDS = /\b(?:walk|believe|pavilion|replay|wicket is down|down now)\b/i;

/** At least this much louder or quieter than the speaker's usual level counts. Ordinary lines vary by 2 to 3 dB. */
const RAISED_DB = 4;
const LOWERED_DB = -6;
/** Many microphones even out loudness by themselves, so a voice this many semitones above its usual counts as raised too. */
const RAISED_PITCH = 4;

/** Prism must be at least this sure to call a huge moment the rules did not see, and this doubtful to overrule one they did. */
const SURELY_BIG = 0.8;
const SURELY_NOT = 0.2;

export function momentOf(text: string, lang: LangCode, domain: Domain, voiceDb?: number, read: Reading = {}, lift = 0): Moment {
  if (domain === "news" || SOMBRE.test(text)) return SOMBRE.test(text) ? "sombre" : "calm";
  const said = domain === "cricket" ? claims(text.replace(SCORES, "#"), lang) : null;
  const loud = text.includes("!");
  const after = AFTERWARDS.test(text) || read.kind === "score";
  const wicket = !!said && (said.how.size > 0 || (said.out && loud)) && !said.survives && !said.dropped && !after;
  let step = 0;
  if (wicket || said?.six || TRIUMPH.test(text) || ((read.big ?? 0) >= SURELY_BIG && !after && !said?.dropped && !said?.survives)) step = 2;
  else if (said?.four || said?.dropped || loud) step = 1;
  // "That six changed the match" is a view, not a six.
  if (!loud && (read.big ?? 1) <= SURELY_NOT && read.kind !== "call") step = 0;
  if ((voiceDb !== undefined && voiceDb >= RAISED_DB) || lift >= RAISED_PITCH) step = Math.min(2, step + 1);
  if (voiceDb !== undefined && voiceDb <= LOWERED_DB && step === 1) step = 0;
  const talk = read.kind === "analysis" || read.kind === "chat";
  return step === 0 && !talk && (TENSE.test(text) || read.kind === "buildup") ? "tense" : STEPS[step];
}

/**
 * What Bulbul is told for each moment. The voice and the words carry the feeling: measured on 27 December 2026, the first
 * commentator's voice rises about 7 semitones by itself on a six. Pushing pitch and loudness as well made one person sound
 * like several, so pitch is never touched and the rest barely is.
 *
 * Temperature matters most. At Bulbul's own setting (0.6) the same line came back up to 11 semitones apart in two takes.
 * At 0.05 this voice said four quiet lines in two languages between 129 and 133 Hz.
 */
export const DELIVERY: Record<Moment, Required<Pick<VoiceOptions, "pace" | "pitch" | "loudness" | "temperature">>> = {
  peak: { pace: 1.03, pitch: 0, loudness: 1.15, temperature: 0.05 },
  lift: { pace: 1.02, pitch: 0, loudness: 1.05, temperature: 0.05 },
  tense: { pace: 1, pitch: 0, loudness: 1, temperature: 0.05 },
  calm: { pace: 1, pitch: 0, loudness: 1, temperature: 0.05 },
  sombre: { pace: 0.95, pitch: 0, loudness: 0.9, temperature: 0.05 },
};

const NATURAL = "Say it in a natural, even speaking voice, as one full sentence a person would really say. No \"!\" and no drama.";

/** For the writer. The same facts, at the right temperature. */
const TONE: Record<Moment, string> = {
  peak: "A big play, called live with real excitement. Open with a short cry, then say what happened in one flowing spoken phrase, with the event word last or first, wherever a commentator in that language shouts it. One or two \"!\" in all. It must sound like a person calling a match, never a list of clipped words.",
  lift: "A good moment. Warm and quick, in a full spoken phrase, with at most one \"!\".",
  tense: "Quiet anticipation. Low, short and natural. No \"!\".",
  calm: NATURAL,
  sombre: "This is serious. Speak gently and plainly. No \"!\" and no excitement.",
};

const DOING: Record<Kind, string> = {
  call: "Calling the play as it happens.",
  score: "Reading out the score. Clear and even, in the order a commentator gives it.",
  analysis: "An expert talking it over with their partner. Relaxed, conversational, complete sentences.",
  buildup: "Setting the scene before the next play.",
  chat: "Chatting between plays. Friendly and informal.",
};

export const toneFor = (moment: Moment, kind?: Kind) => `${kind ? `${DOING[kind]} ` : ""}${TONE[moment]}`;
