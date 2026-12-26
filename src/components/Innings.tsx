import type { Show } from "@/client/show";
import type { Moment } from "@/core/types";
import { colourOf } from "./people";

const HEIGHT: Record<Moment, string> = { sombre: "h-[22%]", calm: "h-[30%]", tense: "h-[44%]", lift: "h-[62%]", peak: "h-full" };

const nameFor = (heard: string) => (/\bsix\b/i.test(heard) ? "The six" : /\bbowled|caught|lbw|run out|stumped\b/i.test(heard) ? "The wicket" : "Big moment");

/** The match as a strip: one bar a line, coloured by who said it and as tall as the moment was big. Drag it to move about. */
export function Innings({
  show, atMs, lengthMs, onSeek, onJump,
}: { show: Show; atMs: number; lengthMs: number; onSeek: (ms: number) => void; onJump: (ms: number) => void }) {
  const length = Math.max(1, lengthMs || show.lines.at(-1)!.endMs + 1500);
  const percent = (ms: number) => `${(ms / length) * 100}%`;
  return (
    <div className="min-w-0 flex-1">
      <div className="relative h-6">
        {show.lines
          .filter((l) => l.moment === "peak")
          .map((l) => (
            <button
              key={l.id}
              type="button"
              className="absolute bottom-0 -translate-x-1/3 rounded px-1.5 text-[0.9375rem] leading-6 font-semibold whitespace-nowrap underline decoration-seam underline-offset-4 hover:decoration-white"
              style={{ left: percent(l.startMs) }}
              onClick={() => onJump(l.startMs)}
            >
              {nameFor(l.heard)}
            </button>
          ))}
      </div>
      <div className="innings">
        <div className="absolute inset-0" aria-hidden>
          <div className="absolute inset-x-0 bottom-0 h-0.5 bg-wine" />
          {show.lines.map((l) => (
            <span
              key={l.id}
              className={`absolute bottom-0 rounded-t-sm ${HEIGHT[l.moment ?? "calm"]} ${l.moment === "peak" ? "bg-cherry" : colourOf(l.person)} ${l.startMs > atMs ? "opacity-50" : ""}`}
              style={{ left: percent(l.startMs), width: percent(l.endMs - l.startMs) }}
            />
          ))}
        </div>
        <input
          type="range"
          aria-label="Position in the match"
          aria-valuetext={`${Math.round(atMs / 1000)} seconds`}
          min={0}
          max={length}
          step={100}
          value={Math.min(atMs, length)}
          onChange={(e) => onSeek(Number(e.target.value))}
        />
      </div>
    </div>
  );
}
