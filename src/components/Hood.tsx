import { useState } from "react";
import type { LangResult, LiveLine } from "@/client/liveLines";
import { LATE_MS } from "@/client/timeline";
import { byCode } from "@/core/languages";
import type { LangCode, LineStatus, Moment } from "@/core/types";
import { Icon } from "./icons";
import { Native, Said } from "./Native";
import { colourOf } from "./people";

const STATUS: Record<LineStatus, { label: string; icon: "check" | "redo" | "text"; colour: string }> = {
  aired: { label: "Passed the fact check", icon: "check", colour: "text-mint" },
  repaired: { label: "Failed, rewritten, then passed", icon: "redo", colour: "text-turmeric" },
  literal: { label: "Failed twice, plain translation used", icon: "text", colour: "text-rose" },
};

const MOMENT: Record<Moment, string> = {
  peak: "Big moment, voice at full cry",
  lift: "Exciting, voice lifted",
  tense: "Tense, voice held back",
  calm: "Quiet play, voice relaxed",
  sombre: "Serious, voice softened",
};

const STAGE: Record<string, string> = { listen: "Hearing", write: "Writing", check: "Checking", speak: "Speaking", play: "Playing" };
const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 995 ? 2 : 1)} s`;

export interface HoodLine extends Pick<LiveLine, "id" | "person" | "startMs" | "endMs" | "origin" | "heard" | "heardLang" | "heardMs" | "moment" | "errors" | "totalMs" | "rupees" | "failed"> {
  results: LiveLine["results"];
}

export function Hood({
  lines, lang, title = "Under the hood", empty, note, simulated,
}: { lines: readonly HoodLine[]; lang: LangCode; title?: string; empty: string; note: string; simulated: boolean }) {
  return (
    <details className="group">
      <summary className="flex min-h-14 items-center justify-between gap-4">
        <h2 className="text-2xl">{title}</h2>
        <span className="flex items-center gap-2 text-blush">
          {lines.length > 0 && `${lines.length} ${lines.length === 1 ? "line" : "lines"}`}
          <Icon name="down" className="chevron size-6" />
        </span>
      </summary>
      <p className="max-w-[65ch] pb-4 text-blush">
        {simulated ? "These lines are simulated, for development only." : note}
      </p>
      {lines.length === 0 ? (
        <p className="pb-6">{empty}</p>
      ) : (
        <ol className="pb-6">
          {lines.map((line) => (
            <Line key={line.id} line={line} lang={lang} />
          ))}
        </ol>
      )}
    </details>
  );
}

function Line({ line, lang }: { line: HoodLine; lang: LangCode }) {
  // The other languages are drawn only when asked for, so their fonts are not fetched for nothing.
  const [open, setOpen] = useState(false);
  const chosen = line.results[lang];
  const codes = (Object.keys(line.results) as LangCode[]).sort((a, b) => Number(b === lang) - Number(a === lang));
  const at = Math.max(0, line.startMs / 1000);
  return (
    <li className="border-t border-seam/60">
      <details name="hood-line" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="grid grid-cols-[3.75rem_1fr_auto] items-start gap-x-2 py-3">
          <span className="flex items-center gap-2 text-blush tabular-nums">
            {line.person && <span className={`h-4 w-1 rounded-full ${colourOf(line.person)}`} title={`Commentator ${line.person}`} />}
            {Math.floor(at / 60)}:{String(Math.floor(at % 60)).padStart(2, "0")}
          </span>
          <span className="min-w-0">
            {line.heard ? (
              <Said code={line.heardLang ?? "en-IN"}>{line.heard}</Said>
            ) : (
              <span className="text-blush">{line.failed ?? "Waiting for the words"}</span>
            )}
            {chosen?.missed && <span className="text-turmeric">Missed</span>}
            {chosen?.status && <Status status={chosen.status} />}
          </span>
          <Icon name="down" className="chevron size-5 text-blush" />
        </summary>
        {open && <div className="pb-5 sm:pl-14">
          {(line.heardMs !== undefined || line.totalMs !== undefined || line.moment) && (
            <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-blush">
              {line.moment && <Fact name="Moment" value={MOMENT[line.moment]} />}
              {line.heardLang && line.heardMs !== undefined && <Fact name="Language heard" value={byCode(line.heardLang).name} />}
              {line.heardMs !== undefined && <Fact name="Words ready at" value={seconds(line.heardMs)} />}
              {line.totalMs !== undefined && <Fact name="All done at" value={seconds(line.totalMs)} />}
              {line.rupees !== undefined && <Fact name="Cost" value={`₹${line.rupees.toFixed(2)}`} />}
            </dl>
          )}
          {line.failed && <p className="mb-3 text-rose">{line.failed}</p>}
          {line.errors.map((e, i) => (
            <p key={i} className="mb-3 text-rose">
              {STAGE[e.stage] ?? e.stage} failed. {e.message}
            </p>
          ))}
          <ul className="grid gap-3 lg:grid-cols-2">
            {codes.map((code) => (
              <Result key={code} code={code} r={line.results[code]!} />
            ))}
          </ul>
        </div>}
      </details>
    </li>
  );
}

function Result({ code, r }: { code: LangCode; r: LangResult }) {
  return (
    <li className="rounded-lg bg-wine p-4">
      <h3 className="mb-1 flex items-baseline gap-2 text-lg font-semibold" style={{ fontStretch: "100%" }}>
        <Native code={code} />
        <span className="text-sm font-normal text-blush">{byCode(code).name}</span>
      </h3>
      {r.text && <Said code={code}>{r.text}</Said>}
      {r.status && <Status status={r.status} />}
      {r.rejected && (
        <div className="mt-2 border-t border-seam/60 pt-2">
          <p className="text-sm text-blush">Rejected version</p>
          <Said code={code} className="line-through decoration-rose decoration-1">
            {r.rejected}
          </Said>
          {r.reason && <p className="text-rose">{r.reason}</p>}
        </div>
      )}
      {r.error && (
        <p className="mt-2 text-rose">
          {STAGE[r.error.stage] ?? r.error.stage} failed. {r.error.message}
        </p>
      )}
      <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-blush">
        {typeof r.faithful === "number" && <Fact name="Fact score" value={r.faithful.toFixed(2)} />}
        {r.lineMs !== undefined && <Fact name="Checked at" value={seconds(r.lineMs)} />}
        {r.audio && <Fact name="Voice ready at" value={seconds(r.audio.ms)} />}
        {r.audio && r.audio.pace !== 1 && <Fact name="Pace" value={`${r.audio.pace.toFixed(2)}x`} />}
        {r.missed && <Fact name="On air" value="Missed" />}
        {r.play && <Fact name="On air" value={r.play.lateMs >= LATE_MS ? `${seconds(r.play.lateMs)} late` : "On time"} />}
      </dl>
    </li>
  );
}

function Status({ status }: { status: LineStatus }) {
  const s = STATUS[status];
  return (
    <span className={`flex items-center gap-1.5 ${s.colour}`}>
      <Icon name={s.icon} className="size-4" />
      {s.label}
    </span>
  );
}

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex gap-1.5">
      <dt>{name}</dt>
      <dd className="font-semibold text-white tabular-nums">{value}</dd>
    </div>
  );
}
