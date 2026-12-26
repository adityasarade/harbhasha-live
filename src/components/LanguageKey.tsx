import { byCode } from "@/core/languages";
import type { LangCode } from "@/core/types";
import { Native } from "./Native";

export function LanguageKey({
  code, on, disabled, small, onPress,
}: { code: LangCode; on: boolean; disabled?: boolean; small?: boolean; onPress: () => void }) {
  const { name, native } = byCode(code);
  return (
    <button type="button" className={`key ${small ? "min-h-12" : "min-h-12 sm:min-h-14 lg:min-h-[max(2.75rem,5.6dvh)]"}`} aria-pressed={on} disabled={disabled} onClick={onPress}>
      <Native code={code} className={`max-w-full truncate font-semibold ${small ? "text-base" : "text-xl"}`} />
      {native !== name && <span className="text-sm leading-tight opacity-85">{name}</span>}
    </button>
  );
}
