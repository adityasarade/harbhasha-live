import type { Kind, LangCode, LineStatus, Moment } from "../core/types";
import type { Sounds } from "../core/speakers";
import { layOut, type Placement } from "./timeline";

/**
 * A recorded match with every language already made. Lives at /sample/show.json.
 *
 * `startMs` and `endMs` are positions in the video, where the commentator said the line. The hold
 * has already happened, so a dub is due at `startMs`.
 *
 * If the source language has audio in `tracks`, the video's own sound is treated as crowd noise and
 * always plays. If not, the video's sound is the commentary and is muted when another voice is on.
 */
export interface Show {
  title: string;
  video: string;
  holdMs: number;
  credit: { text: string; url: string };
  source: LangCode;
  /** Who is in the commentary box. */
  people?: { id: number; sounds: Sounds }[];
  lines: ShowLine[];
}

export interface ShowLine {
  id: string;
  startMs: number;
  endMs: number;
  heard: string;
  /** Which of `people` said it. */
  person?: number;
  moment?: Moment;
  kind?: Kind;
  tracks: Partial<Record<LangCode, ShowTrack>>;
}

export interface ShowTrack {
  text: string;
  status: LineStatus;
  audio?: string;
  durationMs?: number;
  /** Semitones above the voice's usual pitch, at even steps through the line. Measured from the clip. */
  pitch?: number[];
}

/** A still from the picture for each line. */
export const thumbOf = (line: ShowLine) => `/sample/thumbs/${line.id}.jpg`;

export const SHOW_URL = "/sample/show.json";
export const SAMPLE_CLIP = "/sample/match.mp4";
/** Added to a video address so it shows a real frame before it plays. The clip fades in from black. */
export const POSTER = "#t=2";

/** Null when there is no usable show yet. */
export async function loadShow(): Promise<Show | null> {
  try {
    const res = await fetch(SHOW_URL);
    if (!res.ok) return null;
    const show = (await res.json()) as Show;
    return show.video && show.lines?.length ? show : null;
  } catch {
    return null;
  }
}

export interface Channel {
  lang: LangCode;
  /** Has a voice in this show, not only captions. */
  spoken: boolean;
}

export function channels(show: Show): Channel[] {
  const spoken = new Map<LangCode, boolean>([[show.source, true]]);
  for (const line of show.lines) {
    for (const [lang, track] of Object.entries(line.tracks) as [LangCode, ShowTrack][]) {
      spoken.set(lang, Boolean(spoken.get(lang) || track.audio));
    }
  }
  return [...spoken].map(([lang, s]) => ({ lang, spoken: s }));
}

export const hasCrowdSound = (show: Show) => show.lines.some((l) => l.tracks[show.source]?.audio);

/** When each recorded dub plays, on the video's clock. */
export function planTrack(show: Show, lang: LangCode): (Placement & { url: string })[] {
  const dubs = show.lines.flatMap((l) => {
    const t = l.tracks[lang];
    return t?.audio ? [{ id: l.id, dueMs: l.startMs, durationMs: t.durationMs ?? l.endMs - l.startMs, url: t.audio }] : [];
  });
  const urls = new Map(dubs.map((d) => [d.id, d.url]));
  return layOut(dubs).map((p) => ({ ...p, url: urls.get(p.id)! }));
}

export interface ShownLine {
  line: ShowLine;
  text: string;
  progress: number;
  lateMs: number;
}

/** What the caption should say at `atMs`, following the voice if there is one. */
export function lineAt(show: Show, lang: LangCode, plan: readonly Placement[], atMs: number): ShownLine | null {
  for (let i = show.lines.length - 1; i >= 0; i--) {
    const line = show.lines[i];
    const text = line.tracks[lang]?.text ?? (lang === show.source ? line.heard : "");
    const p = plan.find((x) => x.id === line.id);
    const start = p?.startMs ?? line.startMs;
    const end = p?.endMs ?? line.endMs;
    if (atMs < start) continue;
    if (atMs > end + 900 || !text) return null;
    return { line, text, progress: (atMs - start) / Math.max(1, end - start), lateMs: p?.lateMs ?? 0 };
  }
  return null;
}
