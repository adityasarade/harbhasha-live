/**
 * A/B test of the cricket phrasebooks.
 *   node --env-file=.env --import tsx evals/run.ts [--langs=hi,mr,gu] [--all | --lines=21,27] [--engine]
 * --engine uses the shipping prompt from src/core/prompts.ts instead of the simpler one below.
 * Each line is translated with and without the phrasebook, then judged: numbers kept (code), same event (Prism).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { byCode } from "../src/core/languages";
import { getPhrasebook } from "../src/core/phrasebook";
import { writePrompt } from "../src/core/prompts";
import type { LangCode, Phrasebook } from "../src/core/types";

interface Line { id: number; en: string; mustKeep: string[]; numbers: number[]; trap: string; core?: boolean }
interface Result { id: number; lang: LangCode; book: boolean; en: string; text: string; numbersOk: boolean; same: number; ms: number; error?: string }

const KEY = process.env.SARVAM_API_KEY;
if (!KEY) throw new Error("SARVAM_API_KEY is not set. Run: node --env-file=.env --import tsx evals/run.ts");

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const all: Line[] = JSON.parse(readFileSync(new URL("./cricket.json", import.meta.url), "utf8"));
const ids = arg("lines")?.split(",").map(Number);
const CORE = [27, 22, 26, 23, 24, 31, 17, 37];
const lines = process.argv.includes("--all") ? all : all.filter((l) => (ids ?? CORE).includes(l.id));
// en-IN is left out: its phrasebook is for Indian-language source lines, and this set is English.
const langs = (arg("langs") ?? "hi,mr,gu").split(",").map((l) => `${l}-IN` as LangCode);

/** At most `max` starts in any 60 s window. */
function limiter(max: number) {
  const starts: number[] = [];
  return async () => {
    for (;;) {
      const now = Date.now();
      while (starts.length && now - starts[0] >= 60_000) starts.shift();
      if (starts.length < max) return void starts.push(now);
      await new Promise((r) => setTimeout(r, 60_050 - (now - starts[0])));
    }
  };
}
/** Prism scores cluster above 0.85 on good lines; literal slips such as "through the gate" scored about 0.7. */
const PASS = 0.8;
let promptTokens = 0;
let completionTokens = 0;
const chatSlot = limiter(48);
const prismSlot = limiter(100);

