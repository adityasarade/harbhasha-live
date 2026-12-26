import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveSession } from "../../src/client/liveSession";
import { captionFor } from "../../src/client/liveLines";
import { DEFAULT_SETTINGS } from "../../src/client/settings";
import type { Show } from "../../src/client/show";
import { ShowPlayer } from "../../src/client/showPlayer";
import type { Transport } from "../../src/client/transport";
import type { LineEvent } from "../../src/core/types";

class Video extends EventTarget {
  currentTime = 0;
  duration = 60;
  paused = true;
  seeking = false;
  readyState = 4;
  ended = false;
  playbackRate = 1;
  muted = false;
  play = vi.fn(async () => {
    this.paused = false;
    this.dispatchEvent(new Event("playing"));
  });
  pause = vi.fn(() => {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  });
  element = () => this as unknown as HTMLVideoElement;
}

class Source {
  buffer: AudioBuffer | null = null;
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  disconnect = vi.fn();
  connect = () => ({ connect: vi.fn() });
}

class Audio {
  static last: Audio;
  currentTime = 0;
  state = "running";
  sources: Source[] = [];
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {});
  decodeAudioData = vi.fn(async () => ({ duration: 2 }) as AudioBuffer);
  createGain = () => ({
    gain: { value: 1, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  });
  createBufferSource = () => {
    const source = new Source();
    this.sources.push(source);
    return source;
  };
  constructor() {
    Audio.last = this;
  }
}

