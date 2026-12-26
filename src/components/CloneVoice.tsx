"use client";

import { useEffect, useRef, useState } from "react";
import { LANGUAGES } from "@/core/languages";
import type { LangCode } from "@/core/types";
import { MicError, openMic, type Mic } from "@/client/mic";
import type { Settings } from "@/client/settings";
import { checkUploadSize, TransportError, type Transport } from "@/client/transport";
import { concat, encodeWav } from "@/client/wav";
import { FileButton } from "./Options";

const MIN_S = 10;
const MAX_S = 15;

interface Recording {
  stop(): void;
}

/** Makes a voice from 10 to 15 seconds of the person's own speech. */
export function CloneVoice({
  transport, settings, onChange,
}: { transport: Transport; settings: Settings; onChange: (patch: Partial<Settings>) => void }) {
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<LangCode>("hi-IN");
  const [consent, setConsent] = useState(false);
  const [clip, setClip] = useState<{ blob: Blob; seconds: number } | null>(null);
  const [spoken, setSpoken] = useState<number | null>(null);
  const [state, setState] = useState<{ busy: boolean; note: string }>({ busy: false, note: "" });
  const recording = useRef<Recording | null>(null);

  useEffect(() => () => recording.current?.stop(), []);

  const say = (note: string, busy = false) => setState({ busy, note });

  const record = async () => {
    setClip(null);
    say("");
    const ctx = new AudioContext();
    void ctx.resume();
    const parts: Float32Array[] = [];
    let count = 0;
    let mic: Mic | null = null;
    let over = false;
    const finish = () => {
      if (over) return;
      over = true;
      mic?.close();
      void ctx.close();
      recording.current = null;
      setSpoken(null);
      const seconds = count / ctx.sampleRate;
      if (seconds < MIN_S) return say(`That was ${Math.floor(seconds)} seconds. Record at least ${MIN_S}.`);
      setClip({ blob: new Blob([encodeWav(concat(parts), ctx.sampleRate)], { type: "audio/wav" }), seconds });
    };
    recording.current = { stop: finish };
    setSpoken(0);
    try {
      mic = await openMic(ctx, (samples) => {
        const maxSamples = Math.floor(MAX_S * ctx.sampleRate);
        const part = samples.subarray(0, maxSamples - count);
        parts.push(part);
        count += part.length;
        setSpoken(count / ctx.sampleRate);
        if (count >= maxSamples) finish();
      });
      if (over) mic.close();
    } catch (e) {
      over = true;
      recording.current = null;
      setSpoken(null);
      void ctx.close();
      say(e instanceof MicError && e.kind === "denied" ? "The microphone is blocked. Allow it in your browser, or upload a recording." : "The microphone did not open. Upload a recording instead.");
    }
  };

  const upload = async (file: File) => {
    setClip(null);
    say("");
    try {
      checkUploadSize(file);
    } catch (error) {
      if (error instanceof TransportError) return say(error.message);
      throw error;
    }
    const ctx = new AudioContext();
    try {
      const { duration } = await ctx.decodeAudioData(await file.arrayBuffer());
      if (duration < MIN_S || duration > MAX_S) return say(`That recording is ${Math.round(duration)} seconds. It must be ${MIN_S} to ${MAX_S}.`);
      setClip({ blob: file, seconds: duration });
    } catch {
      say("Use a 16-bit WAV clip.");
    } finally {
      void ctx.close();
    }
  };

  const make = async () => {
    if (!clip) return;
    say("Making your voice", true);
    try {
      const voiceId = await transport.clone({ file: clip.blob, name: name.trim(), language });
      onChange({ clone: { voiceId, name: name.trim() }, useClone: true });
      setClip(null);
      say("");
    } catch (e) {
      say(`Your voice could not be made. ${e instanceof Error ? e.message : ""}`);
    }
  };

  if (settings.clone) {
    return (
      <div className="grid gap-3 rounded-lg bg-wine p-4">
        <h4 className="font-bold">Your own voice</h4>
        <label className="flex items-center gap-3">
          <input type="checkbox" checked={settings.useClone} onChange={(e) => onChange({ useClone: e.target.checked })} />
          Go on air in the voice of {settings.clone.name}
        </label>
        <p className="text-blush">It speaks 12 languages, including Assamese. This page forgets it when you close it.</p>
        <button type="button" className="plain justify-self-start" onClick={() => onChange({ clone: null, useClone: false })}>
          Remove from this page
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-3 rounded-lg bg-wine p-4">
      <h4 className="font-bold">Your own voice</h4>
      <p className="text-blush">
        Record {MIN_S} to {MAX_S} seconds of yourself talking, and the other languages go out in your voice.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          Your name
          <input className="field" value={name} maxLength={40} autoComplete="name" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="grid gap-1">
          Language of the recording
          <select className="field" value={language} onChange={(e) => setLanguage(e.target.value as LangCode)}>
            {LANGUAGES.filter((l) => l.clone).map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {spoken === null ? (
          <button type="button" className="plain" onClick={() => void record()}>
            {clip ? "Record again" : "Record"}
          </button>
        ) : (
          <button type="button" className="plain tabular-nums" onClick={() => recording.current?.stop()}>
            Stop at {Math.floor(spoken)} s
          </button>
        )}
        <FileButton label="Upload a recording" accept=".wav,audio/wav" disabled={spoken !== null} onFile={(f) => void upload(f)} />
        {clip && <span>{Math.round(clip.seconds)} seconds ready</span>}
      </div>
      <label className="flex items-start gap-3">
        <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        This is my own voice, and I agree to it being cloned for this commentary.
      </label>
      <button type="button" className="plain justify-self-start" disabled={!clip || !consent || !name.trim() || state.busy} onClick={() => void make()}>
        Make my voice
      </button>
      <p role="status" className="text-turmeric empty:hidden">
        {state.note}
      </p>
    </div>
  );
}
