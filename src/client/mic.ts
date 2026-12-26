/** Opens the microphone and hands over raw samples with the time they were recorded. */

export type MicFailure = "denied" | "missing" | "busy" | "unsupported";

export class MicError extends Error {
  constructor(readonly kind: MicFailure) {
    super(`Microphone ${kind}`);
  }
}

export interface Mic {
  close(): void;
}

// Runs on the audio thread. Sends about 40 ms at a time, stamped with the audio clock.
const WORKLET = `
registerProcessor("line-mic", class extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(2048); this.used = 0; this.at = 0; }
  process(inputs) {
    const input = inputs[0][0];
    if (!input) return true;
    if (!this.used) this.at = currentTime;
    this.buffer.set(input, this.used);
    this.used += input.length;
    if (this.used >= this.buffer.length) {
      this.port.postMessage({ samples: this.buffer, at: this.at }, [this.buffer.buffer]);
      this.buffer = new Float32Array(2048);
      this.used = 0;
    }
    return true;
  }
});`;

export async function openMic(
  ctx: AudioContext,
  onSamples: (samples: Float32Array, atSeconds: number) => void,
  onLost?: () => void,
): Promise<Mic> {
  if (!navigator.mediaDevices?.getUserMedia || !ctx.audioWorklet) throw new MicError("unsupported");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") throw new MicError("denied");
    if (name === "NotFoundError" || name === "OverconstrainedError") throw new MicError("missing");
    throw new MicError("busy");
  }
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
  try {
    await ctx.audioWorklet.addModule(url);
  } catch {
    stream.getTracks().forEach((t) => t.stop());
    throw new MicError("unsupported");
  } finally {
    URL.revokeObjectURL(url);
  }
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "line-mic", { numberOfInputs: 1, numberOfOutputs: 1 });
  node.port.onmessage = (e: MessageEvent<{ samples: Float32Array; at: number }>) => onSamples(e.data.samples, e.data.at);
  // The worklet writes no output, so this keeps it running without sending the voice to the speakers.
  source.connect(node).connect(ctx.destination);
  stream.getAudioTracks()[0].addEventListener("ended", () => onLost?.());

  return {
    close() {
      node.port.onmessage = null;
      source.disconnect();
      node.disconnect();
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

/** Lets sound play on an iPhone with the ring switch set to silent, where the browser supports it. */
export function claimAudio(type: "playback" | "play-and-record") {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = type;
}
