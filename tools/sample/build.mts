/**
 * Runs the sample match through the real engine and saves what it produced, so
 * the Watch page works without spending anything. Nothing here is hand-edited:
 * captions, statuses and audio are exactly what the engine returned.
 *
 *   node --env-file=.env --import tsx tools/sample/build.mts [--langs hi-IN,mr-IN] [--only s08]
 *
 * To use a real commentator, put one recording per line in tools/sample/voice/
 * (s01.wav, s02.m4a and so on). Lines without a recording use a Sarvam voice.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LANGUAGES } from "../../src/core/languages";
import { patient } from "../../src/core/pace";
import { runLine } from "../../src/core/pipeline";
import { SpeakerBook } from "../../src/core/speakers";
import { voiceprint } from "../../src/core/voiceprint";
import { createSarvamClient } from "../../src/core/sarvam";
import type { Domain, LangCode, LineEvent, LineRequest, Moment } from "../../src/core/types";

const HOLD_MS = 12_000;
const OUT = "public/sample";
const VOICE = "tools/sample/voice";

interface Script {
  title: string;
  credit: { text: string; url: string };
  source: LangCode;
  domain: Domain;
  /** `by` picks the voice that plays the commentator. Who is speaking is then worked out from the sound, as it is live. */
  lines: { id: string; at: number; text: string; by?: "man" | "woman" }[];
}
type Track = { text: string; status: "aired" | "repaired" | "literal"; audio?: string; durationMs?: number };
type ShowLine = { id: string; startMs: number; endMs: number; heard: string; person?: number; moment?: Moment; tracks: Partial<Record<LangCode, Track>> };

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1]?.split(",") : undefined;
};

function ffmpeg(args: string[]): Buffer {
  const r = spawnSync("ffmpeg", ["-v", "error", ...args], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(r.stderr?.toString() || "ffmpeg failed");
  return r.stdout;
}

/** Waits for Sarvam's per-minute limits instead of failing on them. */
const client = patient(createSarvamClient());

const recording = (id: string) =>
  existsSync(VOICE) ? readdirSync(VOICE).map((f) => path.join(VOICE, f)).find((f) => path.parse(f).name === id) : undefined;

async function collect(req: LineRequest): Promise<LineEvent[]> {
  const events: LineEvent[] = [];
  for await (const e of runLine(req, { client })) {
    if (e.type === "error") console.error(`  ${req.id} ${e.lang ?? ""} ${e.stage}: ${e.message}`);
    events.push(e);
  }
  return events;
}

const script: Script = JSON.parse(readFileSync("tools/sample/script.json", "utf8"));
const only = arg("only");
const targets = ((arg("langs") as LangCode[]) ?? LANGUAGES.map((l) => l.code)).filter((c) => c !== script.source);
const file = path.join(OUT, "show.json");
const old: { lines: ShowLine[] } = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { lines: [] };
mkdirSync(path.join(OUT, "audio"), { recursive: true });

let rupees = 0;
const crew = new SpeakerBook();
/** Reads who is speaking from a line's audio file. */
function whoSaid(file: string) {
  const raw = ffmpeg(["-i", path.join("public", file), "-ac", "1", "-ar", "16000", "-f", "f32le", "pipe:1"]);
  const person = crew.hear(voiceprint(new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))));
  return person ? { person: person.id, speaker: crew.role(person.id) } : undefined;
}
const lines: ShowLine[] = [];
for (const [i, line] of script.lines.entries()) {
  const before = old.lines.find((l) => l.id === line.id);
  if (only && !only.includes(line.id) && before) {
    const said = whoSaid(before.tracks[script.source]!.audio!);
    lines.push({ ...before, person: said?.person });
    continue;
  }

  const save = (lang: LangCode, bytes: Buffer) => {
    const name = `audio/${line.id}.${lang}.mp3`;
    writeFileSync(path.join(OUT, name), toMp3(bytes));
    return `/sample/${name}`;
  };

  // 1. The commentator: a real recording if there is one, otherwise a Sarvam voice.
  const shared = { id: line.id, source: script.source, domain: script.domain, context: script.lines.slice(Math.max(0, i - 2), i).map((l) => l.text) };
  const rec = recording(line.id);
  const tracks: ShowLine["tracks"] = {};
  let sourceMs = 0;
  let heard = line.text;
  let moment: Moment | undefined;
  let audio: Uint8Array | undefined;
  if (rec) {
    audio = ffmpeg(["-i", rec, "-ac", "1", "-ar", "16000", "-f", "wav", "pipe:1"]);
    sourceMs = Math.round(((audio.length - 44) / 32000) * 1000);
    tracks[script.source] = { text: line.text, status: "aired", audio: save(script.source, Buffer.from(audio)), durationMs: sourceMs };
  } else {
    // Leave a breath before the next line.
    const room = script.lines[i + 1] ? (script.lines[i + 1].at - line.at) * 930 : undefined;
    for (const e of await collect({ ...shared, text: line.text, targets: [script.source], sourceMs: room, speaker: { sounds: line.by ?? "man", nth: 0 } })) {
      if (e.type === "audio") {
        sourceMs = e.durationMs;
        tracks[script.source] = { text: line.text, status: "aired", audio: save(e.lang, Buffer.from(e.base64, "base64")), durationMs: e.durationMs };
      }
      if (e.type === "done") rupees += e.rupees;
    }
  }

  const said = whoSaid(tracks[script.source]!.audio!);
  if (said?.speaker?.sounds !== (line.by ?? "man")) console.error(`  ${line.id} was taken for a ${said?.speaker?.sounds}`);

  // 2. Every other language, through the same engine the live page uses.
  const events = await collect({ ...shared, ...(audio ? { audio } : { text: line.text }), targets, sourceMs, speaker: said?.speaker });
  for (const e of events) {
    if (e.type === "heard") { heard = e.text; moment = e.moment; }
    if (e.type === "line") tracks[e.lang] = { ...tracks[e.lang], text: e.text, status: e.status };
    if (e.type === "done") rupees += e.rupees;
  }
  for (const e of events) {
    const t = e.type === "audio" ? tracks[e.lang] : undefined;
    if (e.type === "audio" && t) Object.assign(t, { audio: save(e.lang, Buffer.from(e.base64, "base64")), durationMs: e.durationMs });
  }
  const startMs = Math.round(line.at * 1000);
  lines.push({ id: line.id, startMs, endMs: startMs + sourceMs, heard, person: said?.person, ...(moment ? { moment } : {}), tracks: { ...(before && arg("langs") ? before.tracks : {}), ...tracks } });
  console.log(`${line.id}  ${Object.keys(tracks).length} languages, ${sourceMs} ms`);
}

writeFileSync(file, JSON.stringify({ title: script.title, video: "/sample/match.mp4", holdMs: HOLD_MS, credit: script.credit, source: script.source, people: crew.list.map(({ id, sounds }) => ({ id, sounds })), lines }, null, 1));
console.log(`Saved ${file}. Spent about ₹${rupees.toFixed(2)}.`);

function toMp3(bytes: Buffer): Buffer {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", "pipe:0", "-ac", "1", "-b:a", "64k", "-f", "mp3", "pipe:1"], { input: bytes, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(r.stderr?.toString() || "ffmpeg failed");
  return r.stdout;
}
