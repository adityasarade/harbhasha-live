"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { openTransport, type Transport } from "@/client/transport";
import { TakeTheMic } from "./TakeTheMic";
import { Watch } from "./Watch";

const onHash = (fn: () => void) => {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
};

export function App() {
  const mic = useSyncExternalStore(onHash, () => location.hash === "#mic", () => false);
  const [transport, setTransport] = useState<Transport | null>(null);

  useEffect(() => {
    void openTransport().then(setTransport);
  }, []);

  return (
    <>
      {process.env.NODE_ENV !== "production" && transport?.simulated && (
        <p role="status" className="bg-flag px-4 py-1.5 text-center font-semibold text-ink">
          Simulated. Voices are test tones and the checks are made up. Development only.
        </p>
      )}
      <div className="mx-auto max-w-[90rem] px-4 pb-10 sm:px-8">
        <header className="flex items-center justify-between gap-3 py-3 sm:py-5">
          <span className="text-lg leading-tight font-bold sm:text-2xl" style={{ fontStretch: "110%" }}>
            HarBhasha Live
          </span>
          <nav aria-label="Mode" className="flex flex-none rounded-lg bg-deep p-1">
            <ModeLink href="#watch" on={!mic}>
              Watch
            </ModeLink>
            <ModeLink href="#mic" on={mic}>
              Take the mic
            </ModeLink>
          </nav>
        </header>
        <main>
          {mic ? transport && <TakeTheMic transport={transport} /> : <Watch simulated={transport?.simulated ?? null} />}
        </main>
      </div>
    </>
  );
}

function ModeLink({ href, on, children }: { href: string; on: boolean; children: string }) {
  return (
    <a
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex min-h-10 items-center rounded-md px-2.5 font-semibold whitespace-nowrap sm:px-5 ${on ? "bg-white text-ink" : "hover:bg-jersey"}`}
    >
      {children}
    </a>
  );
}
