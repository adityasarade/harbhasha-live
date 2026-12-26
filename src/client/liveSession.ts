import { UsualVoice, type Manner } from "../core/manner";
import { SpeakerBook, turnsIn, type Person, type Sounds } from "../core/speakers";
import type { LangCode, LineEvent, LineRequest, Speaker } from "../core/types";
import { voiceprint } from "../core/voiceprint";
import { LineCutter, type CutLine } from "./lineCutter";
import { applyEvent, captionEnds, settled, type LiveLine } from "./liveLines";
import { claimAudio, MicError, openMic, type Mic, type MicFailure } from "./mic";
import { canSpeak, parseNames, voicesFor, type Settings } from "./settings";
import { DubTimeline } from "./timeline";
import { getKey } from "./ownKey";
import { TransportError, type FailureKind, type Transport } from "./transport";
import { API_SAMPLE_RATE, encodeWav, resample } from "./wav";

export type Phase = "idle" | "starting" | "live" | "draining" | "ended";
export type NoticeKind = `mic-${MicFailure}` | FailureKind;
export interface Notice {
  kind: NoticeKind;
  detail?: string;
  /** Wall-clock time after which it is worth trying again. */
  until?: number;
}

export interface Snapshot {
  phase: Phase;
  lines: readonly LiveLine[];
  notice: Notice | null;
  micOn: boolean;
  holdMs: number;
  /** Everyone heard so far in this run. */
  people: readonly Person[];
}

export interface SessionInput {
  source: LangCode | "auto";
  targets: LangCode[];
  listenTo: LangCode;
  settings: Settings;
}

interface Channel {
  gain: GainNode;
  timeline: DubTimeline;
  sources: Map<string, AudioBufferSourceNode>;
}

const HISTORY_LINES = 40;
const LINE_TIMEOUT_MS = 45_000;
/** Time allowed after the hold for stragglers, once the commentator has stopped. */
const DRAIN_LIMIT_MS = 20_000;

/**
 * One run of commentary. The audio clock is the only clock: the live picture is at `now`, the held
 * picture is at `now - hold`, and each dub is scheduled at its line's start plus the hold.
 */
export class LiveSession {
  private snapshot: Snapshot = { phase: "idle", lines: [], notice: null, micOn: false, holdMs: 12_000, people: [] };
  private readonly listeners = new Set<() => void>();
  private ctx: AudioContext | null = null;
  private mic: Mic | null = null;
  private cutter: LineCutter | null = null;
  private channels = new Map<LangCode, Channel>();
  private aborts = new Set<AbortController>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private originS = 0;
  private frozenMs = 0;
  private stoppedMs = Infinity;
  private count = 0;
  private usual = new Map<number, UsualVoice>();
  private book = new SpeakerBook();
  private run = 0;
  private live: HTMLVideoElement | null = null;
  private held: HTMLVideoElement | null = null;
  private lastSeek = new WeakMap<HTMLVideoElement, number>();
  private meterLevel = 0;
  private muted = false;

  constructor(
    private readonly transport: Transport,
    private input: SessionInput,
  ) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  getSnapshot = () => this.snapshot;

  /** Milliseconds since the clip started. Read it every frame, it does not notify. */
  nowMs = () => (this.ctx ? (this.ctx.currentTime - this.originS) * 1000 : this.frozenMs);
  /** Loudness from 0 to 1, and when the open line began. */
  meter = () => ({ level: this.meterLevel, openSinceMs: this.cutter?.openSinceMs ?? null });

  attach(live: HTMLVideoElement | null, held: HTMLVideoElement | null) {
    if (this.live !== live) this.live?.pause();
    if (this.held !== held) this.held?.pause();
    this.live = live;
    this.held = held;
    this.tick();
  }

  update(input: SessionInput) {
    this.input = input;
    this.book.expect(input.settings.crew);
    this.applyGains();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.applyGains();
  }

  dismiss() {
    this.set({ notice: null });
  }

