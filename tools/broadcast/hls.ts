import type { Language } from "../../src/core/languages";

export const SEGMENT_SECONDS = 2;
export const LIVE_WINDOW = 6;

export interface Segment {
  uri: string;
  start: number;
  end: number;
}

export interface Cue {
  startMs: number;
  endMs: number;
  text: string;
}

export function masterPlaylist(source: Language, audio: Language[], captions: Language[], fake = false): string {
  const name = (language: Language) => language.native + (fake ? " [FAKE]" : "");
  const media = [
    `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="${source.native} (Original)",LANGUAGE="${source.code}",DEFAULT=YES,AUTOSELECT=YES`,
    ...audio.map((lang) => `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="${name(lang)}",LANGUAGE="${lang.code}",DEFAULT=NO,AUTOSELECT=YES,URI="audio-${lang.code}.m3u8"`),
    ...captions.map((lang) => `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="${name(lang)}",LANGUAGE="${lang.code}",DEFAULT=NO,AUTOSELECT=YES,FORCED=NO,URI="subs-${lang.code}.m3u8"`),
  ];
  return [
    "#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-INDEPENDENT-SEGMENTS",
    ...media,
    '#EXT-X-STREAM-INF:BANDWIDTH=5500000,CODECS="avc1.4d402a,mp4a.40.2",AUDIO="audio",SUBTITLES="subs"',
    "video.m3u8", "",
  ].join("\n");
}

export function mediaPlaylist(segments: readonly Segment[], sequence = 0, ended = false, vod = false): string {
  const lines = [
    "#EXTM3U", "#EXT-X-VERSION:3", `#EXT-X-TARGETDURATION:${SEGMENT_SECONDS}`,
    `#EXT-X-MEDIA-SEQUENCE:${sequence}`,
  ];
  if (vod) lines.push("#EXT-X-PLAYLIST-TYPE:VOD");
  for (const { uri, start, end } of segments) lines.push(`#EXTINF:${(end - start).toFixed(6)},`, uri);
  if (ended) lines.push("#EXT-X-ENDLIST");
  return [...lines, ""].join("\n");
}

function timestamp(ms: number): string {
  const rounded = Math.round(ms);
  const clock = [Math.floor(rounded / 3_600_000), Math.floor(rounded / 60_000) % 60, Math.floor(rounded / 1000) % 60];
  return `${clock.map((part) => String(part).padStart(2, "0")).join(":")}.${String(rounded % 1000).padStart(3, "0")}`;
}

export function webVtt(segment: Segment, cues: readonly Cue[]): string {
  const entries = cues.filter((cue) => cue.startMs < segment.end * 1000 && cue.endMs > segment.start * 1000)
    .map(({ startMs, endMs, text }) => {
      const payload = text.replace(/\s+/g, " ").trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return `${timestamp(startMs)} --> ${timestamp(endMs)}\n${payload}\n\n`;
    });
  return "WEBVTT\nX-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:0\n\n" + entries.join("");
}
