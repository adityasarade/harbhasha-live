import type { LangCode } from "../core/types";
import { claimAudio } from "./mic";
import { channels, hasCrowdSound, planTrack, type Show } from "./show";

type Plan = ReturnType<typeof planTrack>;
const MAX_CACHED = 24;
const MAX_LOADING = 6;

/** Plays the chosen language over a recorded match, following the video through pauses and seeks. */
export class ShowPlayer {
  private ctx: AudioContext | null = null;
  private readonly plans = new Map<LangCode, Plan>();
  private readonly langs: LangCode[];
  private readonly ready = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, AbortController>();
  private readonly retryAt = new Map<string, number>();
  private voice: { key: string; source: AudioBufferSourceNode; gain: GainNode; at: number; offset: number } | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly show: Show,
    private readonly video: HTMLVideoElement,
    private lang: LangCode,
  ) {
    this.langs = channels(show).filter((c) => c.spoken).map((c) => c.lang);
    this.applyMute();
    for (const event of ["seeking", "pause", "ended"]) video.addEventListener(event, this.hush);
    for (const event of ["seeked", "playing"]) video.addEventListener(event, this.tick);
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

  pause() {
    this.hush();
    this.video.pause();
  }

  seek(ms: number) {
    this.hush();
    this.video.currentTime = ms / 1000;
  }

  setLang(lang: LangCode) {
    if (this.lang !== lang) this.hush();
    this.lang = lang;
    this.applyMute();
    this.tick();
  }

  close() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const event of ["seeking", "pause", "ended"]) this.video.removeEventListener(event, this.hush);
    for (const event of ["seeked", "playing"]) this.video.removeEventListener(event, this.tick);
    this.hush();
    for (const controller of this.loading.values()) controller.abort();
    this.loading.clear();
    this.retryAt.clear();
    this.ready.clear();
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
    if (video.seeking || video.ended) return this.hush();
    this.preload(now);
    if (video.paused || video.readyState < 3) return this.hush();

    const dub = this.plan(this.lang).find((d) => now >= d.startMs - 150 && now < d.endMs);
    // A voice can finish naturally if its file runs slightly long during uninterrupted playback.
    if (!dub) return;
    const key = `${this.lang}:${dub.id}`;
    if (this.voice?.key === key) {
      const heard = (ctx.currentTime - this.voice.at) * 1000 + this.voice.offset;
      if (Math.abs(heard - (now - dub.startMs)) < 250) return;
    }
    const buffer = this.ready.get(dub.url);
    this.hush();
    if (!buffer) return;

    const offset = Math.max(0, now - dub.startMs);
    if (offset / 1000 >= buffer.duration) return;
    const at = ctx.currentTime + Math.max(0, dub.startMs - now) / 1000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(1, at + 0.02);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain).connect(ctx.destination);
    const voice = { key, source, gain, at, offset };
    this.voice = voice;
    source.onended = () => {
      if (this.voice === voice) this.releaseVoice(false);
    };
    source.start(at, offset / 1000);
  };

  private hush = () => this.releaseVoice(true);

  private releaseVoice(stop: boolean) {
    if (!this.voice) return;
    const { source, gain } = this.voice;
    this.voice = null;
    source.onended = null;
    if (stop) source.stop();
    source.disconnect();
    gain.disconnect();
  }

  /** Bound decoded audio and work in progress to the playback window. */
  private preload(now: number) {
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const next = (lang: LangCode, n: number) => this.plan(lang).filter((d) => d.endMs > now).slice(0, n).map((d) => d.url);
    const urls = [...new Set([
      ...next(this.lang, 3),
      ...(saveData ? [] : this.langs.filter((lang) => lang !== this.lang).flatMap((lang) => next(lang, 2))),
    ])].slice(0, MAX_CACHED);
    const wanted = new Set(urls);
    for (const url of this.ready.keys()) if (!wanted.has(url)) this.ready.delete(url);
    for (const url of this.retryAt.keys()) if (!wanted.has(url)) this.retryAt.delete(url);
    for (const [url, controller] of this.loading) {
      if (!wanted.has(url)) {
        controller.abort();
        this.loading.delete(url);
      }
    }
    for (const url of urls) {
      if (this.loading.size >= MAX_LOADING) break;
      if (!this.ready.has(url) && !this.loading.has(url) && Date.now() >= (this.retryAt.get(url) ?? 0)) void this.load(url);
    }
  }

  private async load(url: string) {
    const ctx = this.ctx!;
    const controller = new AbortController();
    this.loading.set(url, controller);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`Audio download returned ${res.status}`);
      const bytes = await res.arrayBuffer();
      if (controller.signal.aborted) return;
      const buffer = await ctx.decodeAudioData(bytes);
      if (!controller.signal.aborted) {
        this.retryAt.delete(url);
        this.ready.set(url, buffer);
      }
    } catch {
      if (!controller.signal.aborted) this.retryAt.set(url, Date.now() + 3_000);
    } finally {
      if (this.loading.get(url) === controller) this.loading.delete(url);
    }
  }
}
