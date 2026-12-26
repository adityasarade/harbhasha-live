import { byCode } from "@/core/languages";
import type { LangCode } from "@/core/types";
import { Native } from "./Native";

export function LanguageKey({
  code, on, disabled, small, className = "", onPress,
}: { code: LangCode; on: boolean; disabled?: boolean; small?: boolean; className?: string; onPress: () => void }) {
  const { name, native } = byCode(code);
  return (
    <button type="button" className={`key min-h-14 ${className}`} aria-pressed={on} disabled={disabled} onClick={onPress}>
      <Native code={code} className={`max-w-full truncate leading-snug! font-semibold ${small ? "text-base" : "text-xl"}`} />
      {native !== name && <span className="text-sm leading-tight opacity-75">{name}</span>}
    </button>
  );
}
