"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { byCode, LANGUAGES } from "@/core/languages";
import type { LangCode } from "@/core/types";
import { channels, lineAt, loadShow, planTrack, POSTER, type Show } from "@/client/show";
import { ShowPlayer } from "@/client/showPlayer";
import { Call } from "./Call";
import { Caption } from "./Caption";
import { Hood, type HoodLine } from "./Hood";
import { Icon } from "./icons";
import { Innings } from "./Innings";
import { LanguageKey } from "./LanguageKey";
import { Native } from "./Native";
import { nameOf, PersonTag } from "./people";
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

  return (
    <>
      <div className="page pt-1 pb-4 sm:pt-2 sm:pb-5">
        <h1 className="text-[2.125rem] sm:text-[3.25rem] xl:text-[3.75rem]" style={{ fontWeight: 800, fontStretch: "88%" }}>
          One commentary box, every Indian language
        </h1>
        <p className="mt-1.5 max-w-[100ch] text-lg text-pretty">
          Two people call this match in English. Pick a language and hear them both in it, in step with the picture.
        </p>
      </div>
      {show ? (
        <Player show={show} simulated={Boolean(simulated)} onKey={onKey} />
      ) : (
        <div className="page pb-16">
          <div className="grid aspect-video place-items-center rounded-2xl bg-maroon p-6 text-center text-white lg:aspect-[2/1]">
            {show === null ? (
              <div>
                <p className="text-xl font-semibold">The sample match could not load.</p>
                <p className="mt-1 mb-4 text-blush">Reload the page, or try it with your own voice.</p>
                <a href="#mic" className="go">
                  <Icon name="mic" className="size-6" />
                  Commentate
                </a>
              </div>
            ) : (
              <p className="text-blush">Loading the match</p>
            )}
          </div>
        </div>
      )}
    </>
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

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

function Player({ show, simulated, onKey }: { show: Show; simulated: boolean; onKey: () => void }) {
  const [lang, setLang] = useState(() => preferred(show));
  const [playing, setPlaying] = useState(false);
  const [begun, setBegun] = useState(false);
  const [broken, setBroken] = useState(false);
  const [atMs, setAtMs] = useState(0);
  const [lengthMs, setLengthMs] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const picture = useRef<HTMLDivElement>(null);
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
        id: l.id, startMs: l.startMs, endMs: l.endMs, person: l.person, origin: "voice", heard: l.heard, moment: l.moment, heardLang: show.source, errors: [],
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
  };

  const plan = useMemo(() => planTrack(show, lang), [show, lang]);
  const shown = begun ? lineAt(show, lang, plan, atMs) : null;
  // Between lines the last one stays, so the page never goes blank. Before the match starts, it shows the wicket.
  const said = begun ? show.lines.findLast((l) => l.startMs <= atMs) : show.lines.findLast((l) => l.moment === "peak");
  const line = shown?.line ?? said ?? show.lines[0];
  const text = shown?.text ?? line.tracks[lang]?.text ?? line.heard;
  const person = show.people?.find((p) => p.id === line.person);

  return (
    <>
      <div className="page pb-10 sm:pb-14">
        <div className="flex flex-col overflow-hidden rounded-2xl bg-maroon text-white">
          <div className="contents lg:grid lg:grid-cols-[minmax(0,1fr)_23rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
            <div ref={picture} className="picture stage">
              <video
                ref={video}
                src={`${show.video}${POSTER}`}
                playsInline
                preload="metadata"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onSeeked={(e) => setAtMs(e.currentTarget.currentTime * 1000)}
                onLoadedMetadata={(e) => setLengthMs(e.currentTarget.duration * 1000)}
                onError={() => setBroken(true)}
              />
              {broken ? (
                <p className="absolute inset-0 grid place-items-center bg-night p-6 text-center">
                  The video could not load. Check your connection and reload the page.
                </p>
              ) : begun ? (
                <button type="button" className="absolute inset-0" onClick={toggle}>
                  <span className="sr-only">{playing ? "Pause" : "Play"}</span>
                </button>
              ) : (
                <div className="absolute inset-0 grid place-items-center">
                  <button type="button" className="go shadow-[0_8px_32px_rgb(49_5_24/0.55)]" onClick={() => play()}>
                    <Icon name="play" className="size-7" />
                    <span>
                      Play in <Native code={lang} />
                    </span>
                  </button>
                </div>
              )}
              {shown && (
                <div className="only-fullscreen">
                  <Caption code={lang} text={shown.text} progress={shown.progress} lateMs={shown.lateMs} />
                </div>
              )}
            </div>

            <section aria-label="Languages" className="order-last flex flex-col justify-center gap-2 p-3 sm:p-5 lg:order-none lg:py-2">
              <h2 className="px-3 text-xl">Hear it in</h2>
              <div className="grid grid-cols-3 gap-0.5 sm:grid-cols-4 lg:grid-cols-2">
                {list.spoken.map((c) => (
                  <LanguageKey key={c} code={c} on={c === lang} onPress={() => choose(c)} />
                ))}
              </div>
              {list.captions.length > 0 && (
                <label className="flex items-center gap-3 px-3 text-blush">
                  <span className="flex-none">Read it in</span>
                  <select
                    className="field"
                    value={list.captions.includes(lang) ? lang : ""}
                    onChange={(e) => e.target.value && choose(e.target.value as LangCode)}
                  >
                    <option value="">{list.captions.length} more languages</option>
                    {list.captions.map((c) => (
                      <option key={c} value={c}>
                        {byCode(c).name}, {byCode(c).native}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </section>
          </div>

          <Call
            code={lang}
            text={text}
            progress={shown ? shown.progress : 1}
            moment={line.moment}
            className="min-h-40 px-4 py-3 sm:min-h-40 sm:px-7"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {person && <PersonTag person={person.id} label={nameOf(person.sounds, person.id)} speaking={playing && Boolean(shown)} />}
              {lang !== show.source && <p className="text-[0.9375rem] opacity-85">{line.heard}</p>}
            </div>
          </Call>

          <div className="flex items-center gap-2 bg-night px-2 py-2 sm:gap-3 sm:px-4">
            <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={toggle} className="grid size-12 flex-none place-items-center rounded-full hover:bg-wine">
              <Icon name={playing ? "pause" : "play"} className="size-7" />
            </button>
            <Innings show={show} atMs={atMs} lengthMs={lengthMs} onSeek={seek} onJump={jump} />
            <span className="hidden flex-none text-blush tabular-nums sm:block">
              {clock(atMs)} / {clock(lengthMs)}
            </span>
            <button
              type="button"
              aria-label="Full screen"
              className="hidden size-12 flex-none place-items-center rounded-full hover:bg-wine sm:grid"
              onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : picture.current?.requestFullscreen?.())}
            >
              <Icon name="expand" className="size-6" />
            </button>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
          <p className="text-xl font-semibold text-pretty sm:text-2xl">Now you call it. Speak any of 23 languages.</p>
          <a href="#mic" className="go dark">
            <Icon name="mic" className="size-6" />
            Take the mic
          </a>
        </div>
      </div>

      <Story show={show} lang={lang} onKey={onKey} />

      <div className="bg-maroon text-white">
        <div className="page py-6">
          <Hood
            lines={hood}
            lang={lang}
            simulated={simulated}
            title="Every line of this match, in every language"
            empty="No lines in this match."
            note="Nothing here was edited by hand. Open a line to see what each language said and whether it passed the fact check first time."
          />
          <footer className="flex flex-wrap justify-between gap-x-8 gap-y-2 border-t border-seam/50 pt-5 text-[0.9375rem] text-blush">
            <a href={show.credit.url} className="max-w-[70ch] underline-offset-4 hover:underline">
              {show.credit.text}
            </a>
            <a href="https://github.com/adityasarade/harbhasha-live" className="underline underline-offset-4">
              Source code on GitHub
            </a>
          </footer>
        </div>
      </div>
    </>
  );
}

