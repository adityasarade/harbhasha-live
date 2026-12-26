import type { Sounds } from "@/core/speakers";

/** One colour for each person in the box, the way TV subtitles tell speakers apart. */
const COLOURS = ["bg-gold", "bg-mint", "bg-sky", "bg-white"];
export const colourOf = (person = 1) => COLOURS[(person - 1) % COLOURS.length];

export const nameOf = (sounds: Sounds, person: number) => `Commentator ${person}, ${sounds === "man" ? "a man" : "a woman"}`;

/** Three bars in the commentator's colour, moving while they speak. */
export function Bars({ person = 1, speaking }: { person?: number; speaking?: boolean }) {
  return (
    <span className={`voice-bars flex h-4 flex-none items-center gap-0.5 ${speaking ? "on" : ""}`} aria-hidden>
      {[0, 1, 2].map((i) => (
        <i key={i} className={colourOf(person)} />
      ))}
    </span>
  );
}
