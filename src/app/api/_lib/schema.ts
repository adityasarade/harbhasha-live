import { z } from "zod";
import { LANGUAGES } from "../../../core/languages";
import { STEPS } from "../../../core/manner";
import type { LangCode } from "../../../core/types";
import { isVoice } from "../../../core/voices";

const codes = LANGUAGES.map((l) => l.code) as [LangCode, ...LangCode[]];
export const langCode = z.enum(codes);

/** One request may ask for every language Bulbul speaks, no more. The page itself offers four at a time. */
export const MAX_TARGETS = 11;
/** About 30 seconds of fast speech. */
const MAX_TEXT = 600;

const voice = z.strictObject({
  speaker: z.string().refine(isVoice, "Unknown voice").optional(),
  cloneVoiceId: z.string().regex(/^svc-[0-9a-f-]{36}$/i, "Unknown cloned voice").optional(),
  pace: z.number().min(0.5).max(2).optional(),
  pitch: z.number().min(-0.5).max(0.5).optional(),
  loudness: z.number().min(0.1).max(2.5).optional(),
  temperature: z.number().min(0.01).max(1).optional(),
});

/** LineRequest without its audio. */
export const lineMeta = z.strictObject({
  id: z.string().min(1).max(100),
  text: z.string().trim().min(1).max(MAX_TEXT).optional(),
  source: z.union([z.literal("auto"), langCode]),
  targets: z.array(langCode).min(1).max(MAX_TARGETS),
  domain: z.enum(["auto", "cricket", "kabaddi", "football", "news", "general"]),
  sourceMs: z.number().positive().max(60_000).optional(),
  voiceDb: z.number().min(-60).max(60).optional(),
  manner: z.strictObject({
    pitch: z.array(z.number().min(-24).max(24)).length(STEPS),
    level: z.array(z.number().min(-24).max(24)).length(STEPS),
    spokenMs: z.number().positive().max(60_000),
  }).optional(),
  speaker: z.strictObject({ sounds: z.enum(["man", "woman"]), nth: z.number().int().min(0).max(3) }).optional(),
  names: z.array(z.string().trim().min(1).max(64)).max(60).optional(),
  context: z.array(z.string().max(MAX_TEXT)).max(10).optional(),
  voices: z.partialRecord(langCode, voice).optional(),
  speak: z.boolean().optional(),
});

export const cloneFields = z.strictObject({
  name: z.string().trim().min(1).max(100),
  language: langCode.refine((code) => LANGUAGES.some((l) => l.code === code && l.clone), "This language cannot be cloned"),
  consent: z.literal("true", "The speaker must agree to this first"),
});

/** "targets: Too many" rather than a page of JSON. */
export const firstIssue = (error: z.ZodError) => {
  const issue = error.issues[0];
  return `${issue.path.length ? `${issue.path.join(".")}: ` : ""}${issue.message}`;
};
