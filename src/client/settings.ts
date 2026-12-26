import { byCode } from "../core/languages";
import type { Domain, LangCode, VoiceOptions } from "../core/types";

/** Languages one person can have live at once in the public demo. */
export const MAX_LIVE = 4;
/** With their own Sarvam key: everything the server takes in one line. */
export const MAX_LIVE_OWN = 11;
export const HOLDS = [10, 12, 15, 20] as const;

export interface Settings {
  /** "auto" lets the engine work out the sport from what is said. */
  domain: Domain | "auto";
  names: string;
  /** How many people are commentating. 0 works it out from their voices. */
  crew: number;
  /** Voices picked by hand, for each person in the box. */
  speakers: Record<number, Partial<Record<LangCode, string>>>;
  /** Left out until the person moves the control, so the engine keeps its own default. */
  delivery: Pick<VoiceOptions, "pace" | "pitch" | "loudness" | "temperature">;
  /** Say each dub the way the commentator said the line. */
  follow: boolean;
  holdMs: number;
  clone: { voiceId: string; name: string } | null;
  useClone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  domain: "auto",
  names: "",
  crew: 0,
  speakers: {},
  delivery: {},
  follow: true,
  holdMs: 12_000,
  clone: null,
  useClone: false,
};

export const parseNames = (text: string): string[] =>
  [...new Set(text.split(/[\n,;]+/).map((n) => n.trim()).filter(Boolean))].slice(0, 60);

/** Bulbul speaks 11. A cloned voice adds Assamese. */
export function canSpeak(lang: LangCode, s: Settings): boolean {
  const l = byCode(lang);
  return l.voice || (s.useClone && s.clone !== null && l.clone);
}

/** `person` is who said the line. Typed lines and a cloned voice belong to the first person. */
export function voicesFor(targets: readonly LangCode[], s: Settings, person = 1): Partial<Record<LangCode, VoiceOptions>> {
  const out: Partial<Record<LangCode, VoiceOptions>> = {};
  for (const lang of targets) {
    if (!canSpeak(lang, s)) continue;
    const v: VoiceOptions = { ...s.delivery };
    const picked = s.speakers[person]?.[lang];
    if (picked) v.speaker = picked;
    if (person === 1 && s.useClone && s.clone && byCode(lang).clone) v.cloneVoiceId = s.clone.voiceId;
    if (Object.keys(v).length) out[lang] = v;
  }
  return out;
}
