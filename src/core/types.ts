/** Shared contract. Framework-free: used by the web app, the API and the broadcast CLI. */
import type { Manner } from "./manner";

export type LangCode =
  | "en-IN" | "hi-IN" | "bn-IN" | "gu-IN" | "kn-IN" | "ml-IN" | "mr-IN" | "od-IN" | "pa-IN" | "ta-IN" | "te-IN"
  | "as-IN" | "ur-IN" | "ne-IN" | "kok-IN" | "ks-IN" | "sd-IN" | "sa-IN" | "sat-IN" | "mni-IN" | "brx-IN" | "mai-IN" | "doi-IN";

export type Domain = "cricket" | "kabaddi" | "football" | "news" | "general";

/** How big a moment a line is. It sets how the line is written and how it is spoken. */
export type Moment = "peak" | "lift" | "tense" | "calm" | "sombre";

/** What a commentator is doing in a line. A score, a view and a live call are said in different tones. */
export type Kind = "call" | "score" | "analysis" | "buildup" | "chat";

/** Whose voice a line was said in, so each commentator keeps their own dubbing voice. */
export interface Speaker {
  sounds: "man" | "woman";
  /** 0 for the first man or the first woman heard, 1 for the second. */
  nth: number;
}

export interface VoiceOptions {
  /** A bulbul:v4-flash persona ID. Omit to use the language default. */
  speaker?: string;
  /** Saved Sarvam voice clone. Overrides `speaker`. */
  cloneVoiceId?: string;
  pace?: number;        // 0.5 to 2.0
  pitch?: number;       // -0.5 to 0.5
  loudness?: number;    // 0.1 to 2.5
  temperature?: number; // 0.01 to 1.0
}

export interface LineRequest {
  id: string;
  /** Exactly one of `audio` (WAV, 16 kHz mono, up to 30 s) or `text`. */
  audio?: Uint8Array;
  text?: string;
  source: LangCode | "auto";
  targets: LangCode[];
  /** "auto" works out the sport from what is said. */
  domain: Domain | "auto";
  /** How long the original line lasted. Dubs are fitted to this. */
  sourceMs?: number;
  /** How much louder than the speaker's usual the original was, in dB. A raised voice makes a bigger moment. */
  voiceDb?: number;
  /** How the original was said: the rise and fall of the voice, its loudness and its length. The dub is said the same way. */
  manner?: Manner;
  /** Omit when it is not known, for example when the line was typed. */
  speaker?: Speaker;
  /** Player and team names, so they are heard and spoken correctly. */
  names?: string[];
  /** Previous lines, oldest first, for context. At most 3 are used. */
  context?: string[];
  voices?: Partial<Record<LangCode, VoiceOptions>>;
  /** false = captions only, even where a voice exists. */
  speak?: boolean;
}

/**
 * aired    = passed the fact check first time
 * repaired = failed, was rewritten with the failure explained, then passed
 * literal  = failed twice, so the plain machine translation was used instead
 */
export type LineStatus = "aired" | "repaired" | "literal";

export type LineEvent =
  | { type: "heard"; id: string; text: string; lang: LangCode; moment?: Moment; ms: number }
  /** What Prism made of the line, a moment after it was heard. It replaces the first guess in `heard`. */
  | { type: "tone"; id: string; moment: Moment; kind?: Kind; domain: Domain; ms: number }
  | { type: "line"; id: string; lang: LangCode; text: string; status: LineStatus; faithful: number | null; rejected?: string; reason?: string; ms: number }
  | { type: "audio"; id: string; lang: LangCode; mime: "audio/mpeg" | "audio/wav"; base64: string; durationMs: number; pace: number; ms: number }
  | { type: "error"; id: string; lang?: LangCode; stage: "listen" | "write" | "check" | "speak"; message: string; account?: "auth" | "credits" }
  | { type: "done"; id: string; totalMs: number; rupees: number };

/** One language's cricket (or other sport) vocabulary. AI-drafted; see phrasebook/REVIEW.md for what speakers have checked. */
export interface Phrasebook {
  lang: LangCode;
  domain: Domain;
  /** How a commentator in this language sounds, in one or two sentences, for the prompt. */
  style: string;
  /** Source idiom or term -> what a commentator in this language says. */
  terms: { en: string; say: string; meaning?: string }[];
  /** Full lines as a native commentator would call them. Used as few-shot examples. */
  examples: { en: string; say: string }[];
}
