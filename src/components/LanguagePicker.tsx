"use client";

import { type RefObject } from "react";
import { LANGUAGES } from "@/core/languages";
import type { LangCode } from "@/core/types";
import { canSpeak, type Settings } from "@/client/settings";
import { LanguageKey } from "./LanguageKey";

/** Chooses which languages are on air. Four at once in the free demo, eleven with your own key. */
export function LanguagePicker({
  sheet, targets, source, settings, max, onChange,
}: {
  sheet: RefObject<HTMLDialogElement | null>;
  targets: LangCode[];
  source: LangCode | "auto";
  settings: Settings;
  max: number;
  onChange: (targets: LangCode[]) => void;
}) {
  const full = targets.length >= max;
  const toggle = (code: LangCode) => {
    if (targets.includes(code)) {
      if (targets.length > 1) onChange(targets.filter((t) => t !== code));
    } else if (!full) onChange([...targets, code]);
  };
  const others = LANGUAGES.filter((l) => l.code !== source).map((l) => l.code);
  const groups = [
    { title: "Voice and captions", codes: others.filter((c) => canSpeak(c, settings)), small: false },
    { title: "Captions only", codes: others.filter((c) => !canSpeak(c, settings)), small: true },
  ];
  return (
    <dialog
      ref={sheet}
      className="sheet"
      aria-labelledby="picker-title"
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
    >
      <div className="p-4 sm:p-6">
        <div className="sticky top-0 z-10 -mx-4 -mt-4 mb-4 flex items-center justify-between gap-4 bg-maroon px-4 py-3 sm:-mx-6 sm:-mt-6 sm:px-6">
          <div>
            <h2 id="picker-title" className="text-2xl">
              Languages on air
            </h2>
            <p className="text-blush" aria-live="polite">
              {full ? `${max} of ${max}. Turn one off to add another.` : `${targets.length} of ${max}${max < 11 ? ". Your own key opens all 11 voices at once." : ""}`}
            </p>
          </div>
          <button type="button" className="go min-h-11! px-5! text-base!" onClick={() => sheet.current?.close()}>
            Done
          </button>
        </div>
        {groups.map((g) => (
          <section key={g.title} className="mb-5">
            <h3 className="mb-2 text-xl">{g.title}</h3>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {g.codes.map((c) => (
                <LanguageKey key={c} code={c} small={g.small} on={targets.includes(c)} disabled={full && !targets.includes(c)} onPress={() => toggle(c)} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </dialog>
  );
}
