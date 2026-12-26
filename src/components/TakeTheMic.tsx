"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { byCode, LANGUAGES } from "@/core/languages";
import { MAX_PEOPLE, type Person, type Sounds } from "@/core/speakers";
import type { LangCode } from "@/core/types";
import { captionFor } from "@/client/liveLines";
import { getKey } from "@/client/ownKey";
import { LiveSession, type Notice } from "@/client/liveSession";
import { DEFAULT_SETTINGS, MAX_LIVE, MAX_LIVE_OWN, type Settings } from "@/client/settings";
import { POSTER, SAMPLE_CLIP } from "@/client/show";
import { LATE_MS } from "@/client/timeline";
import type { Transport } from "@/client/transport";
import { Call } from "./Call";
import { HoldRail } from "./HoldRail";
import { Hood } from "./Hood";
import { Icon } from "./icons";
import { LanguagePicker } from "./LanguagePicker";
import { Native } from "./Native";
import { NoticeBar } from "./NoticeBar";
import { Options } from "./Options";
import { colourOf, nameOf, PersonTag } from "./people";

export function TakeTheMic({ transport, own, onKey }: { transport: Transport; own: boolean; onKey: () => void }) {
  const [source, setSource] = useState<LangCode | "auto">("auto");
  const [wanted, setTargets] = useState<LangCode[]>(["hi-IN", "ta-IN", "bn-IN"]);
  const max = own ? MAX_LIVE_OWN : MAX_LIVE;
  const targets = useMemo(() => wanted.slice(0, max), [wanted, max]);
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
  const setup = useRef<HTMLDialogElement>(null);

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
        if (h.rupeesToday !== null && h.rupeesCap > 0 && h.rupeesToday >= h.rupeesCap && !getKey()) setEarly({ kind: "budget" });
      },
      () => {}, // The first line will say what is wrong, if anything is.
    );
    return () => {
      on = false;
    };
  }, [transport]);

  useEffect(() => () => void (clip.own && URL.revokeObjectURL(clip.url)), [clip]);

  const { phase, lines, holdMs, people } = snap;
  const busy = phase === "live" || phase === "draining";
  // A key added since then answers the early warning.
  const notice = snap.notice ?? (own ? null : early);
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

  const idle = phase === "idle" || phase === "ended";
  const recent = lines.slice(-3).filter((l) => (l.results[listenTo]?.play?.lateMs ?? 0) > 1000);

  return (
    <div className="page">
      {notice && (
        <div className="sticky top-2 z-20 mb-4">
          <NoticeBar
            key={`${notice.kind}${notice.until ?? ""}`}
            notice={notice}
            onKey={onKey}
            onClose={() => {
              setEarly(null);
              session.dismiss();
            }}
          />
        </div>
      )}

      {idle && (
        <div className="pt-1 pb-4 sm:pt-2 sm:pb-5">
          <h1 className="text-[2.25rem] sm:text-[3.25rem]" style={{ fontWeight: 800, fontStretch: "88%" }}>
            You call it, they hear it in their language
          </h1>
          <p className="mt-1.5 max-w-[110ch] text-lg text-pretty text-blush">
            Commentate alone or with a friend. On air runs {waitMs / 1000} seconds behind you, so every line can be called afresh, checked and spoken.
          </p>
        </div>
      )}

      <div ref={pictures} className="overflow-hidden rounded-2xl bg-night">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_23rem]">
          <section aria-label="On air" className="relative">
            <div className="picture stage low">
              <video ref={held} key={`held-${clip.url}`} src={`${clip.url}${POSTER}`} muted loop playsInline preload="metadata" />
              {clipBroken && <NoPicture />}
              <Countdown session={session} />
            </div>
            <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2 sm:inset-x-4 sm:top-4">
              <h2 className={`rounded-full px-3 py-1 text-base ${busy ? "bg-cherry" : "bg-night/85"}`} style={{ fontWeight: 650 }}>
                On air, {waitMs / 1000} seconds behind
              </h2>
              <button
                type="button"
                aria-pressed={silent}
                className="flex min-h-9 items-center gap-1.5 rounded-full bg-night/85 px-3 font-semibold hover:bg-night"
                onClick={() => {
                  setSilent(!silent);
                  session.setMuted(!silent);
                }}
              >
                <Icon name={silent ? "silent" : "sound"} />
                {silent ? "Sound off" : "Sound on"}
              </button>
            </div>
          </section>

          <div className="grid content-start gap-5 p-4 max-lg:order-first sm:max-lg:grid-cols-2 sm:p-5">
            <section aria-label="Live picture">
              <div className="picture rounded-lg">
                <video ref={live} key={`live-${clip.url}`} src={`${clip.url}${POSTER}`} muted loop playsInline preload="metadata" onError={() => setClipBroken(true)} />
                {clipBroken && <NoPicture />}
                <h2 className="absolute top-2 left-2 rounded-full bg-night/85 px-2.5 py-0.5 text-[0.9375rem]" style={{ fontWeight: 650 }}>
                  Your picture, live
                </h2>
              </div>
            </section>
            <Box people={people} crew={settings.crew} onCrew={(crew) => setSettings((s) => ({ ...s, crew }))} onSet={(id, sounds) => session.setPerson(id, sounds)} />
          </div>
        </div>

        <OnAirCall session={session} lang={listenTo} waitMs={waitMs} />

        <div className="px-4 pt-3 pb-4 sm:px-6">
          <HoldRail session={session} snap={snap} lang={listenTo} settings={settings} />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Language you hear on air">
          <span className="mr-1 text-blush">Listening to</span>
          {targets.map((t) => (
            <button key={t} type="button" className={`key min-h-11 rounded-full! px-4! ${t === listenTo ? "" : "bg-wine"}`} aria-pressed={t === listenTo} onClick={() => setListenTo(t)}>
              <Native code={t} className="font-semibold" />
            </button>
          ))}
        </div>
        <button type="button" className="plain" onClick={() => picker.current?.showModal()}>
          <Icon name="plus" />
          Languages
        </button>
        <button type="button" className="plain sm:ml-auto" onClick={() => setup.current?.showModal()}>
          <Icon name="tune" />
          Match setup
        </button>
      </div>

      {recent.length >= 2 && (
        <p role="status" className="mt-3 text-butter">
          Voices are arriving late. Use shorter lines, or choose a longer hold in match setup.
        </p>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex flex-wrap items-center gap-3 bg-wine px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:mx-0 sm:mb-4 sm:rounded-2xl sm:px-4 sm:pb-3 lg:flex-nowrap lg:gap-5">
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
        {idle && (
          <label className="flex basis-full items-center gap-2 sm:flex-1 sm:basis-auto">
            <span className="flex-none text-blush">You speak</span>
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

      <p className="mt-3 max-w-[75ch] text-[0.9375rem] text-blush">
        Wear earphones so the microphone does not pick up the voice on air. Your speech is sent to Sarvam to be written down and translated.
      </p>

      <div className="mt-8 border-t border-seam/50 pt-2 pb-8">
        <Hood
          lines={[...lines].reverse()}
          lang={listenTo}
          simulated={transport.simulated}
          empty="Say a line and it appears here."
          note="What was heard, what each language said, and how each version did in the fact check. Times count from when the server got the line. Newest first."
        />
        {!clip.own && (
          <p className="mt-2 text-[0.9375rem] text-blush">
            <a
              className="underline-offset-4 hover:underline"
              href="https://commons.wikimedia.org/wiki/File:Aythorpe_Roding_CC_v_Terling_CC,_Essex,_England_Video_1_batsman_clean_bowled_out.webm"
            >
              Footage: Acabashi, Wikimedia Commons, CC BY-SA 4.0. Edited.
            </a>
          </p>
        )}
      </div>

      <Options
        sheet={setup}
        transport={transport}
        allowVoiceCloning={own || allowVoiceCloning}
        settings={settings}
        onChange={setSettings}
        targets={targets}
        people={Math.max(1, settings.crew, people.length)}
        locked={!idle}
        clip={clip}
        onClip={(file) => {
          setClipBroken(false);
          setClip(file ? { url: URL.createObjectURL(file), own: true } : { url: SAMPLE_CLIP, own: false });
        }}
      />
      <LanguagePicker sheet={picker} targets={targets} source={source} settings={settings} max={max} onChange={setTargets} />
      <span className="sr-only" aria-live="polite">
        {busy ? `On air in ${byCode(listenTo).name}` : ""}
      </span>
    </div>
  );
}

const NoPicture = () => (
  <p className="absolute inset-0 grid place-items-center bg-night p-6 text-center text-blush">
    This clip could not load. You can still commentate, or choose your own clip in match setup.
  </p>
);

/** Who has been heard, and which voice speaks for them. */
function Box({
  people, crew, onCrew, onSet,
}: { people: readonly Person[]; crew: number; onCrew: (n: number) => void; onSet: (id: number, sounds: Sounds) => void }) {
  return (
    <section aria-labelledby="box">
      <div className="flex items-center justify-between gap-3">
        <h2 id="box" className="text-xl">
          In the box
        </h2>
        <select className="field w-auto!" aria-label="How many people are commentating" value={crew} onChange={(e) => onCrew(Number(e.target.value))}>
          <option value={0}>Work it out</option>
          {Array.from({ length: MAX_PEOPLE }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n} {n === 1 ? "person" : "people"}
            </option>
          ))}
        </select>
      </div>
      {people.length === 0 ? (
        <p className="mt-3 text-pretty text-blush">
          Each commentator shows up here once they speak, and is dubbed with a voice of their own.
        </p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-3">
              <span className={`h-9 w-1.5 flex-none rounded-full ${colourOf(p.id)}`} />
              <span className="min-w-0 flex-1 leading-tight">
                Commentator {p.id}
                <span className="block text-[0.9375rem] text-blush">
                  {p.lines} {p.lines === 1 ? "line" : "lines"}
                </span>
              </span>
              <span className="flex rounded-full bg-maroon p-1" role="group" aria-label={`Voice for commentator ${p.id}`}>
                {(["man", "woman"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={p.sounds === s}
                    className={`min-h-9 rounded-full px-3 font-semibold ${p.sounds === s ? "bg-white text-maroon" : "text-blush hover:text-white"}`}
                    onClick={() => onSet(p.id, s)}
                  >
                    {s === "man" ? "Man" : "Woman"}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The session clock, ten times a second while it runs. */
function useNow(session: LiveSession, running: boolean) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(session.nowMs()), 100);
    return () => clearInterval(timer);
  }, [session, running]);
  return now;
}

function Countdown({ session }: { session: LiveSession }) {
  const { phase, holdMs } = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const running = phase === "live" || phase === "draining";
  const now = useNow(session, running);
  if (!running || now >= holdMs) return null;
  return (
    <div className="absolute inset-0 grid place-items-center bg-night/75 text-center">
      <p className="text-2xl font-semibold sm:text-3xl">
        On air in <span className="tabular-nums">{Math.ceil((holdMs - now) / 1000)}</span>
      </p>
    </div>
  );
}

/** What viewers of the chosen language hear and read right now. */
function OnAirCall({ session, lang, waitMs }: { session: LiveSession; lang: LangCode; waitMs: number }) {
  const { phase, lines, holdMs, people } = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const running = phase === "live" || phase === "draining";
  const now = useNow(session, running);
  const caption = running ? captionFor(lines, lang, now, holdMs) : null;
  const line = caption && lines.find((l) => l.id === caption.id);
  const person = people.find((p) => p.id === line?.person);
  const box = "quiet min-h-36 px-4 py-3 sm:px-6";
  if (!caption || !line) {
    return (
      <div className={`call ${box}`}>
        <p className="max-w-[60ch] text-2xl font-semibold text-balance text-blush sm:text-3xl">
          {running
            ? now < holdMs
              ? "Keep talking. Your first line goes on air when the countdown ends."
              : "Listening for your next line."
            : `Start, and say what you see. ${waitMs / 1000} seconds later it is on air, here, in ${byCode(lang).name}.`}
        </p>
      </div>
    );
  }
  return (
    <Call code={lang} text={caption.text} progress={caption.progress} moment={line.moment} className={box}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {person && <PersonTag person={person.id} label={nameOf(person.sounds, person.id)} speaking />}
        {caption.lateMs >= LATE_MS && <span className="rounded-full bg-butter px-3 py-0.5 font-semibold text-maroon">{(caption.lateMs / 1000).toFixed(1)} s late</span>}
        <p className="text-[0.9375rem] opacity-85">{line.heard}</p>
      </div>
    </Call>
  );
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
      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-night">
        <span ref={bar} className="block h-full origin-left bg-turmeric" style={{ transform: "scaleX(0)" }} />
      </span>
    </div>
  );
}
