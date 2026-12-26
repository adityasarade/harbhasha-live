import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { SEGMENT_SECONDS, type Segment } from "./hls";
import { AUDIO_RATE } from "./placement";

export interface Process {
  child: ChildProcess;
  done: Promise<void>;
  input: Writable;
  output: Readable;
}

export function start(tool: "ffmpeg" | "ffprobe", args: string[], signal: AbortSignal, extraPipe = false): Process {
  signal.throwIfAborted();
  const child = spawn(tool, args, { stdio: extraPipe ? ["pipe", "pipe", "pipe", "pipe"] : ["pipe", "pipe", "pipe"], signal });
  const input = child.stdin!;
  const output = child.stdout!;
  let stderr = "";
  child.stderr!.on("data", (chunk: Buffer) => {
    stderr = (stderr + chunk.toString()).slice(-8192);
  });
  input.on("error", () => {}); // The process result carries the FFmpeg diagnostic for a broken pipe.
  const done = new Promise<void>((resolve, reject) => {
    child.once("error", (error: NodeJS.ErrnoException) => {
      reject(error.code === "ENOENT" ? new Error(`${tool} is missing from PATH`) : error);
    });
    child.once("close", (code, exitSignal) => {
      if (code === 0) resolve();
      else reject(new Error(`${tool} exited (${code ?? exitSignal}): ${stderr.trim() || "no diagnostic"}`));
    });
  });
  void done.catch(() => {}); // A child may fail before its output reader reaches EOF.
  return { child, done, input, output };
}

export const FFMPEG = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y"];
export const pcm = (rate: number) => ["-c:a", "pcm_s16le", "-ac", "1", "-ar", String(rate), "-f", "s16le"];
export const VIDEO = [
  "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency", "-pix_fmt", "yuv420p",
  "-profile:v", "main", "-level:v", "4.2", "-b:v", "3500k", "-maxrate", "4500k", "-bufsize", "4500k",
  "-g", String(25 * SEGMENT_SECONDS), "-sc_threshold", "0",
];
export const ORIGINAL_AUDIO = ["-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "128k"];

export async function collect(process: Process, limit = 8 * 1024 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.output as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) {
      process.child.kill();
      throw new Error("FFmpeg output exceeded the expected size");
    }
    chunks.push(chunk);
  }
  await process.done;
  return Buffer.concat(chunks, size);
}

export async function writePcm(process: Process, data: Buffer) {
  await new Promise<void>((resolve, reject) => {
    process.input.write(data, (error) => error ? reject(error) : resolve());
  });
}

export function segmentArgs(list: string, path: string) {
  return [
    "-f", "segment", "-segment_time", String(SEGMENT_SECONDS),
    "-segment_format", "mpegts", "-segment_format_options", "mpegts_copyts=1",
    "-segment_list_type", "csv", "-segment_list", list, path,
  ];
}

export async function readSegments(stream: Readable, onSegment: (segment: Segment) => void) {
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
    // The segment muxer lists basenames, which we generate without CSV metacharacters.
    const [uri, first, last] = line.split(",");
    const start = Number(first);
    const end = Number(last);
    if (!uri || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      throw new Error(`Invalid segment from FFmpeg: ${line}`);
    }
    onSegment({ uri, start, end });
  }
}

export function audioEncoder(path: string, signal: AbortSignal): Process {
  return start("ffmpeg", [
    ...FFMPEG, "-f", "s16le", "-ar", String(AUDIO_RATE), "-ac", "1", "-i", "pipe:0",
    "-c:a", "aac", "-b:a", "96k", "-avoid_negative_ts", "make_zero",
    ...segmentArgs("pipe:1", path),
  ], signal);
}

export async function decodeDub(bytes: Buffer, signal: AbortSignal): Promise<Buffer> {
  const process = start("ffmpeg", [...FFMPEG, "-i", "pipe:0", ...pcm(AUDIO_RATE), "pipe:1"], signal);
  process.input.end(bytes);
  return collect(process);
}

export async function extendLastSegment(work: string, original: Segment, until: number, signal: AbortSignal) {
  const tail = Math.ceil((until - original.end) * 25) / 25;
  const encode = start("ffmpeg", [
    ...FFMPEG, "-i", join(work, original.uri), "-map", "0:v:0", "-map", "0:a:0",
    "-vf", `setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${tail}`,
    "-af", "asetpts=PTS-STARTPTS,apad", ...VIDEO, ...ORIGINAL_AUDIO,
    "-t", (original.end - original.start + tail).toFixed(3),
    "-avoid_negative_ts", "disabled", ...segmentArgs("pipe:1", join(work, "tail-local-%09d.ts")),
  ], signal);
  const parts: Segment[] = [];
  await Promise.all([encode.done, readSegments(encode.output, (segment) => parts.push(segment))]);
  const shifted: Segment[] = [];
  for (const [i, part] of parts.entries()) {
    const uri = `tail-${i}.ts`;
    const remux = start("ffmpeg", [
      ...FFMPEG, "-copyts", "-i", join(work, part.uri), "-map", "0", "-c", "copy",
      "-avoid_negative_ts", "disabled", "-output_ts_offset", String(original.start), "-mpegts_copyts", "1",
      "-f", "mpegts", join(work, uri),
    ], signal);
    await remux.done;
    shifted.push({ uri, start: original.start + part.start, end: original.start + part.end });
  }
  if (!shifted.length || shifted.at(-1)!.end + 0.001 < until) throw new Error("Could not extend the video through the final dub");
  return shifted;
}

export interface Probe {
  format: { duration?: string };
  streams: { codec_type: string; duration?: string }[];
}

export async function probe(input: string, signal: AbortSignal): Promise<Probe> {
  const data = await collect(start("ffprobe", [
    "-v", "error", "-show_entries", "format=duration:stream=codec_type,duration", "-of", "json", "-i", input,
  ], signal));
  return JSON.parse(data.toString()) as Probe;
}