const flush = async () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("AudioContext", Audio);
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("navigator", {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("live playback", () => {
  const input = { source: "en-IN", targets: ["hi-IN"], listenTo: "hi-IN", settings: DEFAULT_SETTINGS } as const;

  function make(transport: Partial<Transport> = {}) {
    return new LiveSession(transport as Transport, { ...input, targets: [...input.targets] });
  }

  const events = async function* (id: string, text: string): AsyncGenerator<LineEvent> {
    yield { id, type: "line", lang: "hi-IN", text, status: "aired", faithful: 1, ms: 1 };
    yield { id, type: "audio", lang: "hi-IN", base64: "AA==", mime: "audio/wav", pace: 1, ms: 2, durationMs: 2000 };
    yield { id, type: "done", totalMs: 3, rupees: 0 };
  };

  it("starts and syncs both replacement videos after picking a clip", async () => {
    const session = make();
    const sampleLive = new Video();
    const sampleHeld = new Video();
    const ownLive = new Video();
    const ownHeld = new Video();
    session.attach(sampleLive.element(), sampleHeld.element());
    session.attach(ownLive.element(), ownHeld.element());
    try {
      await session.start(false);
      Audio.last.currentTime = 13;
      await vi.advanceTimersByTimeAsync(200);
      expect(sampleLive.play).not.toHaveBeenCalled();
      expect(sampleHeld.play).not.toHaveBeenCalled();
      expect(ownLive.play).toHaveBeenCalledOnce();
      expect(ownHeld.play).toHaveBeenCalledOnce();
      expect(ownLive.currentTime).toBe(13);
      expect(ownHeld.currentTime).toBe(1);
    } finally {
      session.dispose();
    }
  });

  it("marks the older response missed after a newer voice starts", async () => {
    let release!: () => void;
    const delay = new Promise<void>((resolve) => { release = resolve; });
    const session = make({
      async *sendLine(req) {
        if (req.text === "older") await delay;
        yield* events(req.id, req.text!);
      },
    });
    try {
      await session.start(false);
      session.say("older");
      Audio.last.currentTime = 3;
      session.say("newer");
      await flush();
      Audio.last.currentTime = 16;
      release();
      await flush();
      expect(Audio.last.sources).toHaveLength(1);
      const { lines, holdMs } = session.getSnapshot();
      expect(lines[0].results["hi-IN"]).toMatchObject({ text: "older", missed: true });
      expect(captionFor(lines, "hi-IN", 16_000, holdMs)?.text).toBe("newer");
      expect(captionFor(lines, "hi-IN", 18_000, holdMs)).toBeNull();
    } finally {
      session.dispose();
    }
  });

  it("releases finished and replaced sources, and keeps recent captions and line details", async () => {
    let release!: () => void;
    const delay = new Promise<void>((resolve) => { release = resolve; });
    const session = make({
      async *sendLine(req) {
        if (req.text === "early") await delay;
        yield* events(req.id, req.text!);
      },
    });
    try {
      await session.start(false);
      session.say("early");
      Audio.last.currentTime = 1;
      session.say("moved");
      await flush();
      const replaced = Audio.last.sources[0];
      const lateEnd = replaced.onended!;
      release();
      await flush();
      expect(replaced.stop).toHaveBeenCalledOnce();
      expect(replaced.disconnect).toHaveBeenCalledOnce();
      lateEnd(); // An old event must not release the replacement.
      const [first, moved] = Audio.last.sources.slice(1);
      expect(moved.start).toHaveBeenCalledWith(14);
      expect(moved.disconnect).not.toHaveBeenCalled();
      first.onended?.();
      moved.onended?.();
      expect(moved.disconnect).toHaveBeenCalledOnce();
      Audio.last.currentTime = 16;
      await vi.advanceTimersByTimeAsync(200);
      const { lines, holdMs } = session.getSnapshot();
      expect(lines[1].results["hi-IN"]?.play?.endMs).toBe(16_000);
      expect(captionFor(lines, "hi-IN", 16_200, holdMs)?.text).toBe("moved");
      session.dispose();
      expect(moved.stop).not.toHaveBeenCalled();
    } finally {
      session.dispose();
    }
  });

  it("drops old finished line history as a session continues", async () => {
    const session = make({ async *sendLine(req) { yield { type: "done", id: req.id, totalMs: 5, rupees: 0 }; } });
    try {
      await session.start(false);
      for (let i = 1; i <= 70; i++) {
        Audio.last.currentTime = i;
        session.say(String(i));
        await vi.advanceTimersByTimeAsync(200);
      }
      const { lines } = session.getSnapshot();
      expect(lines).toHaveLength(40);
      expect(lines[0].startMs).toBe(31_000);
      expect(lines[39].startMs).toBe(70_000);
    } finally {
      session.dispose();
    }
  });
});

const show = (length: number): Show => ({
  title: "Match", source: "en-IN", video: "/match.mp4", holdMs: 0, credit: { text: "", url: "" },
  lines: Array.from({ length }, (_, i) => ({
    id: String(i), startMs: i * 5_000, endMs: i * 5_000 + 2_000, heard: "A line",
    tracks: { "hi-IN": { text: "A dub", status: "aired", audio: `/dub-${i}.wav`, durationMs: 2_000 } },
  })),
});

describe("recorded playback", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1]))));
  });

  it("hushes before the next poll on seek, pause and end, and restarts at the new offset", async () => {
    const video = new Video();
    const player = new ShowPlayer(show(3), video.element(), "hi-IN");
    try {
      video.currentTime = 1;
      await player.play();
      await vi.advanceTimersByTimeAsync(60);
      const [old] = Audio.last.sources;
      expect(old.start).toHaveBeenCalledWith(0, 1);

      video.dispatchEvent(new Event("seeking"));
      video.currentTime = 3;
      video.dispatchEvent(new Event("seeked"));
      expect(old.stop).toHaveBeenCalledWith();
      expect(old.disconnect).toHaveBeenCalledOnce();
      expect(Audio.last.sources).toHaveLength(1);

      player.seek(5_500);
      video.dispatchEvent(new Event("seeked"));
      const second = Audio.last.sources[1];
      expect(second.start).toHaveBeenCalledWith(0, 0.5);
      video.pause();
      expect(second.stop).toHaveBeenCalledOnce();
      await player.play();
      const resumed = Audio.last.sources[2];
      video.ended = true;
      video.dispatchEvent(new Event("ended"));
      expect(resumed.stop).toHaveBeenCalledOnce();
    } finally {
      player.close();
    }
  });

  it("evicts old decoded tracks and downloads them again after a long seek back", async () => {
    const video = new Video();
    const player = new ShowPlayer(show(60), video.element(), "hi-IN");
    try {
      await player.play();
      for (let i = 0; i < 60; i++) {
        player.seek(i * 5000);
        video.dispatchEvent(new Event("seeked"));
        await vi.advanceTimersByTimeAsync(60);
      }
      const downloads = vi.mocked(fetch).mock.calls;
      expect(downloads.filter(([url]) => url === "/dub-0.wav")).toHaveLength(1);
      player.seek(0);
      video.dispatchEvent(new Event("seeked"));
      await flush();
      expect(downloads.filter(([url]) => url === "/dub-0.wav")).toHaveLength(2);
    } finally {
      player.close();
    }
  });
});
