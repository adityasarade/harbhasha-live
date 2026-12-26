"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { byCode, LANGUAGES } from "@/core/languages";
import type { LangCode } from "@/core/types";
import { channels, lineAt, loadShow, planTrack, POSTER, thumbOf, type Show, type ShowLine } from "@/client/show";
import { ShowPlayer } from "@/client/showPlayer";
import { Call } from "./Call";
import { Hood, type HoodLine } from "./Hood";
import { Icon } from "./icons";
import { LanguageKey } from "./LanguageKey";
import { Native, Said } from "./Native";
import { Bars, nameOf } from "./people";
import { clock, playName, Scrub } from "./Scrub";
import { Story } from "./Story";

/** `simulated` is null until the page knows which transport it has. */
export function Watch({ simulated, onKey }: { simulated: boolean | null; onKey: () => void }) {
  const [show, setShow] = useState<Show | null | undefined>();

  useEffect(() => {
    if (simulated === null) return;
    let on = true;
    const load =
      process.env.NODE_ENV !== "production" && simulated ? import("@/client/fake").then((m) => m.fakeShow()) : loadShow();
    void load.then((s) => on && setShow(s));
    return () => {
      on = false;
    };
  }, [simulated]);

  if (show) return <Player show={show} simulated={Boolean(simulated)} onKey={onKey} />;
  return (
    <div className="cinema">
      <div className="screen" />
      <div className="over">
        <div className="page pt-4 pb-10">
          {show === null ? (
            <>
              <h1 className="text-3xl sm:text-5xl">The sample match could not load</h1>
              <p className="mt-3 mb-6 text-lg text-muted">Reload the page, or try it with your own voice.</p>
              <a href="#mic" className="go">
                <Icon name="mic" />
                Commentate
              </a>
            </>
          ) : (
            <p className="text-lg text-muted">Loading the match</p>
          )}
        </div>
      </div>
    </div>
  );
}

function preferred(show: Show): LangCode {
  const spoken = channels(show).filter((c) => c.spoken && c.lang !== show.source);
  for (const want of navigator.languages ?? []) {
    const match = spoken.find((c) => c.lang.split("-")[0] === want.split("-")[0]);
    if (match) return match.lang;
  }
  return spoken.find((c) => c.lang === "hi-IN")?.lang ?? spoken[0]?.lang ?? show.source;
}

/** How long the controls stay after the last touch. */
const IDLE_MS = 2500;

