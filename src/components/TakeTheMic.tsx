"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { byCode, LANGUAGES } from "@/core/languages";
import type { LangCode } from "@/core/types";
import { captionFor } from "@/client/liveLines";
import { LiveSession, type Notice } from "@/client/liveSession";
import { DEFAULT_SETTINGS, type Settings } from "@/client/settings";
import { POSTER, SAMPLE_CLIP } from "@/client/show";
import type { Transport } from "@/client/transport";
import { Caption } from "./Caption";
import { HoldRail } from "./HoldRail";
import { Hood } from "./Hood";
import { Icon } from "./icons";
import { LanguagePicker } from "./LanguagePicker";
import { Native } from "./Native";
import { NoticeBar } from "./NoticeBar";
import { Options } from "./Options";

export function TakeTheMic({ transport }: { transport: Transport }) {
  const [source, setSource] = useState<LangCode | "auto">("auto");
  const [targets, setTargets] = useState<LangCode[]>(["hi-IN", "ta-IN", "bn-IN"]);
  const [chosen, setListenTo] = useState<LangCode>("hi-IN");
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [clip, setClip] = useState<{ url: string; own: boolean }>({ url: SAMPLE_CLIP, own: false });
  const [clipBroken, setClipBroken] = useState(false);
  const [silent, setSilent] = useState(false);
  const [early, setEarly] = useState<Notice | null>(null);
  const [allowVoiceCloning, setAllowVoiceCloning] = useState(false);
  const [text, setText] = useState("");
  const listenTo = targets.includes(chosen) ? chosen : targets[0];

  const [session] = useState(() => new LiveSession(transport, { source, targets, listenTo, settings }));
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const live = useRef<HTMLVideoElement>(null);
  const held = useRef<HTMLVideoElement>(null);
  const pictures = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    session.update({ source, targets, listenTo, settings });
  }, [session, source, targets, listenTo, settings]);

  useEffect(() => {
    session.attach(live.current, held.current);
  }, [session, clip.url]);

  useEffect(() => () => session.dispose(), [session]);

  useEffect(() => {
    let on = true;
    transport.health().then(
      (h) => {
        if (!on) return;
        setAllowVoiceCloning(h.allowVoiceCloning === true);
        if (h.rupeesToday !== null && h.rupeesCap > 0 && h.rupeesToday >= h.rupeesCap) setEarly({ kind: "budget" });
      },
      () => {}, // The first line will say what is wrong, if anything is.
    );
    return () => {
      on = false;
    };
  }, [transport]);

  useEffect(() => () => void (clip.own && URL.revokeObjectURL(clip.url)), [clip]);

  const { phase, lines, holdMs } = snap;
  const busy = phase === "live" || phase === "draining";
  const notice = snap.notice ?? early;
  const waitMs = busy ? holdMs : settings.holdMs;

  const start = async (withMic: boolean) => {
    setEarly(null);
    session.setMuted(silent);
    const started = await session.start(withMic);
    // On a phone, bring both pictures into view.
    if (started && matchMedia("(max-width: 47.99rem)").matches) pictures.current?.scrollIntoView({ block: "start" });
    return started;
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const line = text.trim();
    if (!line) return;
    if (phase !== "live" && !(await start(false))) return;
    session.say(line);
    setText("");
  };
  const pickSource = (code: LangCode | "auto") => {
    setSource(code);
    if (code === "auto" || !targets.includes(code)) return;
    const rest = targets.filter((t) => t !== code);
    setTargets(rest.length ? rest : [code === "hi-IN" ? "en-IN" : "hi-IN"]);
  };

  const recent = lines.slice(-3).filter((l) => (l.results[listenTo]?.play?.lateMs ?? 0) > 1000);

  return (
    <>
      {notice && (
        <div className="sticky top-2 z-20 mb-4">
          <NoticeBar
            key={`${notice.kind}${notice.until ?? ""}`}
            notice={notice}
            onClose={() => {
              setEarly(null);
              session.dismiss();
            }}
          />
        </div>
      )}

      <div ref={pictures} className="grid gap-3 md:grid-cols-2 md:gap-x-6">
        <div className={busy ? "hidden md:block" : ""}>
          <h1 className="text-[1.875rem] lg:text-[2.75rem]">You commentate. They hear it in their language.</h1>
          <p className="mt-1.5 text-pretty text-sky sm:text-lg">
            On air runs {waitMs / 1000} seconds behind you, so every line can be translated, checked and spoken in time.
          </p>
        </div>

        <section aria-label="Live picture">
          <PictureTitle title="Live, what you see" on={phase === "live"} />
          <div className="picture">
            <video ref={live} key={`live-${clip.url}`} src={`${clip.url}${POSTER}`} muted loop playsInline preload="metadata" onError={() => setClipBroken(true)} />
            {clipBroken && <NoPicture />}
          </div>
        </section>

        <div className="md:order-last md:col-span-2">
          <HoldRail session={session} snap={snap} lang={listenTo} settings={settings} />
        </div>

        <section aria-label="On air picture">
          <PictureTitle title={`On air, ${waitMs / 1000} seconds later`} on={busy} saffron>
            <button
              type="button"
              aria-pressed={silent}
              className="flex min-h-9 items-center gap-1.5 rounded px-2 font-semibold hover:bg-deep"
              onClick={() => {
                setSilent(!silent);
                session.setMuted(!silent);
              }}
            >
              <Icon name={silent ? "silent" : "sound"} />
              {silent ? "Sound off" : "Sound on"}
            </button>
          </PictureTitle>
          <div className="picture">
            <video ref={held} key={`held-${clip.url}`} src={`${clip.url}${POSTER}`} muted loop playsInline preload="metadata" />
            {clipBroken && <NoPicture />}
            <OnAir session={session} lang={listenTo} />
          </div>
        </section>

        <div className="self-end md:col-start-2 md:row-start-1">
          <h2 className="mb-2 hidden text-xl md:block">Languages on air</h2>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Language you hear on air">
            {targets.map((t) => (
              <button key={t} type="button" className="key min-h-11 px-4!" aria-pressed={t === listenTo} onClick={() => setListenTo(t)}>
                <Native code={t} className="font-semibold" />
              </button>
            ))}
            <button type="button" className="plain" onClick={() => picker.current?.showModal()}>
              <Icon name="plus" />
              Add or remove
            </button>
          </div>
        </div>
      </div>

      {recent.length >= 2 && (
        <p role="status" className="mt-3 text-flag">
          Voices are arriving late. Use shorter lines, or choose a longer hold in the options.
        </p>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex flex-wrap items-center gap-3 bg-deep px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-8 sm:px-8 lg:flex-nowrap lg:gap-5">
        {phase === "live" || phase === "starting" ? (
          <button type="button" className={`go bg-white! lg:flex-none ${snap.micOn || phase === "starting" ? "flex-1" : "flex-none"}`} onClick={() => session.stop()}>
            <Icon name="stop" className="size-6" />
            {phase === "starting" ? "Waiting for the microphone" : "Stop"}
          </button>
        ) : (
          <button type="button" className="go flex-1 lg:flex-none" onClick={() => void start(true)}>
            <Icon name="mic" className="size-6" />
            {phase === "idle" ? "Start commentary" : "Start again"}
          </button>
        )}
        {snap.micOn && <Meter session={session} />}
        {phase === "draining" && (
          <p role="status" className="basis-full lg:basis-auto">
            You have stopped. The last lines are going out.
          </p>
        )}
        {(phase === "idle" || phase === "ended") && (
          <label className="flex basis-full items-center gap-2 sm:flex-1 sm:basis-auto">
            <span className="flex-none text-sky">You speak</span>
            <select className="field" value={source} onChange={(e) => pickSource(e.target.value as LangCode | "auto")}>
              <option value="auto">Any language, detect it</option>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native === l.name ? l.name : `${l.name}, ${l.native}`}
                </option>
              ))}
            </select>
          </label>
        )}
        <form
          className={`min-w-0 gap-2 lg:flex lg:flex-1 lg:basis-0 ${snap.micOn ? "hidden" : phase === "live" ? "flex flex-1" : "flex basis-full"}`}
          onSubmit={(e) => void submit(e)}>
          <input
            className="field"
            aria-label="Type a line of commentary"
            placeholder={phase === "live" ? "Type a line" : "No microphone? Type a line"}
            maxLength={400}
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={phase === "starting" || phase === "draining"}
          />
          <button type="submit" className="plain" disabled={!text.trim() || phase === "starting" || phase === "draining"}>
            Send
          </button>
        </form>
      </div>

      <p className="mt-3 max-w-[75ch] text-sm text-sky">
        Wear earphones so the microphone does not pick up the voice on air. Your speech is sent to Sarvam to be written down and
        translated.
      </p>

      <div className="mt-8">
        <Options
          transport={transport}
          allowVoiceCloning={allowVoiceCloning}
          settings={settings}
          onChange={setSettings}
          targets={targets}
          locked={phase !== "idle" && phase !== "ended"}
          clip={clip}
          onClip={(file) => {
            setClipBroken(false);
            setClip(file ? { url: URL.createObjectURL(file), own: true } : { url: SAMPLE_CLIP, own: false });
          }}
        />
        <Hood
          lines={[...lines].reverse()}
          lang={listenTo}
          simulated={transport.simulated}
          empty="Say a line and it appears here."
          note="What was heard, what each language said, and how each version did in the fact check. Times count from when the server got the line. Newest first."
        />
      </div>
      {!clip.own && (
        <p className="mt-2 text-sm text-sky">
          <a
            className="underline underline-offset-2"
            href="https://commons.wikimedia.org/wiki/File:Aythorpe_Roding_CC_v_Terling_CC,_Essex,_England_Video_1_batsman_clean_bowled_out.webm"
          >
            Footage: Acabashi, Wikimedia Commons, CC BY-SA 4.0. Edited.
          </a>
        </p>
      )}

      <LanguagePicker sheet={picker} targets={targets} source={source} settings={settings} onChange={setTargets} />
      <span className="sr-only" aria-live="polite">
        {busy ? `On air in ${byCode(listenTo).name}` : ""}
      </span>
    </>
  );
}

