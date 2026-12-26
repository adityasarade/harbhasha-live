import { captionAt } from "@/client/captions";
import { LATE_MS } from "@/client/timeline";
import type { LangCode } from "@/core/types";
import { dir, Native, Said } from "./Native";

/** A broadcast lower third: whose voice this is, and what it is saying. */
export function Caption({
  code, text, progress, lateMs, compact,
}: { code: LangCode; text: string; progress: number; lateMs: number; compact?: boolean }) {
  return (
    <div dir={dir(code)} className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-col items-start sm:inset-x-4 sm:bottom-4">
      <div className="flex">
        <span className="rounded-t bg-white px-2.5 text-night">
          <Native code={code} className="text-sm font-semibold" />
        </span>
        {lateMs >= LATE_MS && (
          <span className="ms-1 rounded-t bg-turmeric px-2.5 text-sm leading-relaxed font-semibold text-night">
            <bdi>{(lateMs / 1000).toFixed(1)} s late</bdi>
          </span>
        )}
      </div>
      <div className="w-fit max-w-full rounded rounded-ss-none bg-night/92 px-3 py-1.5">
        <Said code={code} className={`text-pretty font-medium ${compact ? "text-base sm:text-lg" : "text-lg sm:text-2xl"}`}>
          {captionAt(text, progress, compact ? 64 : 76)}
        </Said>
      </div>
    </div>
  );
}