function Player({ show, simulated, onKey }: { show: Show; simulated: boolean; onKey: () => void }) {
  const [lang, setLang] = useState(() => preferred(show));
  const [playing, setPlaying] = useState(false);
  const [begun, setBegun] = useState(false);
  const [broken, setBroken] = useState(false);
  const [atMs, setAtMs] = useState(0);
  const [lengthMs, setLengthMs] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const [idle, setIdle] = useState(false);
  const cinema = useRef<HTMLDivElement>(null);
  const stir = useRef<ReturnType<typeof setTimeout>>(undefined);
  const player = useRef<ShowPlayer | null>(null);
  const firstLang = useRef(lang);

  const list = useMemo(() => {
    const have = new Map(channels(show).map((c) => [c.lang, c.spoken]));
    const order = LANGUAGES.filter((l) => have.has(l.code)).map((l) => l.code);
    return { spoken: order.filter((c) => have.get(c)), captions: order.filter((c) => !have.get(c)) };
  }, [show]);

  const hood = useMemo<HoodLine[]>(
    () =>
      show.lines.map((l) => ({
        id: l.id, startMs: l.startMs, endMs: l.endMs, person: l.person, origin: "voice", heard: l.heard, moment: l.moment, kind: l.kind, heardLang: show.source, errors: [],
        results: Object.fromEntries(
          Object.entries(l.tracks)
            .filter(([code]) => code !== show.source)
            .map(([code, t]) => [code, { text: t.text, status: t.status }]),
        ),
      })),
    [show],
  );

  useEffect(() => {
    const p = new ShowPlayer(show, video.current!, firstLang.current);
    player.current = p;
    return () => p.close();
  }, [show]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setAtMs((video.current?.currentTime ?? 0) * 1000), 80);
    return () => clearInterval(timer);
  }, [playing]);

  useEffect(() => () => clearTimeout(stir.current), []);
  const wake = () => {
    setIdle(false);
    clearTimeout(stir.current);
    stir.current = setTimeout(() => setIdle(true), IDLE_MS);
  };

  const play = (from = atMs) => {
    if (!begun) player.current?.seek(from);
    setBegun(true);
    player.current?.play().catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === "AbortError")) setBegun(false);
    });
  };
  const toggle = () => (playing ? player.current?.pause() : play());
  const choose = (code: LangCode) => {
    setLang(code);
    player.current?.setLang(code);
    // The first tap on a language is also the tap that starts the match.
    if (!begun) play();
  };
  const seek = (ms: number) => {
    player.current?.seek(ms);
    setAtMs(ms);
  };
  /** From a marker: go there and play, a breath before the line. */
  const jump = (ms: number) => {
    const from = Math.max(0, ms - 900);
    seek(from);
    play(from);
    cinema.current?.scrollIntoView({ block: "nearest" });
  };

  const plan = useMemo(() => planTrack(show, lang), [show, lang]);
  const shown = begun ? lineAt(show, lang, plan, atMs) : null;
  const now = show.lines.findLast((l) => l.startMs <= atMs);
  // Under the picture, on a phone, the last line stays until the next. Over the picture it clears.
  const held = shown ?? (now?.tracks[lang] ? { line: now, text: now.tracks[lang].text, progress: 1 } : null);
  const person = show.people?.find((p) => p.id === held?.line.person);

  return (
    <>
      <div
        ref={cinema}
        className="cinema"
        data-idle={(playing && idle) || undefined}
        onPointerMove={wake}
        onPointerDown={wake}
        onKeyDown={wake}
      >
        <div className="screen">
          <video
            ref={video}
            src={`${show.video}${POSTER}`}
            playsInline
            preload="metadata"
            onPlay={() => {
              setPlaying(true);
              wake();
            }}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onSeeked={(e) => setAtMs(e.currentTarget.currentTime * 1000)}
            onLoadedMetadata={(e) => setLengthMs(e.currentTarget.duration * 1000)}
            onError={() => setBroken(true)}
          />
          {broken ? (
            <p className="absolute inset-0 z-1 grid place-items-center p-6 text-center">
              The video could not load. Check your connection and reload the page.
            </p>
          ) : (
            <button type="button" className="absolute inset-0" onClick={toggle}>
              <span className="sr-only">{playing ? "Pause" : "Play"}</span>
            </button>
          )}
        </div>

        {begun ? (
          <div className="over">
            <div className="page pt-3 pb-2 lg:pb-3">
              <div className="min-h-34 lg:min-h-0 lg:max-w-[52rem] lg:pb-3">
                {held && (
                  <div className={shown ? undefined : "lg:hidden"}>
                    <p className="mb-1.5 flex items-center gap-2.5 text-[0.9375rem] text-white/80">
                      {person && <Bars person={person.id} speaking={playing && Boolean(shown)} />}
                      <span className="line-clamp-2">{lang === show.source ? person && nameOf(person.sounds, person.id) : held.line.heard}</span>
                    </p>
                    <Call code={lang} text={held.text} progress={held.progress} />
                  </div>
                )}
              </div>
              <div className="controls">
                <Scrub show={show} atMs={atMs} lengthMs={lengthMs} onSeek={seek} onJump={jump} />
                <div className="flex items-center gap-1">
                  <Control icon={playing ? "pause" : "play"} label={playing ? "Pause" : "Play"} onPress={toggle} className="-ml-2.5" />
                  <Control icon="back" label="Back 5 seconds" onPress={() => seek(Math.max(0, atMs - 5000))} />
                  <Control icon="forward" label="Forward 5 seconds" onPress={() => seek(Math.min(lengthMs, atMs + 5000))} />
                  <span className="ml-1 text-[0.9375rem] whitespace-nowrap text-white/80 tabular-nums">
                    {clock(atMs)}
                    <span className="max-sm:hidden"> / {clock(lengthMs)}</span>
                  </span>
                  <label className="ml-auto flex items-center gap-2">
                    <Icon name="sound" />
                    <span className="sr-only">Language</span>
                    <select className="native min-h-11 max-w-36 bg-transparent font-semibold" value={lang} onChange={(e) => choose(e.target.value as LangCode)}>
                      {[
                        { label: "Listen in", codes: list.spoken },
                        { label: "Read in", codes: list.captions },
                      ].map((g) => (
                        <optgroup key={g.label} label={g.label} className="bg-panel">
                          {g.codes.map((c) => (
                            <option key={c} value={c}>
                              {byCode(c).native}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  <Control
                    icon="expand"
                    label="Full screen"
                    className="-mr-2.5 max-lg:hidden"
                    onPress={() => void (document.fullscreenElement ? document.exitFullscreen() : cinema.current?.requestFullscreen?.())}
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="over">
            <div className="page pt-5 pb-5 lg:pb-9">
              <h1 className="max-w-[16ch] text-[2.5rem] sm:text-6xl xl:text-7xl">Hear the match in your language</h1>
              <p className="mt-3 max-w-[56ch] text-lg text-pretty text-white/85">
                Aythorpe Roding v Terling, the last four overs. Two people call it in English. Pick a language and hear them both in it, in step
                with the picture.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button type="button" className="go" onClick={() => play()}>
                  <Icon name="play" className="size-6" />
                  <span>
                    Play in <Native code={lang} />
                  </span>
                </button>
                <a href="#mic" className="plain min-h-13! px-6! text-lg">
                  <Icon name="mic" />
                  Commentate yourself
                </a>
              </div>
            </div>
          </div>
        )}
      </div>

      <section aria-label="Languages" className="rail pt-2 pb-3">
        <Channels label="Listen in" codes={list.spoken} lang={lang} onPick={choose} />
        <Channels label="Read in" codes={list.captions} lang={lang} onPick={choose} small />
      </section>

      <section aria-labelledby="lines" className="pt-10 sm:pt-14">
        <div className="page">
          <h2 id="lines" className="text-2xl sm:text-[1.75rem]">
            Every line of the match
          </h2>
        </div>
        <ol className="rail snap-x gap-4! pt-4">
          {show.lines.map((l) => (
            <li key={l.id} className="w-64 flex-none snap-start sm:w-72">
              <LineCard line={l} lang={lang} on={begun && now?.id === l.id} onPress={() => jump(l.startMs)} />
            </li>
          ))}
        </ol>
      </section>

      <Story show={show} lang={lang} onKey={onKey} />

      <div className="page pb-8">
        <div className="border-t border-edge pt-3">
          <Hood
            lines={hood}
            lang={lang}
            simulated={simulated}
            title="Every line, in every language, with its fact check"
            empty="No lines in this match."
            note="None of these lines was edited by hand. Open one to see what each language said and whether it passed the fact check first time."
          />
        </div>
        <footer className="flex flex-wrap justify-between gap-x-8 gap-y-2 border-t border-edge pt-5 text-[0.9375rem] text-muted">
          <a href={show.credit.url} className="max-w-[70ch] underline-offset-4 hover:underline">
            {show.credit.text}
          </a>
          <a href="https://github.com/adityasarade/harbhasha-live" className="underline underline-offset-4">
            Source code on GitHub
          </a>
        </footer>
      </div>
    </>
  );
}

function Control({ icon, label, onPress, className = "" }: { icon: "play" | "pause" | "back" | "forward" | "expand"; label: string; onPress: () => void; className?: string }) {
  return (
    <button type="button" aria-label={label} className={`grid size-11 flex-none place-items-center rounded-lg hover:bg-white/15 ${className}`} onClick={onPress}>
      <Icon name={icon} className={icon === "play" || icon === "pause" ? "size-7" : "size-5.5"} />
    </button>
  );
}

function Channels({
  label, codes, lang, onPick, small,
}: { label: string; codes: LangCode[]; lang: LangCode; onPick: (code: LangCode) => void; small?: boolean }) {
  if (!codes.length) return null;
  return (
    <div className="flex-none pr-6" role="group" aria-label={label}>
      <h2 className="mb-1.5 text-[0.9375rem] font-medium! text-muted">{label}</h2>
      <div className="flex gap-2">
        {codes.map((c) => (
          <LanguageKey key={c} code={c} small={small} on={c === lang} onPress={() => onPick(c)} className="min-w-26" />
        ))}
      </div>
    </div>
  );
}

/** One line of commentary, as an episode to jump to. */
function LineCard({ line, lang, on, onPress }: { line: ShowLine; lang: LangCode; on: boolean; onPress: () => void }) {
  const name = playName(line);
  return (
    <button type="button" className="group w-full text-left" aria-current={on || undefined} onClick={onPress}>
      <span className={`relative block aspect-video overflow-hidden rounded-lg bg-panel ${on ? "outline-2 outline-offset-3 outline-white" : ""}`}>
        {/* Small stills that are already the right size. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbOf(line)} alt="" loading="lazy" className="size-full object-cover" />
        <span className="absolute inset-0 grid place-items-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Icon name="play" className="size-10" />
        </span>
        {name && <span className="absolute top-2 left-2 rounded bg-live px-2 text-sm leading-6 font-semibold">{name}</span>}
        <span className="absolute right-2 bottom-2 rounded bg-black/75 px-1.5 text-sm leading-6 tabular-nums">{clock(line.startMs)}</span>
      </span>
      <Said code={line.tracks[lang] ? lang : "en-IN"} className="mt-2.5 line-clamp-3 font-medium text-pretty">
        {line.tracks[lang]?.text ?? line.heard}
      </Said>
    </button>
  );
}
