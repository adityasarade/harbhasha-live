import type { LangCode, Moment } from "@/core/types";
import { dir, tag } from "./Native";

/** The line on air, filling in word by word as the voice reaches it. */
export function Call({
  code, text, progress, moment, children, className = "",
}: { code: LangCode; text: string; progress: number; moment?: Moment; children?: React.ReactNode; className?: string }) {
  const words = text.split(" ");
  // Words take time by their length, so the fill keeps pace with the voice.
  const total = text.length || 1;
  const starts = words.map((_, i) => words.slice(0, i).reduce((n, w) => n + w.length + 1, 0) / total);
  return (
    <div className={`call ${className}`} data-moment={moment}>
      {children}
      <p lang={tag(code)} dir={dir(code)} className="call-line mt-2">
        {words.map((word, i) => (
          <span key={i} className={progress < starts[i] ? "unsaid" : undefined}>
            {word}{" "}
          </span>
        ))}
      </p>
    </div>
  );
}
