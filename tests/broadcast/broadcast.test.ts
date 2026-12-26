import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { byCode } from "../../src/core/languages";
import { masterPlaylist, mediaPlaylist, webVtt } from "../../tools/broadcast/hls";
import { LineSplitter, splitLines } from "../../tools/broadcast/lines";
import { extendLastSegment } from "../../tools/broadcast/media";
import { mixBed, placeDub } from "../../tools/broadcast/placement";

function pcm(ms: number, type: "silence" | "speech" | "noise" = "silence") {
  const data = Buffer.alloc(ms * 32);
  for (let i = 0; i < data.length / 2; i++) {
    const sample = type === "speech" ? Math.sin(i * 0.13) * 6500 : type === "noise" ? (i % 31 - 15) * 24 : 0;
    data.writeInt16LE(Math.round(sample), i * 2);
  }
  return data;
}

describe("commentary line splitting", () => {
  it("ignores noise, keeps short pauses in a line, and releases after a half-second pause", () => {
    const data = Buffer.concat([
      pcm(400, "noise"), pcm(360, "speech"), pcm(300, "noise"), pcm(400, "speech"),
      pcm(520, "noise"), pcm(380, "speech"), pcm(140),
    ]);
    const lines = splitLines(data);
    expect(lines.map(({ startMs, endMs }) => [startMs, endMs])).toEqual([[300, 1560], [1880, 2460]]);
    expect(lines[0].pcm.length).toBe((1560 - 300) * 32);

    const streaming = new LineSplitter();
    const chunks = [];
    for (let i = 0; i < data.length; i += 2137) chunks.push(...streaming.push(data.subarray(i, i + 2137)));
    expect([...chunks, ...streaming.finish()]).toEqual(lines);
    expect(splitLines(pcm(2000, "noise"))).toEqual([]);
  });

  it("forces a long line at a quiet point near 12 seconds without losing speech", () => {
    const lines = splitLines(Buffer.concat([pcm(10_900, "speech"), pcm(100), pcm(2500, "speech")]));
    expect(lines).toHaveLength(2);
    expect(lines[0].endMs).toBeGreaterThanOrEqual(10_900);
    expect(lines[0].endMs).toBeLessThanOrEqual(11_000);
    expect(lines[1].startMs).toEqual(lines[0].endMs);
    expect(lines[1].endMs).toEqual(13_500);
  });
});

describe("dub placement", () => {
  it("delays overlapping and late dubs without trimming either clip", () => {
    const first = placeDub(100, 300, 0);
    const second = placeDub(320, 200, first.end);
    expect(first).toEqual({ start: 100, end: 400, drift: 0 });
    expect(second).toEqual({ start: 400, end: 600, drift: 80 });
    expect(placeDub(370, 200, second.end, 700)).toEqual({ start: 700, end: 900, drift: 330 });
  });

  it("ducks only underneath the dub and handles a dub spanning two segments", () => {
    const bed = Buffer.alloc(4000);
    const dub = Buffer.alloc(2400);
    for (let i = 0; i < bed.length; i += 2) bed.writeInt16LE(1000, i);
    const output = mixBed(1000, bed, [{ start: 800, end: 2000, pcm: dub }]);
    expect(output.readInt16LE(800)).toBe(220);
    expect(output.readInt16LE(2000)).toBe(1000);
    expect(bed.readInt16LE(800)).toBe(1000);
  });
});

describe("HLS listings", () => {
  it("lists original audio, voiced alternatives and caption-only languages with native names", () => {
    const master = masterPlaylist(byCode("en-IN"), [byCode("hi-IN")], [byCode("hi-IN"), byCode("ur-IN")], true);
    expect(master).toContain('TYPE=AUDIO,GROUP-ID="audio",NAME="English (Original)",LANGUAGE="en-IN",DEFAULT=YES,AUTOSELECT=YES');
    expect(master).toContain('TYPE=AUDIO,GROUP-ID="audio",NAME="हिन्दी [FAKE]",LANGUAGE="hi-IN",DEFAULT=NO,AUTOSELECT=YES,URI="audio-hi-IN.m3u8"');
    expect(master).toContain('TYPE=SUBTITLES,GROUP-ID="subs",NAME="اردو [FAKE]",LANGUAGE="ur-IN",DEFAULT=NO,AUTOSELECT=YES,FORCED=NO');
    expect(master).not.toContain("audio-ur-IN");
    expect(master).toContain('AUDIO="audio",SUBTITLES="subs"');
  });

  it("retains complete crossing cues and marks a finished playlist", () => {
    const segment = { uri: "part.vtt", start: 2, end: 4 };
    expect(mediaPlaylist([segment], 17, true)).toContain("#EXT-X-MEDIA-SEQUENCE:17\n#EXTINF:2.000000,\npart.vtt\n#EXT-X-ENDLIST");
    const vtt = webVtt(segment, [
      { startMs: 1450, endMs: 2350, text: "A < B & C" },
      { startMs: 4100, endMs: 4900, text: "Later" },
    ]);
    expect(vtt).toContain("X-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:0");
    expect(vtt).toContain("00:00:01.450 --> 00:00:02.350\nA &lt; B &amp; C");
    expect(vtt).not.toContain("Later");
  });
});