  /** Must be called from a tap, so the browser allows sound and the microphone. */
  async start(withMic: boolean): Promise<boolean> {
    if (this.snapshot.phase === "starting" || this.snapshot.phase === "live") return false;
    this.teardown();
    const run = ++this.run;
    claimAudio(withMic ? "play-and-record" : "playback");
    const ctx = new AudioContext({ latencyHint: "interactive" });
    this.ctx = ctx;
    this.originS = ctx.currentTime;
    void ctx.resume();
    this.stoppedMs = Infinity;
    this.count = 0;
    this.usual = new Map();
    this.book = new SpeakerBook(this.input.settings.crew);
    this.set({ phase: "starting", lines: [], notice: null, micOn: false, holdMs: this.input.settings.holdMs, people: [] });

    if (withMic) {
      const cutter = new LineCutter(ctx.sampleRate);
      try {
        const mic = await openMic(
          ctx,
          (samples, at) => this.hear(cutter, samples, at),
          () => this.micLost(),
        );
        if (run !== this.run) {
          mic.close();
          return false;
        }
        this.mic = mic;
        this.cutter = cutter;
      } catch (e) {
        if (run !== this.run) return false;
        this.teardown();
        this.set({ phase: "idle", notice: { kind: `mic-${e instanceof MicError ? e.kind : "busy"}` } });
        return false;
      }
    }

    this.originS = ctx.currentTime;
    this.timer = setInterval(this.tick, 200);
    window.addEventListener("offline", this.wentOffline);
    window.addEventListener("online", this.cameOnline);
    document.addEventListener("visibilitychange", this.woke);
    this.set({ phase: "live", micOn: withMic });
    this.tick();
    return true;
  }

  /** Stops listening. The held picture carries on until everything said has been aired. */
  stop() {
    if (this.snapshot.phase === "starting") {
      this.run++;
      this.teardown();
      this.set({ phase: "idle" });
      return;
    }
    if (this.snapshot.phase !== "live") return;
    const last = this.cutter?.flush();
    if (last) this.sendCut(last);
    this.mic?.close();
    this.mic = null;
    this.cutter = null;
    this.meterLevel = 0;
    this.stoppedMs = this.nowMs();
    this.set({ phase: "draining", micOn: false });
  }

  say(text: string) {
    if (this.snapshot.phase !== "live") return;
    const at = this.nowMs();
    void this.send({ origin: "text", startMs: at, endMs: at, text });
  }

  dispose() {
    this.run++;
    this.teardown();
    this.listeners.clear();
  }

  private hear(cutter: LineCutter, samples: Float32Array, atSeconds: number) {
    let sum = 0;
    for (const s of samples) sum += s * s;
    const db = 20 * Math.log10(Math.sqrt(sum / samples.length) + 1e-6);
    this.meterLevel = Math.max(0, Math.min(1, (db + 55) / 45));
    if (this.snapshot.phase !== "live") return;
    for (const line of cutter.push(samples, (atSeconds - this.originS) * 1000)) this.sendCut(line);
  }

  private sendCut(line: CutLine) {
    const samples = resample(line.samples, this.ctx!.sampleRate, API_SAMPLE_RATE);
    // A handover with no pause leaves two people in one line. Give each their own.
    const cuts = this.book.mixed && this.input.settings.crew !== 1 ? turnsIn(samples) : [];
    const at = (i: number) => line.startMs + (i / API_SAMPLE_RATE) * 1000;
    [0, ...cuts].forEach((from, i) => {
      const to = cuts[i] ?? samples.length;
      void this.sendTurn(samples.slice(from, to), at(from), at(to));
    });
  }

  private sendTurn(samples: Float32Array, startMs: number, endMs: number) {
    const heard = this.book.hear(voiceprint(samples));
    // Loud or high means for this person, so each has their own usual voice.
    const usual = this.usual.get(heard?.id ?? 0) ?? new UsualVoice();
    this.usual.set(heard?.id ?? 0, usual);
    const said = usual.hear(samples);
    this.set({ people: this.book.list.map((p) => ({ ...p })) });
    return this.send({
      origin: "voice", startMs, endMs, audio: encodeWav(samples, API_SAMPLE_RATE), ...said,
      ...(heard ? { person: heard.id, speaker: this.book.role(heard.id) } : {}),
    });
  }

  /** The crew's correction: from the next line, this person is dubbed by a man or by a woman. */
  setPerson(id: number, sounds: Sounds) {
    this.book.set(id, sounds);
    this.set({ people: this.book.list.map((p) => ({ ...p })) });
  }