async function post<T>(path: string, body: unknown, slot: () => Promise<void>): Promise<{ data: T; ms: number }> {
  for (let attempt = 0; ; attempt++) {
    await slot();
    const started = Date.now();
    const res = await fetch(`https://api.sarvam.ai${path}`, {
      method: "POST",
      headers: { "api-subscription-key": KEY!, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok) return { data: (await res.json()) as T, ms: Date.now() - started };
    if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
}

function prompt(lang: LangCode, book: Phrasebook | undefined): string {
  const { name } = byCode(lang);
  const base = [
    `You are a live ${name} cricket commentator re-voicing an English commentator.`,
    `Say the line in ${name}, in its native script. Keep who, what, how and every number; add nothing. Write numbers as digits.`,
    `Keep it short enough to speak in the same time as the English. Reply with the ${name} line only.`,
  ];
  if (!book) return base.join("\n");
  return [
    ...base,
    `\nStyle: ${book.style}`,
    `\nHow ${name} commentators say things (use the ones that fit, inflected naturally; the note in brackets is what really happened):`,
    ...book.terms.map((t) => `- ${t.en}${t.meaning ? ` [${t.meaning}]` : ""} => ${t.say}`),
    `\nExamples:`,
    ...book.examples.map((e) => `English: ${e.en}\n${name}: ${e.say}`),
  ].join("\n");
}

/** Every Indian digit block starts at offset 6 of its 16-code-point row; Arabic-Indic digits are not produced here. */
const asciiDigits = (s: string) => s.replace(/[\u0966-\u0D6F]/g, (c) => (/\p{Nd}/u.test(c) ? String((c.codePointAt(0)! & 0xf) - 6) : c));
const numbersKept = (text: string, numbers: number[]) => {
  const found = new Set((asciiDigits(text).match(/\d+/g) ?? []).map(Number));
  return numbers.every((n) => found.has(n));
};

const engine = process.argv.includes("--engine");

function request(line: Line, lang: LangCode, withBook: boolean) {
  const book = (l: LangCode) => (withBook ? getPhrasebook(l, "cricket") : undefined);
  if (engine) {
    const p = writePrompt({ text: line.en, source: "en-IN", targets: [lang], domain: "cricket", names: [], context: [], book });
    const response_format = { type: "json_schema", json_schema: { name: "lines", strict: true, schema: { type: "object", properties: { [lang]: { type: "string" } }, required: [lang], additionalProperties: false } } };
    return { temperature: 0.3, max_tokens: p.maxTokens, response_format, messages: [{ role: "system", content: p.system }, { role: "user", content: p.user }] };
  }
  return { temperature: 0.2, max_tokens: 200, messages: [{ role: "system", content: prompt(lang, book(lang)) }, { role: "user", content: line.en }] };
}

/** The engine asks for {"<lang>": line}. */
const unwrap = (content: string, lang: LangCode): string => {
  if (!engine) return content;
  const json = content.match(/\{[\s\S]*\}/)?.[0];
  return String((json ? (JSON.parse(json) as Record<string, unknown>)[lang] : undefined) ?? "");
};

async function run(line: Line, lang: LangCode, withBook: boolean): Promise<Result> {
  const out: Result = { id: line.id, lang, book: withBook, en: line.en, text: "", numbersOk: false, same: 0, ms: 0 };
  try {
    const { data: chat, ms } = await post<{
      choices: { message: { content: string | null } }[];
      usage: { prompt_tokens: number; completion_tokens: number };
    }>(
      "/v2/chat/completions",
      { model: "sarvam-105b-conversations", ...request(line, lang, withBook) },
      chatSlot,
    );
    out.ms = ms;
    promptTokens += chat.usage.prompt_tokens;
    completionTokens += chat.usage.completion_tokens;
    out.text = unwrap((chat.choices[0]?.message.content ?? "").trim(), lang).trim();
    out.numbersOk = numbersKept(out.text, line.numbers);
    const { data: prism } = await post<{ answers: { same: { noul: number } } }>(
      "/v2/systemone",
      {
        model: "sarvam-prism",
        state: { english_commentary: line.en, facts_that_must_be_kept: line.mustKeep, known_mistranslation: line.trap, translation: out.text },
        questions: {
          same: {
            type: "noul",
            instructions:
              "Does the translation report the same cricket event as the English commentary, keeping every fact that must be kept, with nothing wrong or invented, and without falling into the known mistranslation? Cricket slang and English loanwords written in the local script are correct.",
          },
        },
      },
      prismSlot,
    );
    out.same = prism.answers.same.noul;
  } catch (e) {
    out.error = e instanceof Error ? e.message : String(e);
  }
  return out;
}

async function main() {
  const started = Date.now();
  const jobs = lines.flatMap((line) => langs.flatMap((lang) => [false, true].map((book) => [line, lang, book] as const)));
  console.log(`${lines.length} lines x ${langs.length} languages x with/without = ${jobs.length} chat calls (max 48 a minute)`);
  const results = await Promise.all(jobs.map((j) => run(...j)));

  console.log(`\nsame-event = Prism score >= ${PASS}\nlang  phrasebook  same-event  mean  numbers  median-ms  errors`);
  for (const lang of langs)
    for (const book of [false, true]) {
      const set = results.filter((r) => r.lang === lang && r.book === book);
      const ok = set.filter((r) => !r.error);
      const numbered = ok.filter((r) => lines.find((l) => l.id === r.id)!.numbers.length);
      const ms = ok.map((r) => r.ms).sort((a, b) => a - b);
      console.log(
        [
          lang.padEnd(5),
          (book ? "with" : "without").padEnd(11),
          `${ok.filter((r) => r.same >= PASS).length}/${ok.length}`.padEnd(11),
          (ok.reduce((s, r) => s + r.same, 0) / (ok.length || 1)).toFixed(2).padEnd(5),
          `${numbered.filter((r) => r.numbersOk).length}/${numbered.length}`.padEnd(8),
          String(ms[Math.floor(ms.length / 2)] ?? "-").padEnd(10),
          set.length - ok.length,
        ].join(" "),
      );
    }

  const dir = new URL("./results/", import.meta.url);
  mkdirSync(dir, { recursive: true });
  const file = new URL(`${new Date().toISOString().replace(/[:.]/g, "-")}.json`, dir);
  writeFileSync(file, JSON.stringify(results, null, 1));
  console.log(`\nchat tokens: ${promptTokens} in, ${completionTokens} out`);
  console.log(`\n${((Date.now() - started) / 1000).toFixed(0)} s. Full output: ${file.pathname}`);
}

void main();
