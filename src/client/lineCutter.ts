import { concat } from "./wav";

/**
 * Cuts a running microphone signal into commentary lines.
 *
 * The noise floor is the quietest moment of the last few seconds. Speech always dips between
 * syllables, so the floor follows the crowd and not the commentator.
 */

export interface CutLine {
  startMs: number;
  endMs: number;
  samples: Float32Array;
}

export interface CutterOptions {
  /** Silence that ends a line. */
  closeMs: number;
  /** Longest line. A longer one is cut at its quietest recent moment. */
  maxMs: number;
  /** How far back from `maxMs` to look for that quiet moment. */
  searchMs: number;
  /** Shorter bursts of sound are coughs and bat taps, not lines. */
  minVoicedMs: number;
}

const DEFAULTS: CutterOptions = { closeMs: 500, maxMs: 12_000, searchMs: 3_000, minVoicedMs: 240 };

const FRAME_MS = 20;
const PRE_ROLL = 12;
const TAIL = 10;
const START_FRAMES = 3;
const LEARN_FRAMES = 25;
const FLOOR_FRAMES = 4_000 / FRAME_MS;

interface Frame {
  samples: Float32Array;
  level: number;
  voiced: boolean;
}

export class LineCutter {
  private readonly opts: CutterOptions;
  private readonly frameSize: number;
  private rest = new Float32Array(0);
  private restAtMs = 0;
  private history: number[] = [];
  private smooth: number[] = [];
  private preRoll: Frame[] = [];
  private line: Frame[] | null = null;
  private lineStartMs = 0;
  private loudRun = 0;
  private quietRun = 0;

  constructor(private readonly sampleRate: number, opts: Partial<CutterOptions> = {}) {
    this.opts = { ...DEFAULTS, ...opts };
    this.frameSize = Math.round((sampleRate * FRAME_MS) / 1000);
  }

  /** When the open line started, or null between lines. */
  get openSinceMs(): number | null {
    return this.line ? this.lineStartMs : null;
  }

  get floor(): number {
    const lowest = this.history.length ? Math.min(...this.history) : 0;
    return Math.min(0.08, Math.max(0.0001, lowest));
  }

  /** `atMs` is when the first of these samples was recorded. Returns lines that just closed. */
  push(samples: Float32Array, atMs: number): CutLine[] {
    const out: CutLine[] = [];
    if (!this.rest.length) this.restAtMs = atMs;
    const all = this.rest.length ? concat([this.rest, samples]) : samples;
    let at = 0;
    while (at + this.frameSize <= all.length) {
      const closed = this.frame(all.slice(at, at + this.frameSize), this.restAtMs);
      if (closed) out.push(closed);
      at += this.frameSize;
      this.restAtMs += FRAME_MS;
    }
    this.rest = all.slice(at);
    return out;
  }

  /** Closes whatever is open, when the commentator stops. */
  flush(): CutLine | null {
    const line = this.line;
    this.line = null;
    return line ? this.finish(line, this.lineStartMs) : null;
  }

  private frame(samples: Float32Array, atMs: number): CutLine | null {
    let sum = 0;
    for (const s of samples) sum += s * s;
    const level = Math.sqrt(sum / samples.length);

    this.smooth.push(level);
    if (this.smooth.length > 3) this.smooth.shift();
    this.history.push(this.smooth.reduce((a, b) => a + b, 0) / this.smooth.length);
    if (this.history.length > FLOOR_FRAMES) this.history.shift();

    const floor = this.floor;
    const loud = level > Math.max(0.006, floor * 3);
    const audible = level > Math.max(0.004, floor * 2);
    const frame: Frame = { samples, level, voiced: this.line ? audible : loud };

    if (!this.line) {
      this.preRoll.push(frame);
      // Learn the room for half a second first. Nothing said in it is lost, it stays in the pre-roll.
      const learning = this.history.length < LEARN_FRAMES;
      while (this.preRoll.length > PRE_ROLL && (this.preRoll.length > LEARN_FRAMES || !(learning || this.earlySound()))) {
        this.preRoll.shift();
      }
      this.loudRun = loud ? this.loudRun + 1 : 0;
      if (!learning && this.loudRun >= START_FRAMES) {
        this.line = this.preRoll;
        this.lineStartMs = atMs - (this.preRoll.length - 1) * FRAME_MS;
        this.preRoll = [];
        this.loudRun = 0;
        this.quietRun = 0;
      }
      return null;
    }

    this.line.push(frame);
    this.quietRun = audible ? 0 : this.quietRun + 1;

    if (this.quietRun * FRAME_MS >= this.opts.closeMs) {
      const spoken = this.line.slice(0, this.line.length - this.quietRun + TAIL);
      this.preRoll = this.line.slice(-PRE_ROLL);
      this.line = null;
      return this.finish(spoken, this.lineStartMs);
    }

    if (this.line.length * FRAME_MS >= this.opts.maxMs) {
      const cut = this.quietestFrame(this.line);
      const head = this.line.slice(0, cut);
      const startMs = this.lineStartMs;
      this.line = this.line.slice(cut);
      this.lineStartMs = startMs + cut * FRAME_MS;
      this.quietRun = Math.min(this.quietRun, this.line.length);
      return this.finish(head, startMs);
    }
    return null;
  }

  /** A first word that has not yet run long enough to open a line. */
  private earlySound(): boolean {
    return this.preRoll.slice(0, -PRE_ROLL).some((f) => f.voiced);
  }

  private quietestFrame(line: Frame[]): number {
    const from = Math.max(1, line.length - Math.round(this.opts.searchMs / FRAME_MS));
    let best = from;
    let lowest = Infinity;
    for (let i = from; i < line.length - 2; i++) {
      const around = line[i - 1].level + line[i].level + line[i + 1].level;
      if (around < lowest) {
        lowest = around;
        best = i;
      }
    }
    return best;
  }

  private finish(frames: Frame[], startMs: number): CutLine | null {
    const voicedMs = frames.filter((f) => f.voiced).length * FRAME_MS;
    if (voicedMs < this.opts.minVoicedMs) return null;
    return { startMs, endMs: startMs + frames.length * FRAME_MS, samples: concat(frames.map((f) => f.samples)) };
  }
}