  private async send(l: Pick<LiveLine, "origin" | "startMs" | "endMs" | "person"> & { audio?: Uint8Array; text?: string; voiceDb?: number; manner?: Manner; speaker?: Speaker }) {
    const { source, targets, settings } = this.input;
    const run = this.run;
    const order = ++this.count;
    const id = `r${run}-${order}`;
    const context = this.snapshot.lines.flatMap((x) => (x.heard ? [x.heard] : [])).slice(-3);
    const names = parseNames(settings.names);
    const req: LineRequest = {
      id,
      ...(l.audio ? { audio: l.audio, sourceMs: Math.round(l.endMs - l.startMs) } : { text: l.text }),
      ...(l.voiceDb === undefined ? {} : { voiceDb: l.voiceDb }),
      ...(l.manner && settings.follow ? { manner: l.manner } : {}),
      source,
      targets,
      domain: settings.domain,
      ...(l.speaker ? { speaker: l.speaker } : {}),
      voices: voicesFor(targets, settings, l.person),
      speak: targets.some((t) => canSpeak(t, settings)),
      ...(names.length ? { names } : {}),
      ...(context.length ? { context } : {}),
    };
    this.set({
      lines: [
        ...this.snapshot.lines,
        { id, origin: l.origin, startMs: l.startMs, endMs: l.endMs, ...(l.person ? { person: l.person } : {}), targets, results: {}, errors: [] },
      ],
    });

    const abort = new AbortController();
    this.aborts.add(abort);
    const timeout = setTimeout(() => abort.abort("timeout"), LINE_TIMEOUT_MS);
    try {
      for await (const ev of this.transport.sendLine(req, abort.signal)) {
        if (run !== this.run) return;
        this.patch(id, (line) => applyEvent(line, ev, this.nowMs()));
        if (ev.type === "error" && ev.account) this.accountTrouble(ev.account);
        if (ev.type === "audio") await this.schedule(id, order, ev.lang, ev.base64);
      }
      this.patch(id, (line) => (settled(line) ? line : { ...line, failed: "The reply was cut short." }));
      if (this.snapshot.notice && ["network", "server", "rate"].includes(this.snapshot.notice.kind)) this.dismiss();
    } catch (e) {
      if (run !== this.run) return;
      this.fail(id, e, abort.signal.aborted);
    } finally {
      clearTimeout(timeout);
      this.aborts.delete(abort);
    }
  }

  /** Sarvam turned the account down, so no later line can work either. */
  private accountTrouble(account: NonNullable<Extract<LineEvent, { type: "error" }>["account"]>) {
    this.stop();
    this.set({ notice: { kind: getKey() ? (account === "auth" ? "key-refused" : "key-empty") : "budget" } });
  }

  private fail(id: string, e: unknown, timedOut: boolean) {
    const err = e instanceof TransportError ? e : new TransportError(timedOut ? "network" : "server", "");
    const why: Record<FailureKind, string> = {
      rate: "Skipped. Too many lines at once.",
      budget: "Skipped. Today's budget is used up.",
      offline: "Not sent. You were offline.",
      network: timedOut ? "No reply in 45 seconds." : "The connection dropped.",
      server: "The server could not handle this line.",
      refused: "The server refused this line.",
      "key-refused": "Your key was not accepted.",
      "key-empty": "Your Sarvam account is out of credits.",
    };
    this.patch(id, (line) => ({ ...line, failed: err.message ? `${why[err.kind]} ${err.message}` : why[err.kind] }));
    this.set({
      notice: { kind: err.kind, detail: err.message, until: err.kind === "rate" ? Date.now() + (err.retryMs ?? 20_000) : undefined },
    });
    if (["budget", "key-refused", "key-empty"].includes(err.kind)) this.stop();
  }

  private channel(lang: LangCode): Channel {
    let ch = this.channels.get(lang);
    if (!ch) {
      const gain = this.ctx!.createGain();
      gain.gain.value = 0;
      gain.connect(this.ctx!.destination);
      ch = { gain, timeline: new DubTimeline(), sources: new Map() };
      this.channels.set(lang, ch);
      this.applyGains();
    }
    return ch;
  }

  /** Every live language is scheduled, and only the chosen one is loud. That makes switching instant. */
  private async schedule(id: string, order: number, lang: LangCode, base64: string) {
    const ctx = this.ctx;
    if (!ctx) return;
    let buffer: AudioBuffer;
    try {
      buffer = await ctx.decodeAudioData(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer);
    } catch {
      const error = { stage: "play", message: "This browser could not play the voice." };
      this.patch(id, (line) => ({ ...line, results: { ...line.results, [lang]: { ...line.results[lang], error } } }));
      return;
    }
    if (ctx !== this.ctx) return;
    const line = this.snapshot.lines.find((l) => l.id === id);
    if (!line) return;
    const ch = this.channel(lang);
    const dub = { id, order, dueMs: line.startMs + this.snapshot.holdMs, durationMs: buffer.duration * 1000 };
    const placements = ch.timeline.add(dub, this.nowMs(), 30);
    if (!placements) {
      this.patch(id, (l) => ({ ...l, results: { ...l.results, [lang]: { ...l.results[lang], missed: true } } }));
      return;
    }
    for (const p of placements) {
      const previous = ch.sources.get(p.id);
      const nextBuffer = p.id === id ? buffer : previous?.buffer;
      if (!nextBuffer) continue;
      if (previous) this.release(previous, true);
      const source = ctx.createBufferSource();
      source.buffer = nextBuffer;
      source.connect(ch.gain);
      ch.sources.set(p.id, source);
      source.onended = () => {
        if (ch.sources.get(p.id) !== source) return;
        this.release(source);
        ch.sources.delete(p.id);
      };
      source.start(this.originS + p.startMs / 1000);
      const play = { startMs: p.startMs, endMs: p.endMs, lateMs: p.lateMs };
      this.patch(p.id, (l) => ({ ...l, results: { ...l.results, [lang]: { ...l.results[lang], play } } }));
    }
  }