function run(file: string, args: string[], signal?: AbortSignal, observe?: (interrupt: () => void) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { stdio: ["ignore", "pipe", "pipe"], signal });
    observe?.(() => child.kill("SIGINT"));
    let out = "";
    let err = "";
    child.stdout.setEncoding("utf8").on("data", (data: string) => { out += data; });
    child.stderr.setEncoding("utf8").on("data", (data: string) => { err += data; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(`${file} failed (${code}): ${err}`));
    });
  });
}

const speech = "0.2*sin(2*PI*440*t)*lt(mod(t\\,1.5)\\,0.65)";

async function testVideo(file: string, seconds: string, expression = speech) {
  await run("ffmpeg", [
    "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", `testsrc2=s=160x90:r=25:d=${seconds}`,
    "-f", "lavfi", "-i", `aevalsrc=${expression}:s=48000:d=${seconds}`,
    "-c:v", "libx264", "-c:a", "aac", file,
  ]);
}

const duration = (list: string) => [...list.matchAll(/^#EXTINF:([\d.]+)/gm)].reduce((sum, match) => sum + Number(match[1]), 0);
const directory = () => mkdtemp(join(import.meta.dirname, ".broadcast-test-"));

it("extends the final video segment through a late dub on the same timestamp clock", async () => {
  const root = await directory();
  try {
    const input = join(root, "match.mp4");
    const original = { uri: "last.ts", start: 4, end: 4.4 };
    await testVideo(input, "0.4");
    await run("ffmpeg", ["-v", "error", "-i", input, "-c", "copy", "-output_ts_offset", "4",
      "-mpegts_copyts", "1", join(root, original.uri)]);
    const parts = await extendLastSegment(root, original, 6.6, new AbortController().signal);
    expect(parts.map(({ start, end }) => [start, end])).toEqual([[4, 6], [6, 6.6]]);
    for (const part of parts) {
      const result = await run("ffprobe", ["-v", "error", "-show_entries", "stream=start_time", "-select_streams", "v:0",
        "-of", "csv=p=0", join(root, part.uri)]);
      expect(Math.abs(Number(result.trim().split(/[,\n]/)[0]) - part.start)).toBeLessThan(1 / 25);
    }
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

it("packages a real video with playable alternate audio and captions using the fake engine", async () => {
  const root = await directory();
  try {
    const input = join(root, "match.mp4");
    const out = join(root, "out");
    const commentary = join(root, "commentary.wav");
    const ambience = join(root, "ambience.wav");
    await Promise.all([
      testVideo(input, "4.4", "0"),
      run("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `aevalsrc=${speech}:s=16000:d=4.4`, commentary]),
      run("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "anoisesrc=r=48000:d=3:a=0.02:seed=1", ambience]),
    ]);
    await run(process.execPath, ["--import", "tsx", "tools/broadcast/index.ts",
      "--input", input, "--out", out, "--source", "en-IN", "--langs", "hi-IN,ta-IN,ur-IN",
      "--commentary", commentary, "--ambience", ambience, "--engine", "fake"]);
    const json = await run("ffprobe", [
      "-v", "error", "-allowed_extensions", "ALL", "-show_streams", "-show_format", "-of", "json", join(out, "master.m3u8"),
    ]);
    const probe = JSON.parse(json) as {
      streams: { codec_type: string; tags?: { language?: string } }[];
      format: { duration: string };
    };
    const languages = (type: string) => probe.streams.filter((s) => s.codec_type === type).map((s) => s.tags?.language).sort();
    expect(languages("audio")).toEqual(["en-IN", "hi-IN", "ta-IN"]);
    expect(languages("subtitle")).toEqual(["hi-IN", "ta-IN", "ur-IN"]);
    expect(probe.streams.some((stream) => stream.codec_type === "video")).toBe(true);
    const video = duration(await readFile(join(out, "video.m3u8"), "utf8"));
    expect(Math.abs(Number(probe.format.duration) - 4.4)).toBeLessThan(2);
    await Promise.all(["audio-hi-IN", "audio-ta-IN", "subs-hi-IN", "subs-ta-IN", "subs-ur-IN"].map(async (file) => {
      const path = join(out, file + ".m3u8");
      const list = await readFile(path, "utf8");
      expect(Math.abs(duration(list) - video)).toBeLessThan(2);
      expect(list).toContain("#EXT-X-ENDLIST");
      const seconds = await run("ffprobe", ["-v", "error", "-allowed_extensions", "ALL",
        "-show_entries", "format=duration", "-of", "csv=p=0", path]);
      expect(Math.abs(Number(seconds.trim()) - video)).toBeLessThan(2);
    }));
    expect(await readFile(join(out, "subs-hi-IN-0.vtt"), "utf8")).toContain("[FAKE]");
    const report = JSON.parse(await readFile(join(out, "report.json"), "utf8"));
    expect(report).toMatchObject({ lines: 3, fake: true, rupees: 0, unairedDubs: 0, languages: { "ur-IN": { aired: 3 } } });
  } finally {
    await rm(root, { force: true, recursive: true });
  }
}, 15_000);

it("publishes from a paced file before EOF, then finalizes a rolling live window", async () => {
  const root = await directory();
  const controller = new AbortController();
  try {
    const input = join(root, "match.mp4");
    const out = join(root, "out");
    await testVideo(input, "14.4");
    const started = performance.now();
    let completed = false;
    const running = run(process.execPath, ["--import", "tsx", "tools/broadcast/index.ts",
      "--input", input, "--out", out, "--source", "en-IN", "--langs", "hi-IN,ur-IN",
      "--live", "--hold", "0.5", "--engine", "fake"], controller.signal).finally(() => { completed = true; });
    void running.catch(() => {});
    let first = "";
    while (!first && !completed && performance.now() - started < 7000) {
      first = await readFile(join(out, "video.m3u8"), "utf8").catch(() => "");
      if (!first) await delay(40);
    }
    if (completed) await running;
    expect(first).toContain("#EXTINF:");
    expect(first).not.toContain("#EXT-X-ENDLIST");
    await running;
    expect(performance.now() - started).toBeGreaterThan(14_000);
    const final = await readFile(join(out, "video.m3u8"), "utf8");
    expect(final).toContain("#EXT-X-MEDIA-SEQUENCE:2");
    expect(final.match(/^#EXTINF:/gm)).toHaveLength(6);
    expect(final).toContain("#EXT-X-ENDLIST");
  } finally {
    controller.abort();
    await rm(root, { force: true, recursive: true });
  }
}, 24_000);

it("flushes playlists and writes a report after interrupting live capture", async () => {
  const root = await directory();
  const controller = new AbortController();
  try {
    const input = join(root, "match.mp4");
    const out = join(root, "out");
    await testVideo(input, "9");
    let interrupt: (() => void) | undefined;
    const running = run(process.execPath, ["--import", "tsx", "tools/broadcast/index.ts",
      "--input", input, "--out", out, "--source", "en-IN", "--langs", "hi-IN",
      "--live", "--hold", "0.1", "--engine", "fake"], controller.signal, (stop) => { interrupt = stop; });
    void running.catch(() => {});
    const deadline = performance.now() + 7500;
    while (performance.now() < deadline) {
      if (await readFile(join(out, "master.m3u8"), "utf8").catch(() => "")) break;
      await delay(40);
    }
    expect(await readFile(join(out, "video.m3u8"), "utf8")).not.toContain("#EXT-X-ENDLIST");
    interrupt?.();
    await running;
    expect(await readFile(join(out, "video.m3u8"), "utf8")).toContain("#EXT-X-ENDLIST");
    expect(await readFile(join(out, "report.json"), "utf8")).toContain('"live": true');
  } finally {
    controller.abort();
    await rm(root, { force: true, recursive: true });
  }
}, 13_000);
