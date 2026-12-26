import type { Sounds } from "@/core/speakers";

/** One colour for each person in the box, the way TV subtitles tell speakers apart. */
const COLOURS = ["bg-turmeric", "bg-mint", "bg-blush", "bg-white"];
export const colourOf = (person = 1) => COLOURS[(person - 1) % COLOURS.length];

export const nameOf = (sounds: Sounds, person: number) => `Commentator ${person}, ${sounds === "man" ? "a man" : "a woman"}`;

export function PersonTag({ person = 1, label, speaking }: { person?: number; label: string; speaking?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full py-0.5 pr-3 pl-2.5 text-[0.9375rem] font-semibold text-maroon ${colourOf(person)}`}>
      <span className={`voice-bars flex h-3.5 items-center gap-0.5 ${speaking ? "on" : ""}`} aria-hidden>
        <i />
        <i />
        <i />
      </span>
      {label}
    </span>
  );
}
