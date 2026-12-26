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
    <div className={`min-h-dvh ${mic ? "bg-maroon text-white" : "bg-turmeric text-maroon"}`}>
      {process.env.NODE_ENV !== "production" && transport?.simulated && (
        <p role="status" className="bg-white px-4 py-1.5 text-center font-semibold text-maroon">
          Simulated. Voices are test tones and the checks are made up. Development only.
        </p>
      )}
      <header className="page flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2 sm:py-3">
        <a href="#watch" className="text-[1.0625rem] leading-none whitespace-nowrap sm:text-2xl" style={{ fontWeight: 800, fontStretch: "118%" }}>
          HarBhasha Live
        </a>
        <div className="flex items-center sm:gap-2">
          <nav aria-label="Pages" className="flex">
            <PageLink href="#watch" on={!mic}>
              Watch
            </PageLink>
            <PageLink href="#mic" on={mic}>
              Commentate
            </PageLink>
          </nav>
          <button type="button" className="flex min-h-11 min-w-9 items-center justify-center gap-2 rounded-full font-semibold hover:underline sm:px-3" onClick={openKey}>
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
      {transport && <KeySheet sheet={keySheet} transport={transport} own={own} />}
    </div>
  );
}

function PageLink({ href, on, children }: { href: string; on: boolean; children: string }) {
  return (
    <a
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex min-h-11 items-center px-1.5 font-semibold whitespace-nowrap underline-offset-8 sm:px-3 ${on ? "underline decoration-3" : "hover:underline"}`}
    >
      {children}
    </a>
  );
}
