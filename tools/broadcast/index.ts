import { access, mkdir, mkdtemp, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { byCode, type Language } from "../../src/core/languages";
import type { Domain, LangCode, LineStatus } from "../../src/core/types";
import { MAX_PEOPLE } from "../../src/core/speakers";
import { loadEngine, type Engine } from "./engine";
import { LIVE_WINDOW, SEGMENT_SECONDS, masterPlaylist, mediaPlaylist, webVtt, type Cue, type Segment } from "./hls";
import { Crew, LineSplitter, wav, type SpeechLine } from "./lines";
import {
  FFMPEG, ORIGINAL_AUDIO, VIDEO, audioEncoder, collect, decodeDub, extendLastSegment,
  pcm, probe, readSegments, segmentArgs, start, writePcm,
} from "./media";
import { AUDIO_RATE, mixBed, placeDub, toMs, toSamples } from "./placement";

const usage = "npm run broadcast -- --input match.mp4 --out out/ --source en-IN --langs hi-IN,mr-IN,ta-IN [--commentary commentary.wav] [--ambience crowd.wav] [--hold 12] [--live] [--domain cricket] [--names A,B] [--crew 2] [--engine sarvam|fake]";
const domains: readonly (Domain | "auto")[] = ["auto", "cricket", "kabaddi", "football", "news", "general"];
const splitList = (value: string) => value.split(",").map((part) => part.trim()).filter(Boolean);

function options() {
  const { values } = parseArgs({
    options: {
      input: { type: "string" }, out: { type: "string" }, source: { type: "string" }, langs: { type: "string" },
      commentary: { type: "string" }, ambience: { type: "string" }, hold: { type: "string", default: "12" },
      live: { type: "boolean" }, domain: { type: "string", default: "general" }, names: { type: "string", default: "" }, crew: { type: "string", default: "0" },
      engine: { type: "string", default: "sarvam" }, help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }
  const { input, out, commentary, ambience } = values;
  if (!input || !out || !values.source || !values.langs) throw new Error(usage);
  const source = byCode(values.source as LangCode);
  const targets = [...new Set(splitList(values.langs))].map((code) => byCode(code as LangCode));
  if (!targets.length) throw new Error("--langs must list at least one language");
  const hold = Number(values.hold);
  if (!values.hold.trim() || !Number.isFinite(hold) || hold < 0) throw new Error("--hold must be a nonnegative number of seconds");
  const crew = Number(values.crew);
  if (!Number.isInteger(crew) || crew < 0 || crew > MAX_PEOPLE) throw new Error(`--crew must be a whole number up to ${MAX_PEOPLE}, or 0 to work it out`);
  const domain = domains.find((value) => value === values.domain);
  if (!domain) throw new Error(`Unsupported domain: ${values.domain}`);
  const engine = values.engine;
  if (engine !== "sarvam" && engine !== "fake") throw new Error(`Unsupported engine: ${engine}`);
  const remote = /^(rtmps?|srt|https?):\/\//i.test(input);
  if (!remote && /^\w+:\/\//.test(input)) throw new Error("Expected a local video file, RTMP, SRT or HTTP(S) HLS URL");
  return {
    input: remote ? input : resolve(input), out: resolve(out), source, targets, remote, engine, domain,
    commentary: commentary && resolve(commentary), ambience: ambience && resolve(ambience),
    names: splitList(values.names), crew, hold, live: remote || Boolean(values.live),
  } as const;
}

type Options = NonNullable<ReturnType<typeof options>>;
type Counts = Record<LineStatus, number> & { lateDubs: number; worstDriftMs: number };

interface Track {
  language: Language;
  cues: Cue[];
  clips: { path: string; start: number; end: number }[];
  end: number;
  counts: Counts;
}

function createTrack(language: Language): Track {
  return { language, cues: [], clips: [], end: 0, counts: { aired: 0, repaired: 0, literal: 0, lateDubs: 0, worstDriftMs: 0 } };
}

async function broadcast(opts: Options, engine: Engine, work: string, controller: AbortController) {
  const signal = controller.signal;
  const tracks = new Map(opts.targets.map((language) => [language.code, createTrack(language)]));
  const voiced = [...tracks.values()].filter(({ language }) => language.voice && language.code !== opts.source.code);
  const speakers = new Set(voiced.map(({ language }) => language.code));
  const report = {
    engine: opts.engine, fake: opts.engine === "fake", live: opts.live, holdSeconds: opts.live ? opts.hold : 0,
    lines: 0, people: [] as { sounds: string; lines: number }[], skippedLines: 0, engineErrors: 0, lateDubs: 0, worstDriftMs: 0, rupees: 0,
    unairedDubs: 0,
    recentLateDubs: [] as { id: string; language: LangCode; sourceStartMs: number; scheduledStartMs: number; driftMs: number }[],
    languages: Object.fromEntries([...tracks].map(([code, track]) => [code, track.counts])),
  };
  let committed = 0;
  let stopped = false;
  let stopInput: (() => void) | undefined;
  const onInterrupt = () => {
    if (stopped || !stopInput) controller.abort();
    stopped = true;
    stopInput?.();
  };
  process.on("SIGINT", onInterrupt);

  let ambience: FileHandle | undefined;
  const context: string[] = [];
  const crew = new Crew(opts.crew);
  const processLine = async (line: SpeechLine, id: string) => {
    const captions = new Map<Track, string>();
    const audio = new Map<Track, Buffer>();
    try {
      for await (const event of engine.runLine({
        id, audio: wav(line.pcm), source: opts.source.code, targets: opts.targets.map(({ code }) => code),
        domain: opts.domain, names: opts.names, sourceMs: line.endMs - line.startMs, context: [...context],
        speak: speakers.size > 0, ...(line.voiceDb === undefined ? {} : { voiceDb: line.voiceDb }), ...(line.manner ? { manner: line.manner } : {}), ...(line.speaker ? { speaker: line.speaker } : {}),
      })) {
        signal.throwIfAborted();
        if (event.type === "heard") {
          context.push(event.text);
          if (context.length > 3) context.shift();
        } else if (event.type === "tone") {
          continue;
        } else if (event.type === "done") {
          report.rupees += event.rupees;
        } else if (event.type === "error") {
          report.engineErrors++;
          console.error(`Line ${id} ${event.stage} ${event.lang ?? ""}: ${event.message}`);
        } else {
          const track = tracks.get(event.lang);
          if (!track) continue;
          if (event.type === "line") {
            track.counts[event.status]++;
            captions.set(track, event.text);
          } else if (speakers.has(event.lang)) {
            try {
              audio.set(track, await decodeDub(Buffer.from(event.base64, "base64"), signal));
            } catch (error) {
              signal.throwIfAborted();
              report.engineErrors++;
              console.error(`Line ${id} ${event.lang} audio: ${String(error)}`);
            }
          }
        }
      }
    } catch (error) {
      signal.throwIfAborted();
      report.engineErrors++;
      console.error(`Line ${id}: ${String(error)}`);
    }

    // Stage audio before reserving positions. The renderer can advance during disk I/O.
    const staged = await Promise.all([...audio].filter(([, data]) => data.length).map(async ([track, data]) => {
      const path = join(work, `dub-${id}-${track.language.code}.pcm`);
      await writeFile(path, data);
      return { track, path, length: data.length / 2 };
    }));
    const captionStarts = new Map<Track, number>();
    for (const { track, path, length } of staged) {
      const { start: at, end, drift } = placeDub(toSamples(line.startMs), length, track.end, committed);
      if (opts.live && end - committed > toSamples((opts.hold + 60) * 1000)) {
        throw new Error("Dub backlog exceeded the live buffer. Increase processing throughput or reduce the target languages.");
      }
      track.end = end;
      track.clips.push({ path, start: at, end });
      captionStarts.set(track, toMs(at));
      if (drift > 0) {
        const ms = Math.round(toMs(drift));
        track.counts.lateDubs++;
        track.counts.worstDriftMs = Math.max(track.counts.worstDriftMs, ms);
        report.lateDubs++;
        report.worstDriftMs = Math.max(report.worstDriftMs, ms);
        report.recentLateDubs.push({
          id, language: track.language.code, sourceStartMs: line.startMs, scheduledStartMs: toMs(at), driftMs: ms,
        });
        if (report.recentLateDubs.length > 50) report.recentLateDubs.shift();
      }
    }
    for (const [track, text] of captions) {
      const startMs = captionStarts.get(track) ?? Math.max(line.startMs, toMs(committed));
      track.cues.push({ startMs, endMs: startMs + line.endMs - line.startMs, text });
    }
  };

  async function split(stream: Readable, enqueue: (line: SpeechLine, id: string) => Promise<void> | void, limitMs = Infinity) {
    const splitter = new LineSplitter();
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      for (const line of splitter.push(chunk)) {
        if (line.startMs >= limitMs) continue;
        for (const turn of crew.sort(line)) await enqueue(turn, String(++report.lines));
      }
    }
    for (const line of splitter.finish()) {
      if (line.startMs < limitMs) for (const turn of crew.sort(line)) await enqueue(turn, String(++report.lines));
    }
    report.people = crew.book.list.map(({ sounds, lines }) => ({ sounds, lines }));
  }

  async function render(startSample: number, endSample: number) {
    committed = endSample;
    const bed = Buffer.alloc(Math.max(0, endSample - startSample) * 2);
    if (ambience) await ambience.read(bed, 0, bed.length, startSample * 2);
    await Promise.all(encoders.map(async ({ track, process }) => {
      const expired = track.clips.filter((clip) => clip.end <= startSample);
      track.clips = track.clips.filter((clip) => clip.end > startSample);
      await Promise.all(expired.map(({ path }) => rm(path)));
      const clips = await Promise.all(track.clips.filter((clip) => clip.start < endSample).map(async (clip) => ({
        ...clip, pcm: await readFile(clip.path),
      })));
      await writePcm(process, mixBed(startSample, bed, clips));
    }));
  }

  const encoders = voiced.map((track) => {
    const process = audioEncoder(join(work, `audio-${track.language.code}-%09d.ts`), signal);
    const segments: Segment[] = [];
    const done = Promise.all([process.done, readSegments(process.output, (segment) => segments.push(segment))]);
    void done.catch((error: unknown) => controller.abort(error));
    return { track, process, segments, done };
  });

  const staged: { segment: Segment; readyAt: number }[] = [];
  const publication: { video: Segment; audio: Segment[]; subtitles: Segment[] }[] = [];
  const expired: typeof publication = [];
  let sequence = 0;
  let published = 0;
  let masterWritten = false;

  async function atomic(file: string, data: string) {
    const path = join(opts.out, file);
    await writeFile(path + ".tmp", data);
    await rename(path + ".tmp", path);
  }

  async function playlists(ended: boolean) {
    const video = publication.map((row) => row.video);
    await Promise.all([
      atomic("video.m3u8", mediaPlaylist(video, sequence, ended, !opts.live)),
      ...encoders.map(({ track }, i) => atomic(`audio-${track.language.code}.m3u8`,
        mediaPlaylist(publication.map((row) => row.audio[i]), sequence, ended, !opts.live))),
      ...opts.targets.map(({ code }, i) => atomic(`subs-${code}.m3u8`,
        mediaPlaylist(publication.map((row) => row.subtitles[i]), sequence, ended, !opts.live))),
    ]);
    if (!masterWritten) {
      await atomic("master.m3u8", masterPlaylist(opts.source, voiced.map(({ language }) => language), opts.targets, report.fake));
      masterWritten = true;
      console.error(`HLS ready: ${join(opts.out, "master.m3u8")}`);
    }
  }

  const pending: Segment[] = [];
  async function publish(ended: boolean) {
    const before = published;
    while (pending.length && encoders.every(({ segments }) => segments.length)) {
      const video = pending.shift()!;
      const audio = encoders.map(({ segments }) => segments.shift()!);
      const subtitles = opts.targets.map(({ code }) => ({ ...video, uri: `subs-${code}-${published}.vtt` }));
      const files = [
        ...[video, ...audio].map(({ uri }) => rename(join(work, uri), join(opts.out, uri))),
        ...subtitles.map(({ uri }, i) => {
          const track = tracks.get(opts.targets[i].code)!;
          const payload = webVtt(video, track.cues);
          track.cues = track.cues.filter((cue) => cue.endMs > video.end * 1000);
          return writeFile(join(opts.out, uri), payload);
        }),
      ];
      await Promise.all(files);
      publication.push({ video, audio, subtitles });
      published++;
      if (opts.live && publication.length > LIVE_WINDOW) {
        expired.push(publication.shift()!);
        sequence++;
      }
    }
    if (ended && pending.length) throw new Error("Audio encoders produced fewer segments than the video");
    if ((opts.live && published > before) || (ended && published > 0)) await playlists(ended);
    while (expired.length > LIVE_WINDOW) {
      const { video, audio, subtitles } = expired.shift()!;
      await Promise.all([video, ...audio, ...subtitles].map(({ uri }) => rm(join(opts.out, uri))));
    }
  }

  try {
    const local = opts.remote ? undefined : await probe(opts.input, signal);
    const video = local?.streams.find((stream) => stream.codec_type === "video");
    const embeddedAudio = local?.streams.some((stream) => stream.codec_type === "audio");
    if (local && !video) throw new Error("Input must contain a video stream");
    if (local && !embeddedAudio && !opts.commentary) throw new Error("Input has no audio stream. Provide --commentary.");
    const sourceDuration = Number(video?.duration ?? local?.format.duration);
    let tail = 0;
    if (opts.ambience && voiced.length) {
      const path = join(work, "ambience.pcm");
      const convert = start("ffmpeg", [...FFMPEG, "-i", opts.ambience, "-map", "0:a:0", ...pcm(AUDIO_RATE), path], signal);
      await convert.done;
      ambience = await open(path, "r");
    }

    if (!opts.live) {
      const duration = Number.isFinite(sourceDuration) ? ["-t", String(sourceDuration)] : [];
      const scan = start("ffmpeg", [
        ...FFMPEG, "-i", opts.commentary ?? opts.input, "-map", "0:a:0", ...duration,
        "-af", "aresample=async=1:first_pts=0", ...pcm(16_000), "pipe:1",
      ], signal);
      await Promise.all([split(scan.output, processLine), scan.done]);
      if (Number.isFinite(sourceDuration)) {
        const end = Math.max(0, ...voiced.map((track) => toMs(track.end) / 1000));
        tail = Math.max(0, Math.ceil((end - sourceDuration) * 25) / 25);
      }
    }

    const mainInput = opts.remote ? ["-rw_timeout", "15000000"] : opts.live ? ["-readrate", "1"] : [];
    const stemInput = opts.commentary && (opts.live || embeddedAudio === false)
      ? [...(opts.live ? ["-readrate", "1"] : []), "-i", opts.commentary] : [];
    const audioMap = embeddedAudio !== false ? "0:a:0" : "1:a:0";
    const duration = Number.isFinite(sourceDuration) ? ["-t", (sourceDuration + tail).toFixed(3)] : [];
    const scanOutput = opts.live ? [
      "-map", opts.commentary ? "1:a:0" : audioMap, ...duration,
      "-af", "aresample=async=1:first_pts=0", ...pcm(16_000), "pipe:1",
    ] : [];
    const ingress = start("ffmpeg", [
      ...FFMPEG, ...mainInput, "-i", opts.input, ...stemInput,
      "-map", "0:v:0", "-map", audioMap,
      "-vf", `fps=25:start_time=0,scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,tpad=stop_mode=clone:stop_duration=${tail}`,
      ...VIDEO, ...ORIGINAL_AUDIO,
      "-af", "aresample=async=1:first_pts=0" + (!opts.live ? ",apad" : ""),
      ...duration, ...(!opts.live && !duration.length ? ["-shortest"] : []),
      "-avoid_negative_ts", "disabled",
      ...segmentArgs("pipe:3", join(work, "video-%09d.ts")), ...scanOutput,
    ], signal, true);
    stopInput = () => ingress.child.kill("SIGINT");
    if (stopped) stopInput();

    const queue: { line: SpeechLine; id: string }[] = [];
    let scanEnded = !opts.live;
    const scan = opts.live ? split(ingress.output, (line, id) => {
      if (stopped || queue.length >= 8) report.skippedLines++;
      else queue.push({ line, id });
    }).finally(() => { scanEnded = true; }) : Promise.resolve();
    const worker = (async () => {
      while (!scanEnded || queue.length) {
        const next = queue.shift();
        if (stopped && next) report.skippedLines++;
        else if (next) await processLine(next.line, next.id);
        else await delay(25, undefined, { signal });
      }
    })();

    let ingressEnded = false;
    const read = readSegments(ingress.child.stdio[3] as Readable, (segment) => {
      if (opts.live && staged.length >= Math.ceil((opts.hold + 45) / SEGMENT_SECONDS)) {
        throw new Error("The live segment buffer filled before output could be published");
      }
      staged.push({ segment, readyAt: performance.now() + (opts.live ? opts.hold * 1000 : 0) });
    });
    const ingestDone = Promise.all([read, scan, ingress.done.catch((error: unknown) => {
      if (!stopped) throw error;
    })]).then(() => { ingressEnded = true; });
    const guarded = Promise.all([ingestDone, worker]);
    void guarded.catch((error: unknown) => controller.abort(error));

    let finishedTail = false;
    while (!ingressEnded || staged.length) {
      signal.throwIfAborted();
      const first = staged[0];
      // Keep the last capture segment available for padding if EOF leaves a dub
      // scheduled beyond the video. The normal hold absorbs this look-ahead.
      if (!first || (opts.live && !ingressEnded && staged.length === 1)
        || (!stopped && performance.now() < first.readyAt)) {
        await publish(false);
        await delay(25, undefined, { signal });
        continue;
      }
      if (opts.live && ingressEnded && staged.length === 1 && !stopped && !finishedTail) {
        await worker;
        finishedTail = true;
        const until = Math.max(0, ...[...tracks.values()].map((track) => {
          return track.cues.reduce((end, cue) => Math.max(end, cue.endMs / 1000), track.end / AUDIO_RATE);
        }));
        if (until > first.segment.end) {
          const parts = await extendLastSegment(work, first.segment, until, signal);
          staged.splice(0, 1, ...parts.map((segment) => ({ segment, readyAt: first.readyAt })));
        }
      }
      const { segment } = staged.shift()!;
      // Render an uninterrupted sample clock. Video is constant-frame-rate on the same clock.
      await render(committed, toSamples(segment.end * 1000));
      pending.push(segment);
      if (opts.live && pending.length > 8) throw new Error("Audio encoders fell behind the live video");
      await publish(false);
    }
    await guarded;
    if (!publication.length && !pending.length && !stopped) throw new Error("Input produced no video segments");
    for (const track of voiced) {
      report.unairedDubs += track.clips.filter((clip) => clip.end > committed).length;
    }
    for (const { process } of encoders) process.input.end();
    await Promise.all(encoders.map(({ done }) => done));
    await publish(true);
  } finally {
    process.off("SIGINT", onInterrupt);
    await ambience?.close();
    const data = JSON.stringify(report, null, 2);
    await atomic("report.json", data + "\n");
    console.log(data);
  }
}

async function main() {
  if (Number(process.versions.node.split(".")[0]) < 22) throw new Error("Broadcast requires Node.js 22 or later");
  const opts = options();
  if (!opts) return;
  const controller = new AbortController();
  const signal = controller.signal;
  await Promise.all(["ffmpeg", "ffprobe"].map((tool) =>
    collect(start(tool as "ffmpeg" | "ffprobe", ["-version"], signal))));
  if (opts.input.startsWith("srt://")) {
    const protocols = await collect(start("ffmpeg", ["-hide_banner", "-protocols"], signal));
    if (!/^\s+srt\s*$/m.test(protocols.toString())) throw new Error("This FFmpeg build has no SRT support (libSRT required)");
  }
  await mkdir(opts.out, { recursive: true });
  try {
    await access(join(opts.out, "master.m3u8"));
    throw new Error("Output already contains master.m3u8. Choose a fresh output directory.");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const engine = await loadEngine(opts.engine);
  if (opts.engine === "fake") console.error("FAKE broadcast: translated tracks contain test tones and placeholder captions.");
  const work = await mkdtemp(join(opts.out, ".broadcast-"));
  try {
    await broadcast(opts, engine, work, controller);
  } catch (error) {
    throw signal.aborted ? signal.reason : error;
  } finally {
    controller.abort();
    await rm(work, { recursive: true, force: true });
  }
}

void main().catch((error: unknown) => {
  if (error instanceof Error && error.name === "AbortError") {
    process.exitCode = 130;
  } else {
    console.error(`Broadcast failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
});
