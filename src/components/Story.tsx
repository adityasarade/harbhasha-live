"use client";

import { useEffect, useRef, useState } from "react";
import { byCode } from "@/core/languages";
import type { LangCode } from "@/core/types";
import type { Show, ShowLine } from "@/client/show";
import { Icon } from "./icons";
import { Said } from "./Native";
import { colourOf } from "./people";

/** Measured on 27 December 2026: the sample's yorker line, as sound, into Hindi, Tamil, Bengali and Telugu at once. */
const STEPS = [
  { at: 0.1, title: "Heard", by: "Saaras v4", text: "The line is written down, in whichever of 23 languages it was spoken." },
  { at: 0.6, title: "Called afresh and checked", by: "Sarvam 105B and Prism", text: "Each language gets its own call, the way its commentators talk. Then every name, number and wicket is checked against the original." },
  { at: 1.3, title: "Spoken", by: "Bulbul v4", text: "A voice to match the speaker and the moment. A wicket is shouted. A quiet over is not." },
  { at: 12, title: "On air", by: "In step with the picture", text: "The picture is held for 12 seconds, so there is time for a second try if a line fails its check." },
];

/** What this is and how it works, for people who have just watched it. */
export function Story({ show, lang, onKey }: { show: Show; lang: LangCode; onKey: () => void }) {
  return (
    <div className="bg-white">
      <div className="page grid grid-cols-[minmax(0,1fr)] gap-20 py-16 sm:gap-28 sm:py-24">
        <section aria-labelledby="time">
          <h2 id="time" className="max-w-[24ch] text-4xl sm:text-5xl">
            The work is done long before the picture arrives
          </h2>
          <div className="relative mt-10 hidden h-12 rounded-md bg-butter lg:block" aria-hidden>
            <span className="absolute inset-y-0 left-0 rounded-l-md bg-cherry" style={{ width: `${(1.3 / 12) * 100}%` }} />
            <span className="absolute inset-y-0 grid place-items-center pl-4 font-semibold" style={{ left: `${(1.3 / 12) * 100}%` }}>
              10.7 seconds to spare
            </span>
          </div>
          <ol className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:mt-6 lg:grid-cols-4">
            {STEPS.map((s) => (
              <li key={s.title}>
                <p className="text-3xl tabular-nums" style={{ fontWeight: 800 }}>
                  {s.at} s
                </p>
                <h3 className="mt-1 text-xl">{s.title}</h3>
                <p className="font-semibold text-cherry">{s.by}</p>
                <p className="mt-1.5 text-pretty">{s.text}</p>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-[70ch] text-[0.9375rem] opacity-80">
            Timed on one line of the match above, going out in four languages at once, on 27 December 2026.
          </p>
        </section>

        <section aria-labelledby="check" className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.15fr]">
          <div>
            <h2 id="check" className="text-4xl sm:text-5xl">
              It checks the call before it makes it
            </h2>
            <p className="mt-4 max-w-[52ch] text-lg text-pretty">
              Ordinary translation takes cricket word by word. In our tests it lost this wicket completely. HarBhasha compares every line with
              what the commentator said. If a line fails, it is written again. If it fails twice, a plain version must pass, or nothing airs.
            </p>
          </div>
          <div className="grid gap-3">
            <p className="text-lg font-semibold">“Bowled him, right through the gate!”</p>
            <div className="rounded-xl border-2 border-cherry p-5">
              <p className="flex items-center gap-2 font-semibold text-cherry">
                <Icon name="close" /> Refused
              </p>
              <Said code="hi-IN" className="mt-1 text-xl line-through decoration-cherry/60 decoration-2">
                बॉलर ने बैट्समैन को बॉल, उसके बैट और पैड के बीच के गैप से डाली।
              </Said>
              <p className="mt-1">The bowler put the ball through the gap between bat and pad. It never says he is out.</p>
            </div>
            <div className="rounded-xl bg-pitch p-5 text-white">
              <p className="flex items-center gap-2 font-semibold">
                <Icon name="check" /> On air
              </p>
              <Said code="hi-IN" className="mt-1 text-3xl font-bold">
                बोल्ड! बल्ले और पैड के बीच से अंदर घुस गई गेंद!
              </Said>
              <p className="mt-1">Bowled! The ball sneaks in between bat and pad!</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="who" className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-16 gap-y-8 lg:grid-cols-[1.15fr_1fr]">
          <TwoVoices show={show} lang={lang} />
          <div className="max-lg:order-first">
            <h2 id="who" className="text-4xl sm:text-5xl">
              Two people in the box stay two people
            </h2>
            <p className="mt-4 max-w-[52ch] text-lg text-pretty">
              HarBhasha tells commentators apart by the sound of their voices. Each keeps a voice of their own in every language, a man for a man
              and a woman for a woman, and the crew can change either with a tap. The listening happens on your device.
            </p>
          </div>
        </section>

        <section aria-labelledby="air" className="grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.15fr]">
          <div>
            <h2 id="air" className="text-4xl sm:text-5xl">
              Built to sit in a broadcast chain
            </h2>
            <p className="mt-4 max-w-[52ch] text-lg text-pretty">
              Point it at a live feed. Out comes one stream with an audio track and subtitles for each language, crowd sound kept, ready for any
              player that lets viewers choose their audio.
            </p>
          </div>
          <div>
            <pre className="overflow-x-auto rounded-xl bg-maroon p-5 text-[0.9375rem] leading-relaxed text-white">
              <code>{`npm run broadcast -- \\
  --input rtmp://your-feed/match \\
  --source en-IN --langs hi-IN,ta-IN,bn-IN \\
  --domain cricket --out live/`}</code>
            </pre>
            <p className="mt-4 text-lg text-pretty">
              In our test on real commentary it cost about ₹170 an hour for each language.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <button type="button" className="go dark" onClick={onKey}>
                <Icon name="key" className="size-6" />
                Use your own Sarvam key
              </button>
              <a className="font-semibold underline underline-offset-4" href="https://github.com/adityasarade/harbhasha-live#readme">
                Read how to set it up
              </a>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function TwoVoices({ show, lang }: { show: Show; lang: LangCode }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState<string | null>(null);
  // Captions-only languages have no clip to play.
  const code = show.lines[0].tracks[lang]?.audio ? lang : "hi-IN";
  const pick = (sounds: "man" | "woman") => {
    const person = show.people?.find((p) => p.sounds === sounds);
    const mine = show.lines.filter((l) => l.person === person?.id && l.tracks[code]?.audio);
    return mine.find((l) => l.moment === "peak") ?? mine.find((l) => l.moment === "lift") ?? mine[0];
  };
  const pair = (["man", "woman"] as const).flatMap((sounds) => {
    const line = pick(sounds);
    return line ? [{ sounds, line }] : [];
  });
  useEffect(() => {
    audio.current?.pause();
  }, [code]);
  const play = (line: ShowLine) => {
    const a = audio.current!;
    if (on === line.id) return a.pause();
    a.src = line.tracks[code]!.audio!;
    setOn(line.id);
    void a.play().catch(() => setOn(null));
  };
  return (
    <div className="grid gap-3">
      <audio ref={audio} onEnded={() => setOn(null)} onPause={() => setOn(null)} />
      {pair.map(({ sounds, line }) => (
        <button
          key={line.id}
          type="button"
          className={`grid grid-cols-[auto_1fr] items-center gap-x-5 rounded-xl p-5 text-left ${colourOf(line.person)}`}
          onClick={() => play(line)}
        >
          <span className="grid size-14 place-items-center rounded-full bg-maroon text-white">
            <Icon name={on === line.id ? "pause" : "play"} className="size-7" />
          </span>
          <span className="min-w-0">
            <span className="block font-semibold">
              Hear {sounds === "man" ? "him" : "her"} in {byCode(code).name}
            </span>
            <Said code={code} className="mt-0.5 text-xl font-bold text-balance sm:text-2xl">
              {line.tracks[code]!.text}
            </Said>
          </span>
        </button>
      ))}
    </div>
  );
}