  private release(source: AudioBufferSourceNode, stop = false) {
    source.onended = null;
    if (stop) source.stop();
    source.disconnect();
  }

  private applyGains() {
    if (!this.ctx) return;
    for (const [lang, ch] of this.channels) {
      const on = !this.muted && lang === this.input.listenTo;
      ch.gain.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.015);
    }
  }

  private tick = () => {
    const { phase, holdMs, lines } = this.snapshot;
    if (phase !== "live" && phase !== "draining") return;
    const now = this.nowMs();
    const running = this.ctx?.state === "running";
    this.follow(this.live, Math.min(now, this.stoppedMs), running && phase === "live");
    this.follow(this.held, now - holdMs, running && now >= holdMs && now < this.stoppedMs + holdMs);

    for (const ch of this.channels.values()) ch.timeline.prune(now);
    const firstRecent = lines.length - HISTORY_LINES;
    if (firstRecent > 0) {
      const kept = lines.filter((line, i) => (
        i >= firstRecent || !settled(line) || line.endMs + holdMs + 4_000 > now ||
        Object.values(line.results).some((r) => !r.missed && captionEnds(line, r, holdMs) > now)
      ));
      if (kept.length < lines.length) this.set({ lines: kept });
    }

    if (phase !== "draining") return;
    const lastDub = Math.max(0, ...[...this.channels.values()].map((c) => c.timeline.endMs));
    const aired = now >= Math.max(this.stoppedMs + holdMs, lastDub + 500) && lines.every(settled);
    if (aired || now >= Math.max(this.stoppedMs + holdMs + DRAIN_LIMIT_MS, lastDub)) {
      this.teardown();
      this.set({ phase: "ended" });
    }
  };

  /** Keeps a looping picture on the session clock: small drift by speed, large drift by a jump. */
  private follow(video: HTMLVideoElement | null, atMs: number, play: boolean) {
    if (!video) return;
    if (!play) {
      if (!video.paused) video.pause();
      return;
    }
    const length = video.duration;
    if (!length || !Number.isFinite(length)) return;
    if (video.paused) void video.play().catch(() => {});
    const want = (Math.max(0, atMs) / 1000) % length;
    let ahead = video.currentTime - want;
    if (Math.abs(ahead) > length / 2) ahead -= Math.sign(ahead) * length;
    if (Math.abs(ahead) > 0.35) {
      const wall = performance.now();
      if (video.seeking || video.readyState < 1 || wall - (this.lastSeek.get(video) ?? -1e9) < 1500) return;
      this.lastSeek.set(video, wall);
      video.playbackRate = 1;
      video.currentTime = want;
    } else {
      video.playbackRate = Math.abs(ahead) > 0.04 ? 1 - Math.max(-0.1, Math.min(0.1, ahead)) : 1;
    }
  }

  private micLost() {
    if (this.snapshot.phase !== "live") return;
    this.stop();
    this.set({ notice: { kind: "mic-busy" } });
  }

  private wentOffline = () => this.set({ notice: { kind: "offline" } });
  private cameOnline = () => {
    if (this.snapshot.notice?.kind === "offline") this.dismiss();
  };
  private woke = () => {
    if (document.visibilityState === "visible") void this.ctx?.resume();
  };

  private patch(id: string, change: (line: LiveLine) => LiveLine) {
    this.set({ lines: this.snapshot.lines.map((l) => (l.id === id ? change(l) : l)) });
  }

  private set(next: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...next };
    this.listeners.forEach((fn) => fn());
  }

  private teardown() {
    this.frozenMs = this.ctx ? this.nowMs() : this.frozenMs;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    window.removeEventListener("offline", this.wentOffline);
    window.removeEventListener("online", this.cameOnline);
    document.removeEventListener("visibilitychange", this.woke);
    this.mic?.close();
    this.mic = null;
    this.cutter = null;
    this.meterLevel = 0;
    this.aborts.forEach((a) => a.abort());
    this.aborts.clear();
    for (const ch of this.channels.values()) {
      for (const source of ch.sources.values()) this.release(source, true);
      ch.sources.clear();
      ch.gain.disconnect();
    }
    this.channels.clear();
    this.live?.pause();
    this.held?.pause();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
