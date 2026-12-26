import { byCode } from "../core/languages";
import type { Domain, LangCode, VoiceOptions } from "../core/types";

/** Languages one person can have live at once in the public demo. */
export const MAX_LIVE = 4;
export const HOLDS = [10, 12, 15, 20] as const;

export interface Settings {
  domain: Domain;
  names: string;
  speakers: Partial<Record<LangCode, string>>;
  /** Left out until the person moves the control, so the engine keeps its own default. */
  delivery: Pick<VoiceOptions, "pace" | "pitch" | "loudness" | "temperature">;
  holdMs: number;
  clone: { voiceId: string; name: string } | null;
  useClone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  domain: "cricket",
  names: "",
  speakers: {},
  delivery: {},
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

export function voicesFor(targets: readonly LangCode[], s: Settings): Partial<Record<LangCode, VoiceOptions>> {
  const out: Partial<Record<LangCode, VoiceOptions>> = {};
  for (const lang of targets) {
    if (!canSpeak(lang, s)) continue;
    const v: VoiceOptions = { ...s.delivery };
    if (s.speakers[lang]) v.speaker = s.speakers[lang];
    if (s.useClone && s.clone && byCode(lang).clone) v.cloneVoiceId = s.clone.voiceId;
    if (Object.keys(v).length) out[lang] = v;
  }
  return out;
}
