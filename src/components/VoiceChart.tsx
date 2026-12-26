"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { byCode } from "@/core/languages";
import type { LangCode } from "@/core/types";
import type { Show, ShowLine } from "@/client/show";
import { Icon } from "./icons";
import { Said } from "./Native";
import { nameOf } from "./people";
import { playName } from "./Scrub";

const W = 1000;
const H = 260;
const TOP = 13;
const BOTTOM = -6;
const y = (semitones: number) => ((TOP - Math.max(BOTTOM, Math.min(TOP, semitones))) / (TOP - BOTTOM)) * H;
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;

/** How high the commentator and the dub are, line by line, each against their own usual voice. */
export function VoiceChart({ show, lang }: { show: Show; lang: LangCode }) {
  // Captions-only languages have no voice to draw.
  const code = lang !== show.source && show.lines[0].tracks[lang]?.pitch ? lang : "hi-IN";
  const [chosen, setChosen] = useState(() => Math.max(0, show.lines.findIndex((l) => playName(l) === "Six")));
  const [playing, setPlaying] = useState<LangCode | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const slot = W / show.lines.length;

  useEffect(() => audio.current?.pause(), [code, chosen]);

  const play = (which: LangCode) => {
    const a = audio.current!;
    if (playing === which) return a.pause();
    a.src = show.lines[chosen].tracks[which]!.audio!;
    setPlaying(which);
    void a.play().catch(() => setPlaying(null));
  };
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setChosen(Math.max(0, Math.min(show.lines.length - 1, Math.floor(((e.clientX - box.left) / box.width) * show.lines.length))));
  };
  const path = (which: LangCode) =>
    show.lines
      .map((l, i) => {
        const p = l.tracks[which]?.pitch;
        return p ? p.map((v, k) => `${k ? "L" : "M"}${(i * slot + slot * 0.08 + (slot * 0.84 * k) / (p.length - 1)).toFixed(1)} ${y(v).toFixed(1)}`).join("") : "";
      })
      .join("");

  const line = show.lines[chosen];
  const person = show.people?.find((p) => p.id === line.person);
  const heights = [show.source, code].map((c) => mean(line.tracks[c]?.pitch ?? [0]));

  return (
    <figure className="rounded-xl bg-panel p-4 sm:p-6">
      <audio ref={audio} onEnded={() => setPlaying(null)} onPause={() => setPlaying(null)} />
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
        <span className="font-semibold">How far each voice rises above its usual pitch, in semitones</span>
        <span className="flex flex-wrap gap-x-5 text-[0.9375rem]">
          <Key className="bg-said">Commentator</Key>
          <Key className="bg-dub">{byCode(code).name} dub</Key>
        </span>
      </figcaption>

      <div className="mt-4 grid grid-cols-[1.75rem_1fr] gap-x-2">
        <div className="relative text-right text-sm leading-none text-muted tabular-nums" aria-hidden>
          {[10, 5, 0].map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${(y(v) / H) * 100}%` }}>
              {v ? `+${v}` : 0}
            </span>
          ))}
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Line of the match"
          aria-valuemin={1}
          aria-valuemax={show.lines.length}
          aria-valuenow={chosen + 1}
          aria-valuetext={`${line.heard} Commentator ${heights[0].toFixed(1)}, dub ${heights[1].toFixed(1)} semitones above usual.`}
          className="relative h-52 cursor-pointer touch-pan-y sm:h-64"
          onPointerMove={(e) => e.pointerType === "mouse" && playing === null && point(e)}
          onPointerDown={point}
          onKeyDown={(e) => {
            const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            setChosen((c) => Math.max(0, Math.min(show.lines.length - 1, c + step)));
          }}
        >
          <span
            className="absolute inset-y-0 rounded-md bg-white/7"
            style={{ left: `${(chosen / show.lines.length) * 100}%`, width: `${100 / show.lines.length}%` }}
          />
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            {[10, 5, 0].map((v) => (
              <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} className="stroke-edge" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {([[show.source, "stroke-said"], [code, "stroke-dub"]] as const).map(([c, look]) => (
              <path key={look} d={path(c)} fill="none" className={look} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          {show.lines.map((l, i) => (
            <Name key={l.id} line={l} at={((i + 0.5) / show.lines.length) * 100} />
          ))}
        </div>
      </div>

      <div className="mt-4 grid items-center gap-x-8 gap-y-3 border-t border-edge pt-4 lg:grid-cols-[1fr_auto]">
        <div className="min-h-22">
          <p className="text-[0.9375rem] text-muted">
            {person && `${nameOf(person.sounds, person.id)}. `}
            {line.heard}
          </p>
          <Said code={code} className="mt-0.5 text-xl font-semibold text-pretty">
            {line.tracks[code]?.text ?? ""}
          </Said>
        </div>
        <div className="flex flex-wrap gap-2">
          {[show.source, code].map((c, i) => (
            <button key={c} type="button" className="plain" disabled={!line.tracks[c]?.audio} onClick={() => play(c)}>
              <Icon name={playing === c ? "pause" : "play"} />
              {i ? `Hear it in ${byCode(c).name}` : "Hear the original"}
            </button>
          ))}
        </div>
      </div>
    </figure>
  );
}

function Name({ line, at }: { line: ShowLine; at: number }) {
  const name = playName(line);
  return (
    name && (
      <span className="pointer-events-none absolute bottom-1 -translate-x-1/2 text-sm font-semibold" style={{ left: `${at}%` }}>
        {name}
      </span>
    )
  );
}

function Key({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span className={`h-0.5 w-5 rounded-full ${className}`} />
      {children}
    </span>
  );
}
