"use client";

import { useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { byCode } from "@/core/languages";
import type { Domain, LangCode } from "@/core/types";
import { canSpeak, HOLDS, parseNames, type Settings } from "@/client/settings";
import { TransportError, type Transport, type VoiceList } from "@/client/transport";
import { CloneVoice } from "./CloneVoice";

const DOMAINS: { id: Domain | "auto"; label: string }[] = [
  { id: "auto", label: "Work it out" },
  { id: "cricket", label: "Cricket" },
  { id: "kabaddi", label: "Kabaddi" },
  { id: "football", label: "Football" },
  { id: "news", label: "News" },
  { id: "general", label: "Anything else" },
];

const SLIDERS = [
  { key: "pace", label: "Speed", min: 0.5, max: 2, step: 0.05, middle: 1 },
  { key: "pitch", label: "Pitch", min: -0.5, max: 0.5, step: 0.05, middle: 0 },
  { key: "loudness", label: "Loudness", min: 0.1, max: 2.5, step: 0.1, middle: 1 },
  { key: "temperature", label: "Expression", min: 0.01, max: 1, step: 0.01, middle: 0.6 },
] as const;

export function Options({
  sheet, transport, allowVoiceCloning, settings, onChange, targets, people, locked, clip, onClip,
}: {
  sheet: RefObject<HTMLDialogElement | null>;
  transport: Transport;
  allowVoiceCloning: boolean;
  settings: Settings;
  onChange: Dispatch<SetStateAction<Settings>>;
  targets: LangCode[];
  /** How many people to offer voices for. */
  people: number;
  /** The hold and the clip cannot change while on air. */
  locked: boolean;
  clip: { own: boolean };
  onClip: (file: File | null) => void;
}) {
  const [voices, setVoices] = useState<VoiceList | "loading" | "failed" | null>(null);
  const [chosen, setPerson] = useState(1);
  const [squad, setSquad] = useState<{ busy: boolean; note: string }>({ busy: false, note: "" });
  const set = (patch: Partial<Settings>) => onChange((s) => ({ ...s, ...patch }));

  const loadVoices = () => {
    if (voices && voices !== "failed") return;
    setVoices("loading");
    transport.voices().then(setVoices, () => setVoices("failed"));
  };

  const readSquad = async (file: File) => {
    setSquad({ busy: true, note: "Reading the team sheet" });
    try {
      const found = await transport.squad(file);
      onChange((s) => ({ ...s, names: parseNames([s.names, ...found].join("\n")).join("\n") }));
      setSquad({ busy: false, note: found.length ? `Added ${found.length} names. Check the spelling.` : "No names found. Try a sharper photo." });
    } catch (error) {
      setSquad({ busy: false, note: error instanceof TransportError && error.message ? error.message : "Could not read the team sheet." });
    }
  };

  const person = Math.min(chosen, people);
  const speaking = targets.filter((t) => canSpeak(t, settings));

  return (
    <dialog
      ref={sheet}
      className="sheet wide"
      aria-labelledby="setup-title"
      onToggle={(e) => e.currentTarget.open && loadVoices()}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 bg-maroon px-5 pt-5 pb-3 sm:px-8 sm:pt-7">
        <h2 id="setup-title" className="text-3xl">
          Match setup
        </h2>
        <button type="button" className="go min-h-11! px-5! text-base!" onClick={() => sheet.current?.close()}>
          Done
        </button>
      </div>
      <div className="grid gap-x-12 gap-y-8 px-5 pt-3 pb-8 sm:px-8 lg:grid-cols-2">
        <section className="grid content-start gap-4">
          <h3 className="text-xl">The match</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1">
              Sport or topic
              <select className="field" value={settings.domain} onChange={(e) => set({ domain: e.target.value as Settings["domain"] })}>
                {DOMAINS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1">
              Hold the picture for
              <select className="field" disabled={locked} value={settings.holdMs} onChange={(e) => set({ holdMs: Number(e.target.value) })}>
                {HOLDS.map((s) => (
                  <option key={s} value={s * 1000}>
                    {s} seconds
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="grid gap-1">
            Player and team names, one on each line
            <textarea
              className="field min-h-28"
              value={settings.names}
              onChange={(e) => set({ names: e.target.value })}
              placeholder={"Smriti Mandhana\nMumbai Indians"}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <FileButton label="Read names from a team sheet" accept="image/*,application/pdf" disabled={squad.busy} onFile={(f) => void readSquad(f)} />
            <p role="status" className="text-blush">
              {squad.note}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <FileButton label="Use your own clip" accept="video/*" disabled={locked} onFile={onClip} />
            {clip.own ? (
              <button type="button" className="plain" disabled={locked} onClick={() => onClip(null)}>
                Back to the sample clip
              </button>
            ) : (
              <p className="text-blush">Your video stays on this device.</p>
            )}
          </div>
        </section>

        <section className="grid content-start gap-4">
          <h3 className="text-xl">The voices</h3>
          {people > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Whose voices">
              {Array.from({ length: people }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" className="key min-h-11 px-4!" aria-pressed={n === person} onClick={() => setPerson(n)}>
                  Commentator {n}
                </button>
              ))}
            </div>
          )}
          {voices === "loading" && <p className="text-blush">Loading voices</p>}
          {voices === "failed" && (
            <p>
              The voice list could not load. Each language uses its usual voice.{" "}
              <button type="button" className="font-semibold underline underline-offset-2" onClick={loadVoices}>
                Try again
              </button>
            </p>
          )}
          {voices && typeof voices === "object" && (
            <div className="grid gap-4 sm:grid-cols-2">
              {speaking.map((code) => (
                <label key={code} className="grid gap-1">
                  {byCode(code).name}
                  <select
                    className="field"
                    value={settings.speakers[person]?.[code] ?? ""}
                    disabled={person === 1 && settings.useClone && byCode(code).clone}
                    onChange={(e) => set({ speakers: { ...settings.speakers, [person]: { ...settings.speakers[person], [code]: e.target.value || undefined } } })}
                  >
                    <option value="">Automatic</option>
                    {voices[code]?.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.style ? `${v.name}, ${v.style}` : v.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-5" checked={settings.follow} onChange={(e) => set({ follow: e.target.checked })} />
            <span>
              Follow the commentator
              <span className="block text-blush">Each dub rises, falls and swells the way the line was said.</span>
            </span>
          </label>
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {SLIDERS.map((s) => {
              const value = settings.delivery[s.key];
              return (
                <label key={s.key} className="block">
                  <span className="flex justify-between">
                    {s.label}
                    <span className="text-blush tabular-nums">{value === undefined ? "Auto" : value.toFixed(2)}</span>
                  </span>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={value ?? s.middle}
                    aria-valuetext={value === undefined ? "Auto" : String(value)}
                    onChange={(e) => set({ delivery: { ...settings.delivery, [s.key]: Number(e.target.value) } })}
                  />
                </label>
              );
            })}
          </div>
          {Object.keys(settings.delivery).length > 0 && (
            <button type="button" className="plain justify-self-start" onClick={() => set({ delivery: {} })}>
              Set all four back to auto
            </button>
          )}
          {allowVoiceCloning && <CloneVoice transport={transport} settings={settings} onChange={set} />}
        </section>
      </div>
    </dialog>
  );
}

export function FileButton({
  label, accept, disabled, onFile,
}: { label: string; accept: string; disabled?: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="plain" disabled={disabled} onClick={() => input.current?.click()}>
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}
