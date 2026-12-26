"use client";

import { useEffect, useRef } from "react";
import type { LiveSession, Snapshot } from "@/client/liveSession";
import type { LiveLine } from "@/client/liveLines";
import { canSpeak, type Settings } from "@/client/settings";
import type { LangCode } from "@/core/types";
import { tag, dir } from "./Native";
import { colourOf } from "./people";

/**
 * The held seconds, drawn to scale. Lines enter at "now" on the left and reach "on air" on the
 * right when their dub is due. Each one says how far it has got, from real events only.
 */
export function HoldRail({
  session, snap, lang, settings,
}: { session: LiveSession; snap: Snapshot; lang: LangCode; settings: Settings }) {
  const track = useRef<HTMLDivElement>(null);
  const { holdMs, lines, phase } = snap;
  const running = phase === "live" || phase === "draining";

  useEffect(() => {
    if (!running) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = 0;
    const draw = (t: number) => {
      frame = requestAnimationFrame(draw);
      if (calm && t - last < 1000) return;
      last = t;
      const now = session.nowMs();
      const open = session.meter().openSinceMs;
      for (const el of track.current?.querySelectorAll<HTMLElement>("[data-start]") ?? []) {
        const isOpen = el.dataset.start === "open";
        const start = isOpen ? open : Number(el.dataset.start);
        el.hidden = start === null;
        if (start === null) continue;
        const end = isOpen ? now : Number(el.dataset.end);
        el.style.left = `${((now - end) / holdMs) * 100}%`;
        el.style.width = `${((end - start) / holdMs) * 100}%`;
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [session, running, holdMs]);

  const speaks = canSpeak(lang, settings);
  return (
    <div aria-hidden={running} className="select-none">
      <div ref={track} className="relative h-14 overflow-hidden rounded-lg bg-maroon">
        {!running && (
          <p className="grid h-full place-items-center px-4 text-center text-sm text-blush sm:text-base">
            Your lines cross this bar while they are translated and checked.
          </p>
        )}
        {running && (
          <>
            <div data-start="open" hidden className="absolute inset-y-1.5 min-w-2 rounded border-2 border-turmeric bg-turmeric/25" />
            {lines.slice(-8).map((l) => (
              <Block key={l.id} line={l} lang={lang} speaks={speaks} />
            ))}
          </>
        )}
      </div>
      <div className="mt-1 flex justify-between text-sm text-blush tabular-nums">
        <span>Now</span>
        {[0.25, 0.5, 0.75].map((f) => (
          <span key={f}>{((holdMs * f) / 1000).toFixed(holdMs % 4000 ? 1 : 0)} s</span>
        ))}
        <span>On air</span>
      </div>
    </div>
  );
}

function Block({ line, lang, speaks }: { line: LiveLine; lang: LangCode; speaks: boolean }) {
  const r = line.results[lang];
  const [label, look] = line.failed || r?.error || line.errors.length
    ? ["Failed", "bg-rose text-night"]
    : r?.missed
      ? ["Missed", "bg-turmeric text-night"]
      : r?.play
        ? ["Voice ready", "bg-white text-night"]
        : r?.text
          ? [speaks ? "Checked" : "Caption ready", speaks ? "bg-blush text-night" : "bg-white text-night"]
          : line.heard
            ? ["Heard", "bg-seam text-white"]
            : ["Sent", "bg-wine text-white"];
  return (
    <div
      data-start={line.startMs}
      data-end={line.endMs}
      className={`absolute inset-y-1.5 min-w-20 overflow-hidden rounded pr-2 pl-3 leading-tight whitespace-nowrap ${look}`}
    >
      {line.person && <span className={`absolute inset-y-0 left-0 w-1.5 ${colourOf(line.person)}`} />}
      <span className="block text-sm font-semibold">{label}</span>
      <span className="block truncate text-sm leading-normal!" lang={tag(line.heardLang ?? "en-IN")} dir={dir(line.heardLang ?? "en-IN")}>
        {line.heard}
      </span>
    </div>
  );
}