function PictureTitle({ title, on, saffron, children }: { title: string; on: boolean; saffron?: boolean; children?: React.ReactNode }) {
  return (
    <div className="mb-1 flex min-h-9 items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-lg">
        <span className={`size-3 rounded-full border-2 ${on ? (saffron ? "border-saffron bg-saffron" : "border-white bg-white") : "border-line"}`} />
        {title}
      </h2>
      {children}
    </div>
  );
}

const NoPicture = () => (
  <p className="absolute inset-0 grid place-items-center bg-ink p-6 text-center text-sky">
    This clip could not load. You can still commentate, or choose your own clip in the options.
  </p>
);

/** The countdown before the held picture starts, then its captions. */
function OnAir({ session, lang }: { session: LiveSession; lang: LangCode }) {
  const [now, setNow] = useState(0);
  const { phase, lines, holdMs } = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const running = phase === "live" || phase === "draining";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(session.nowMs()), 100);
    return () => clearInterval(timer);
  }, [session, running]);

  if (!running) return null;
  if (now < holdMs) {
    return (
      <div className="absolute inset-0 grid place-items-center bg-ink/75 text-center">
        <p className="text-xl font-semibold sm:text-2xl">
          On air in <span className="tabular-nums">{Math.ceil((holdMs - now) / 1000)}</span>
        </p>
      </div>
    );
  }
  const caption = captionFor(lines, lang, now, holdMs);
  return caption && <Caption code={lang} text={caption.text} progress={caption.progress} lateMs={caption.lateMs} compact />;
}

function Meter({ session }: { session: LiveSession }) {
  const bar = useRef<HTMLSpanElement>(null);
  const [talking, setTalking] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => {
      const { level, openSinceMs } = session.meter();
      if (bar.current) bar.current.style.transform = `scaleX(${level})`;
      setTalking(openSinceMs !== null);
    }, 60);
    return () => clearInterval(timer);
  }, [session]);
  return (
    <div className="min-w-28 flex-1">
      <p>{talking ? "Hearing you" : "Listening"}</p>
      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-ink">
        <span ref={bar} className="block h-full origin-left bg-saffron" style={{ transform: "scaleX(0)" }} />
      </span>
    </div>
  );
}
