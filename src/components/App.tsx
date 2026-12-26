"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getKey, subscribeKey } from "@/client/ownKey";
import { openTransport, type Transport } from "@/client/transport";
import { Icon } from "./icons";
import { KeySheet } from "./KeySheet";
import { TakeTheMic } from "./TakeTheMic";
import { Watch } from "./Watch";

const onHash = (fn: () => void) => {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
};

export function App() {
  const mic = useSyncExternalStore(onHash, () => location.hash === "#mic", () => false);
  const own = useSyncExternalStore(subscribeKey, () => getKey() !== null, () => false);
  const [transport, setTransport] = useState<Transport | null>(null);
  const keySheet = useRef<HTMLDialogElement>(null);
  const openKey = () => keySheet.current?.showModal();

  useEffect(() => {
    void openTransport().then(setTransport);
  }, []);
  useEffect(() => {
    if (mic) scrollTo({ top: 0, behavior: "instant" });
  }, [mic]);

  return (
    <div className="min-h-dvh">
      {process.env.NODE_ENV !== "production" && transport?.simulated && (
        <p role="status" className="bg-white px-4 py-1.5 text-center font-semibold text-ink">
          Simulated. Voices are test tones and the checks are made up. Development only.
        </p>
      )}
      <div className="relative">
        {/* Over the picture on the match page, once there is room for it. */}
        <header className={mic ? "" : "z-10 lg:absolute lg:inset-x-0 lg:top-0"}>
          <div className="page flex min-h-14 items-center gap-x-2 sm:min-h-16 sm:gap-x-8">
            <a href="#watch" className="flex items-center gap-2 text-[1.0625rem] font-bold whitespace-nowrap sm:gap-2.5 sm:text-xl">
              <Logo />
              <span className="max-[22rem]:sr-only">HarBhasha Live</span>
            </a>
            <nav aria-label="Pages" className="ml-auto flex sm:ml-0">
              <PageLink href="#watch" on={!mic}>
                Watch
              </PageLink>
              <PageLink href="#mic" on={mic}>
                Commentate
              </PageLink>
            </nav>
            <button type="button" className="flex min-h-11 min-w-9 items-center justify-center gap-2 font-medium text-white/80 hover:text-white sm:ml-auto" onClick={openKey}>
              <Icon name="key" />
              <span className="sr-only sm:not-sr-only">{own ? "Using your key" : "Use your key"}</span>
            </button>
          </div>
        </header>
        <main>
          {mic ? (
            transport && <TakeTheMic transport={transport} own={own} onKey={openKey} />
          ) : (
            <Watch simulated={transport?.simulated ?? null} onKey={openKey} />
          )}
        </main>
      </div>
      {transport && <KeySheet sheet={keySheet} transport={transport} own={own} />}
    </div>
  );
}

/** Two lines of speech: what was said, and the same thing answered in another language. */
const Logo = () => (
  <svg viewBox="0 0 28 22" className="h-5.5 w-7 flex-none" aria-hidden>
    <rect width="19" height="9" rx="4.5" className="fill-white" />
    <rect x="9" y="13" width="19" height="9" rx="4.5" className="fill-gold" />
  </svg>
);

function PageLink({ href, on, children }: { href: string; on: boolean; children: string }) {
  return (
    <a
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex min-h-11 items-center px-1.5 font-semibold whitespace-nowrap sm:px-3 ${on ? "text-white" : "text-white/70 hover:text-white"}`}
    >
      {children}
    </a>
  );
}
