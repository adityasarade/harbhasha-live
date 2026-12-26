import { UsualVoice, type Manner } from "../../src/core/manner";
import { SpeakerBook, turnsIn } from "../../src/core/speakers";
import type { Speaker } from "../../src/core/types";
import { voiceprint } from "../../src/core/voiceprint";

const SAMPLE_RATE = 16_000;
const FRAME_SAMPLES = SAMPLE_RATE / 50;
const FRAME_BYTES = FRAME_SAMPLES * 2;
const RELEASE_FRAMES = 25;
const PREROLL_FRAMES = 5;
/** Eight seconds, as in the web app. A longer line cannot be heard, voiced and aired inside the 12 second hold. */
const MAX_FRAMES = 400;
const CUT_SEARCH_FRAMES = 150;

export interface SpeechLine {
  startMs: number;
  endMs: number;
  pcm: Buffer;
  speaker?: Speaker;
  /** How much louder than this person's usual, in dB. */
  voiceDb?: number;
  /** How it was said, for the dub to follow. */
  manner?: Manner;
}

/** Works out who said each line, and cuts one in two when a man and a woman share it. Call it in the order lines were said. */
export class Crew {
  readonly book: SpeakerBook;
  private usual = new Map<number, UsualVoice>();

  constructor(private readonly size = 0) {
    this.book = new SpeakerBook(size);
  }

  sort(line: SpeechLine): SpeechLine[] {
    const samples = Float32Array.from({ length: line.pcm.length >> 1 }, (_, i) => line.pcm.readInt16LE(i * 2) / 32768);
    const cuts = this.book.mixed && this.size !== 1 ? turnsIn(samples) : [];
    return [0, ...cuts].map((from, i) => {
      const to = cuts[i] ?? samples.length;
      const person = this.book.hear(voiceprint(samples.subarray(from, to)));
      const usual = this.usual.get(person?.id ?? 0) ?? new UsualVoice();
      this.usual.set(person?.id ?? 0, usual);
      const pcm = line.pcm.subarray(from * 2, to * 2);
      return {
        startMs: line.startMs + (from * 1000) / SAMPLE_RATE, endMs: line.startMs + (to * 1000) / SAMPLE_RATE, pcm,
        ...usual.hear(samples.subarray(from, to)), speaker: person ? this.book.role(person.id) : undefined,
      };
    });
  }
}

interface Frame {
  firstSample: number;
  pcm: Buffer;
  rms: number;
}

export class LineSplitter {
  private remainder = Buffer.alloc(0);
  private nextSample = 0;
  private floor = 0.003;
  private preroll: Frame[] = [];
  private active: Frame[] = [];
  private quiet = 0;

  push(chunk: Buffer): SpeechLine[] {
    const pcm = Buffer.concat([this.remainder, chunk]);
    const lines: SpeechLine[] = [];
    let offset = 0;
    for (; offset + FRAME_BYTES <= pcm.length; offset += FRAME_BYTES) {
      this.frame(pcm.subarray(offset, offset + FRAME_BYTES), lines);
    }
    this.remainder = Buffer.from(pcm.subarray(offset));
    return lines;
  }

  finish(): SpeechLine[] {
    const lines: SpeechLine[] = [];
    const tail = this.remainder.subarray(0, this.remainder.length & ~1);
    if (tail.length) this.frame(tail, lines);
    if (this.active.length) lines.push(this.close(this.active.length - Math.max(0, this.quiet - PREROLL_FRAMES)));
    this.remainder = Buffer.alloc(0);
    return lines;
  }

  private frame(pcm: Buffer, lines: SpeechLine[]) {
    let sum = 0;
    for (let i = 0; i < pcm.length; i += 2) {
      sum += (pcm.readInt16LE(i) / 32768) ** 2;
    }
    const samples = pcm.length / 2;
    const rms = Math.sqrt(sum / samples);
    const frame = { firstSample: this.nextSample, pcm, rms };
    this.nextSample += samples;

    const voiced = rms >= Math.max(0.012, this.floor * (this.active.length ? 2.2 : 3));
    if (!voiced) this.floor += (rms - this.floor) * (rms < this.floor ? 0.08 : 0.035);
    if (!this.active.length) {
      if (voiced) {
        this.active = [...this.preroll, frame];
        this.preroll = [];
      } else {
        this.preroll.push(frame);
        if (this.preroll.length > PREROLL_FRAMES) this.preroll.shift();
      }
      return;
    }

    this.active.push(frame);
    this.quiet = voiced ? 0 : this.quiet + 1;
    if (this.quiet >= RELEASE_FRAMES) {
      lines.push(this.close(this.active.length - this.quiet + PREROLL_FRAMES));
    } else if (this.active.length >= MAX_FRAMES) {
      let cut = this.active.length;
      let lowest = Infinity;
      for (let i = this.active.length - 1; i >= MAX_FRAMES - CUT_SEARCH_FRAMES; i--) {
        const score = this.active[i - 1].rms + this.active[i].rms;
        if (score < lowest) {
          lowest = score;
          cut = i;
        }
      }
      const rest = this.active.slice(cut);
      const quiet = Math.min(this.quiet, rest.length);
      lines.push(this.close(cut));
      if (rest.length > quiet) {
        this.active = rest;
        this.quiet = quiet;
        this.preroll = [];
      } else {
        this.preroll = rest.slice(-PREROLL_FRAMES);
      }
    }
  }

  private close(count: number): SpeechLine {
    const frames = this.active.slice(0, count);
    const pcm = Buffer.concat(frames.map((frame) => frame.pcm));
    const firstSample = frames[0].firstSample;
    this.preroll = this.active.slice(count).slice(-PREROLL_FRAMES);
    this.active = [];
    this.quiet = 0;
    return {
      startMs: firstSample * 1000 / SAMPLE_RATE,
      endMs: (firstSample + pcm.length / 2) * 1000 / SAMPLE_RATE,
      pcm,
    };
  }
}

export function splitLines(pcm: Buffer): SpeechLine[] {
  const splitter = new LineSplitter();
  return [...splitter.push(pcm), ...splitter.finish()];
}

export function rmsOf(pcm: Buffer): number {
  let sum = 0;
  for (let i = 0; i + 1 < pcm.length; i += 2) sum += (pcm.readInt16LE(i) / 32768) ** 2;
  return Math.sqrt(sum / Math.max(1, pcm.length >> 1));
}

export function wav(pcm: Buffer, sampleRate = SAMPLE_RATE): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
