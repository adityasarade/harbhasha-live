"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { byCode, LANGUAGES } from "@/core/languages";
import type { LangCode } from "@/core/types";
import { channels, lineAt, loadShow, planTrack, POSTER, type Show } from "@/client/show";
import { ShowPlayer } from "@/client/showPlayer";
import { Caption } from "./Caption";
import { Hood, type HoodLine } from "./Hood";
import { Icon } from "./icons";
import { LanguageKey } from "./LanguageKey";
import { Native, Said } from "./Native";

/** `simulated` is null until the page knows which transport it has. */
export function Watch({ simulated }: { simulated: boolean | null }) {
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

  if (show) return <Player show={show} simulated={Boolean(simulated)} />;
  return (
    <div className="grid gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(20rem,1fr)]">
      <Heading />
      <div className="picture grid place-items-center p-6 text-center lg:col-start-1 lg:row-span-2 lg:row-start-1">
        {show === null ? (
          <div>
            <p className="text-xl font-semibold">The sample match is not here yet.</p>
            <p className="mt-1 mb-4 text-sky">You can still try it with your own voice.</p>
            <a href="#mic" className="go">
              <Icon name="mic" className="size-6" />
              Take the mic
            </a>
          </div>
        ) : (
          <p className="text-sky">Loading the match</p>
        )}
      </div>
    </div>
  );
}

function Heading() {
  return (
    <div className="lg:col-start-2">
      <h1 className="text-[2rem] sm:text-5xl">Hear the match in your language</h1>
      <p className="mt-1.5 text-pretty text-sky sm:text-lg">One person commentates. Pick a language and the voice changes.</p>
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

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

function Player({ show, simulated }: { show: Show; simulated: boolean }) {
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
        id: l.id, startMs: l.startMs, endMs: l.endMs, origin: "voice", heard: l.heard, moment: l.moment, heardLang: show.source, errors: [],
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
    const timer = setInterval(() => setAtMs((video.current?.currentTime ?? 0) * 1000), 100);
    return () => clearInterval(timer);
  }, [playing]);

  const play = () => {
    if (!begun) player.current?.seek(atMs);
    setBegun(true);
    player.current?.play().catch((e: unknown) => {
      if (!(e instanceof DOMException && e.name === "AbortError")) setBegun(false);
    });
  };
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

  const plan = useMemo(() => planTrack(show, lang), [show, lang]);
  const shown = begun ? lineAt(show, lang, plan, atMs) : null;

  return (
    <div className="grid gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(20rem,1fr)] lg:grid-rows-[auto_auto_1fr]">
      <Heading />

      <section aria-label={show.title} className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
        <div ref={picture} className="picture">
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
            <p className="absolute inset-0 grid place-items-center bg-ink p-6 text-center">
              The video could not load. Check your connection and reload the page.
            </p>
          ) : (
            <>
              {begun && (
                <button type="button" className="absolute inset-0" onClick={() => (playing ? player.current?.pause() : play())}>
                  <span className="sr-only">{playing ? "Pause" : "Play"}</span>
                </button>
              )}
              {!begun && (
                <div className="absolute inset-0 grid place-items-center">
                  <button type="button" className="go shadow-lg shadow-ink/50" onClick={play}>
                    <Icon name="play" className="size-7" />
                    <span>
                      Play in <Native code={lang} />
                    </span>
                  </button>
                </div>
              )}
              {shown && <Caption code={lang} text={shown.text} progress={shown.progress} lateMs={shown.lateMs} />}
            </>
          )}
        </div>

        <div className="mt-2 flex items-center gap-2">
          <IconButton label={playing ? "Pause" : "Play"} icon={playing ? "pause" : "play"} onClick={() => (playing ? player.current?.pause() : play())} />
          <input
            type="range"
            aria-label="Position in the match"
            aria-valuetext={clock(atMs)}
            min={0}
            max={Math.max(1, lengthMs)}
            step={100}
            value={Math.min(atMs, lengthMs)}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <span className="flex-none text-sky tabular-nums">
            {clock(atMs)} / {clock(lengthMs)}
          </span>
          <IconButton
            label="Full screen"
            icon="expand"
            className="hidden sm:grid"
            onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : picture.current?.requestFullscreen?.())}
          />
        </div>

        {lang !== show.source && shown && (
          <div className="mt-1 hidden lg:block">
            <p className="text-sm text-sky">What the commentator said in {byCode(show.source).name}</p>
            <Said code={show.source} className="text-lg">
              {shown.line.heard}
            </Said>
          </div>
        )}

        <p className="mt-2 text-sm text-sky">
          {show.title}.{" "}
          <a href={show.credit.url} className="underline underline-offset-2">
            {show.credit.text}
          </a>
        </p>
      </section>

      <section aria-label="Languages" className="lg:col-start-2 lg:row-span-2 lg:row-start-2">
        <h2 className="mb-2 text-xl">Voice and captions</h2>
        <div className="grid grid-cols-3 gap-2">
          {list.spoken.map((c) => (
            <LanguageKey key={c} code={c} on={c === lang} onPress={() => choose(c)} />
          ))}
        </div>
        {list.captions.length > 0 && (
          <>
            <h2 className="mt-4 mb-2 text-xl">Captions only</h2>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-3">
              {list.captions.map((c) => (
                <LanguageKey key={c} code={c} small on={c === lang} onPress={() => choose(c)} />
              ))}
            </div>
          </>
        )}
      </section>

      <div className="mt-4 min-w-0 lg:col-start-1 lg:row-start-3">
        <Hood
          lines={hood}
          lang={lang}
          simulated={simulated}
          empty="No lines in this match."
          note="Every line is checked against what the commentator said before it airs. Open one to see each language and how it did."
        />
      </div>
    </div>
  );
}

function IconButton({
  label, icon, className = "grid", onClick,
}: { label: string; icon: "play" | "pause" | "expand"; className?: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={`size-11 flex-none place-items-center rounded-lg hover:bg-deep ${className}`}>
      <Icon name={icon} className="size-6" />
    </button>
  );
}
