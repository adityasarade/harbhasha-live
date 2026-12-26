import type { Show, ShowLine } from "@/client/show";

export const playName = (line: ShowLine): string | null =>
  line.moment !== "peak" ? null : /\bsix\b/i.test(line.heard) ? "Six" : /\b(?:bowled|caught|lbw|run out|stumped)\b/i.test(line.heard) ? "Wicket" : "Big play";

export const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** The timeline: where each line is said, and a way straight to the big plays. */
export function Scrub({
  show, atMs, lengthMs, onSeek, onJump,
}: { show: Show; atMs: number; lengthMs: number; onSeek: (ms: number) => void; onJump: (ms: number) => void }) {
  const length = Math.max(1, lengthMs || show.lines.at(-1)!.endMs + 1500);
  const percent = (ms: number) => `${(ms / length) * 100}%`;
  return (
    <div>
      <div className="relative h-7">
        {show.lines.map((l) => {
          const name = playName(l);
          return (
            name && (
              <button
                key={l.id}
                type="button"
                className="absolute bottom-0 -translate-x-1/4 rounded px-1.5 text-sm leading-7 font-semibold whitespace-nowrap hover:underline"
                style={{ left: percent(l.startMs) }}
                onClick={() => onJump(l.startMs)}
              >
                {name}
              </button>
            )
          );
        })}
      </div>
      <div className="scrub">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/25" aria-hidden>
          {show.lines.map((l) => (
            <span
              key={l.id}
              className={`absolute inset-y-0 rounded-full ${l.moment === "peak" ? "bg-live" : "bg-white/40"}`}
              style={{ left: percent(l.startMs), width: percent(l.endMs - l.startMs) }}
            />
          ))}
          <span className="absolute inset-y-0 left-0 rounded-full bg-gold" style={{ width: percent(Math.min(atMs, length)) }} />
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
