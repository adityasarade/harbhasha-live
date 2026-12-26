import type { LangCode } from "../core/types";
import { claimAudio } from "./mic";
import { hasCrowdSound, planTrack, type Show } from "./show";

type Plan = ReturnType<typeof planTrack>;

/** Plays the chosen language over a recorded match, following the video through pauses and seeks. */
export class ShowPlayer {
  private ctx: AudioContext | null = null;
  private readonly plans = new Map<LangCode, Plan>();
  private readonly ready = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<void>>();
  private voice: { key: string; source: AudioBufferSourceNode; gain: GainNode; at: number; offset: number } | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly show: Show,
    private readonly video: HTMLVideoElement,
    private lang: LangCode,
  ) {
    this.applyMute();
  }

  plan(lang: LangCode): Plan {
    let plan = this.plans.get(lang);
    if (!plan) this.plans.set(lang, (plan = planTrack(this.show, lang)));
    return plan;
  }

  /** Must be called from a tap, or the browser will not allow sound. */
  async play() {
    claimAudio("playback");
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
    this.timer ??= setInterval(this.tick, 60);
    await this.video.play();
  }

  setLang(lang: LangCode) {
    this.lang = lang;
    this.applyMute();
    this.tick();
  }

  close() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.hush();
    void this.ctx?.close();
    this.ctx = null;
  }

  private applyMute() {
    this.video.muted = !hasCrowdSound(this.show) && this.lang !== this.show.source;
  }

  private tick = () => {
    const { ctx, video } = this;
    if (!ctx) return;
    const now = video.currentTime * 1000;
    this.preload(now);
    if (video.paused || video.seeking || video.readyState < 3) return this.hush();

    const dub = this.plan(this.lang).find((d) => now >= d.startMs - 150 && now < d.endMs);
    if (!dub) {
      // Let a voice that runs slightly long finish. Its replacement will cut it if needed.
      if (this.voice && !this.voice.key.startsWith(this.lang)) this.hush();
      return;
    }
    const key = `${this.lang}:${dub.id}`;
    if (this.voice?.key === key) {
      const heard = (ctx.currentTime - this.voice.at) * 1000 + this.voice.offset;
      if (Math.abs(heard - (now - dub.startMs)) < 250) return;
    }
    const buffer = this.ready.get(dub.url);
    this.hush();
    if (!buffer) return void this.load(dub.url);

    const offset = Math.max(0, now - dub.startMs);
    if (offset / 1000 >= buffer.duration) return;
    const at = ctx.currentTime + Math.max(0, dub.startMs - now) / 1000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(1, at + 0.02);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain).connect(ctx.destination);
    source.start(at, offset / 1000);
    this.voice = { key, source, gain, at, offset };
  };

  private hush() {
    if (!this.voice || !this.ctx) return;
    const { source, gain } = this.voice;
    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.03);
    source.stop(now + 0.04);
    this.voice = null;
  }

  /** The next lines of this language, and the current line of the others so switching is instant. */
  private preload(now: number) {
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    for (const d of this.plan(this.lang).filter((d) => d.endMs > now).slice(0, 3)) void this.load(d.url);
    if (saveData) return;
    const langs = new Set(this.show.lines.flatMap((l) => Object.keys(l.tracks) as LangCode[]));
    for (const lang of langs) {
      for (const d of this.plan(lang).filter((d) => d.endMs > now).slice(0, 2)) void this.load(d.url);
    }
  }

  private load(url: string): Promise<void> {
    let job = this.loading.get(url);
    if (!job && this.ctx) {
      const { ctx } = this;
      job = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
        .then((b) => ctx.decodeAudioData(b))
        .then((b) => void this.ready.set(url, b))
        // Forget it, so it is tried again. The wait stops a dead link being hammered.
        .catch(() => void setTimeout(() => this.loading.delete(url), 3000));
      this.loading.set(url, job);
    }
    return job ?? Promise.resolve();
  }
}
