"use client";

import { useState, type FormEvent, type RefObject } from "react";
import { setKey } from "@/client/ownKey";
import { TransportError, type Transport } from "@/client/transport";
import { Icon } from "./icons";

/** Lets a visitor run the site on their own Sarvam account. */
export function KeySheet({ sheet, transport, own }: { sheet: RefObject<HTMLDialogElement | null>; transport: Transport; own: boolean }) {
  const [value, setValue] = useState("");
  const [remember, setRemember] = useState(false);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const key = value.trim();
    if (!key || busy) return;
    setBusy(true);
    setProblem("");
    try {
      await transport.tryKey(key);
      setKey(key, remember);
      setValue("");
      sheet.current?.close();
    } catch (error) {
      setProblem(error instanceof TransportError && error.message ? error.message : "The key could not be checked. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={sheet} className="sheet" aria-labelledby="key-title" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
      <div className="p-5 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id="key-title" className="text-3xl">
            {own ? "You are using your own key" : "Use your own Sarvam key"}
          </h2>
          <button type="button" aria-label="Close" className="-mt-1.5 -mr-2 grid size-11 flex-none place-items-center rounded-lg hover:bg-raised" onClick={() => sheet.current?.close()}>
            <Icon name="close" />
          </button>
        </div>

        {own ? (
          <>
            <p className="mt-3 max-w-[60ch] text-muted">
              Live lines are charged to your Sarvam account. All 11 voiced languages can go out at once, there is no daily allowance, and you can
              clone your own voice.
            </p>
            <button
              type="button"
              className="plain mt-6"
              onClick={() => {
                setKey(null);
                sheet.current?.close();
              }}
            >
              Remove my key
            </button>
          </>
        ) : (
          <>
            <p className="mt-3 max-w-[60ch] text-muted">
              The free demo has a small daily allowance and four languages at a time. With your own key you get all 11 voiced languages at once, no
              daily allowance, and your own voice cloned.
            </p>
            <form className="mt-6 grid gap-4" onSubmit={(e) => void save(e)}>
              <label className="grid gap-1.5 font-semibold">
                Sarvam API key
                <span className="flex gap-2">
                  <input
                    className="field font-normal"
                    type={shown ? "text" : "password"}
                    autoComplete="off"
                    spellCheck={false}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    aria-describedby="key-help"
                    aria-invalid={Boolean(problem)}
                  />
                  <button type="button" className="plain flex-none" onClick={() => setShown(!shown)}>
                    {shown ? "Hide" : "Show"}
                  </button>
                </span>
              </label>
              <label className="flex items-center gap-3">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Remember it on this device
              </label>
              {problem && (
                <p role="alert" className="font-semibold text-rose">
                  {problem}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-4">
                <button type="submit" className="go" disabled={!value.trim() || busy}>
                  {busy ? "Checking the key" : "Check and use it"}
                </button>
                <a className="underline underline-offset-4" href="https://dashboard.sarvam.ai" target="_blank" rel="noreferrer">
                  Get a key from Sarvam
                </a>
              </div>
            </form>
            <p id="key-help" className="mt-6 max-w-[62ch] text-[0.9375rem] text-muted">
              The key stays in this browser, and goes when you close the tab unless you choose to remember it. Each line carries it through our server
              to Sarvam. We do not store it or write it to any log.
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}
