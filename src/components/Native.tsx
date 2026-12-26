import { byCode } from "@/core/languages";
import type { LangCode } from "@/core/types";

/** "hi-IN" is also a valid page language tag, but the short form is what fonts and screen readers match. */
export const tag = (code: LangCode) => code.split("-")[0];
export const dir = (code: LangCode) => (byCode(code).rtl ? "rtl" : "ltr");

/** A language's name in its own script. */
export function Native({ code, className = "" }: { code: LangCode; className?: string }) {
  return (
    <span lang={tag(code)} dir={dir(code)} className={`native ${className}`}>
      {byCode(code).native}
    </span>
  );
}

/** Text in a language, set in the right direction. */
export function Said({ code, children, className = "" }: { code: LangCode; children: string; className?: string }) {
  return (
    <p lang={tag(code)} dir={dir(code)} className={className}>
      {children}
    </p>
  );
}
