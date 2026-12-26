import type { Kind, LangCode, LineEvent, LineStatus, Moment } from "../core/types";

export interface LangResult {
  text?: string;
  status?: LineStatus;
  faithful?: number | null;
  rejected?: string;
  reason?: string;
  lineMs?: number;
  /** When the words reached this page, on the session clock. */
  captionAtMs?: number;
  audio?: { durationMs: number; pace: number; ms: number };
  play?: { startMs: number; endMs: number; lateMs: number };
  missed?: boolean;
  error?: { stage: string; message: string };
}

/** One line of commentary and everything the server has said about it. Nothing here is guessed. */
export interface LiveLine {
  id: string;
  origin: "voice" | "text";
  startMs: number;
  endMs: number;
  /** Who said it, as a number from 1. Missing for typed lines. */
  person?: number;
  targets: LangCode[];
  heard?: string;
  heardLang?: LangCode;
  heardMs?: number;
  moment?: Moment;
  kind?: Kind;
  results: Partial<Record<LangCode, LangResult>>;
  errors: { stage: string; message: string }[];
  totalMs?: number;
  rupees?: number;
  /** Why the whole line was lost, in words for the person. */
  failed?: string;
}

export const settled = (l: LiveLine) => l.totalMs !== undefined || l.failed !== undefined;

export function applyEvent(line: LiveLine, ev: LineEvent, nowMs: number): LiveLine {
  const patch = (lang: LangCode, r: LangResult): LiveLine => ({
    ...line,
    results: { ...line.results, [lang]: { ...line.results[lang], ...r } },
  });
  switch (ev.type) {
    case "heard":
      return { ...line, heard: ev.text, heardLang: ev.lang, heardMs: ev.ms, ...(ev.moment ? { moment: ev.moment } : {}) };
    case "tone":
      return { ...line, moment: ev.moment, kind: ev.kind };
    case "line":
      return patch(ev.lang, {
        text: ev.text,
        status: ev.status,
        faithful: ev.faithful,
        rejected: ev.rejected,
        reason: ev.reason,
        lineMs: ev.ms,
        captionAtMs: nowMs,
      });
    case "audio":
      return patch(ev.lang, { audio: { durationMs: ev.durationMs, pace: ev.pace, ms: ev.ms } });
    case "error": {
      const error = { stage: ev.stage, message: ev.message };
      return ev.lang ? patch(ev.lang, { error }) : { ...line, errors: [...line.errors, error] };
    }
    case "done":
      return { ...line, totalMs: ev.totalMs, rupees: ev.rupees };
  }
}

export interface LiveCaption {
  id: string;
  text: string;
  progress: number;
  lateMs: number;
}

const LINGER_MS = 700;
const MIN_READ_MS = 2500;

export function captionEnds(line: LiveLine, r: LangResult, holdMs: number): number {
  const target = line.startMs + holdMs;
  const from = Math.max(target, r.captionAtMs ?? target);
  return (r.play?.endMs ?? from + Math.max(MIN_READ_MS, line.endMs - line.startMs)) + LINGER_MS;
}

/** The caption on the held picture. A line that is being spoken wins over one that is only due. */
export function captionFor(lines: readonly LiveLine[], lang: LangCode, nowMs: number, holdMs: number): LiveCaption | null {
  let due: (LiveCaption & { from: number }) | null = null;
  for (const line of lines) {
    const r = line.results[lang];
    if (!r?.text || r.missed) continue;
    if (r.play && nowMs >= r.play.startMs && nowMs < r.play.endMs) {
      const progress = (nowMs - r.play.startMs) / (r.play.endMs - r.play.startMs);
      return { id: line.id, text: r.text, progress, lateMs: r.play.lateMs };
    }
    const target = line.startMs + holdMs;
    const from = Math.max(target, r.captionAtMs ?? target);
    const reading = Math.max(MIN_READ_MS, line.endMs - line.startMs);
    const until = captionEnds(line, r, holdMs);
    if (nowMs < from || nowMs >= until || (due && due.from > from)) continue;
    const progress = r.play ? (nowMs < r.play.startMs ? 0 : 1) : (nowMs - from) / reading;
    due = { id: line.id, text: r.text, progress, lateMs: r.play?.lateMs ?? from - target, from };
  }
  return due && { id: due.id, text: due.text, progress: due.progress, lateMs: due.lateMs };
}
