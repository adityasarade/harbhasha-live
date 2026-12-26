/**
 * One line of commentary in, many languages out. Framework-free: the API route, the broadcast CLI and scripts share it.
 * Every `ms` counts from the moment runLine starts.
 */
import { audioMs, wavInfo } from "./audio";
import { factProblem, longestLine, namesIn, scoresAsDigits } from "./facts";
import { byCode, LANGUAGES } from "./languages";
import { getPhrasebook } from "./phrasebook";
import { DELIVERY, momentOf } from "./moment";
import { boundaryWords, checkQuestions, glossary, HEAR_FOR, heardWicket, ofThemselves, plainQuestion, readCheck, writePrompt } from "./prompts";
import { createSarvamClient, PRICE, SarvamError, type SarvamClient } from "./sarvam";
import { guessLanguage, inUsualScript, tidy } from "./text";
import type { LangCode, LineEvent, LineRequest, LineStatus, Moment, VoiceOptions } from "./types";
import { defaultVoice } from "./voices";

export interface Deps {
  /** Defaults to the real one, with the key from SARVAM_API_KEY. */
  client?: SarvamClient;
  phrasebook?: typeof getPhrasebook;
  signal?: AbortSignal;
  /** Sees every upstream failure, including the ones a fallback hid. For logs only: it may hold upstream text. */
  onError?: (error: unknown) => void;
}

/**
 * A line airs only if Prism puts at least this much on it being the same event.
 *
 * Measured on 26 December 2026 with 74 lines labelled by hand in 8 languages: 42 right, and 32 wrong on purpose or real
 * mistakes from this pipeline. In two runs, 41 and 42 of the 42 right lines scored 0.8 or more (one dipped to 0.79), and
 * 27 and 28 of the 32 wrong ones fell below. In the latest run 0.9 caught 31 wrong lines but turned away 3 right ones.
 *
 * What an idiom means has to be in the state. Asked bare, the spike's "गेटमधून शॉट मारलाय" (a shot through the gate)
 * scored 0.81, level with right lines. With the glossary it scored under 0.55.
 *
 * Prism still lets some wrong lines by: "beaten" turned into "edged" (0.87 and 0.90) and long-on into long-off (0.93).
 * That is why outcome.ts checks wickets, boundaries and positions in code.
 */
const FAITHFUL = 0.8;

/**
 * What the writer's plain version of the line must score before Prism is told "this is what it means".
 *
 * Told the meaning, Prism passed 11 of 11 good renderings of idioms (7 of 11 without) and still stopped 13 of 13 wrong
 * ones. But a wrong meaning would vouch for wrong lines, so it is checked first. At 0.8, 25 of 27 right plain versions
 * passed and 1 of 13 wrong ones did. That one invented a missed catch, which the checks in code turn away.
 */
const PLAIN_TRUSTED = 0.8;

const LANGS_PER_CALL = 4;
const MAX_FIT_PACE = 1.25;
/** Overruns smaller than this are not worth a second call. */
const OVERRUN = 1.05;

/**
 * Both line cutters end a line at half a second of quiet, or at 8 seconds if there is none. So after a shorter line there is
 * a pause the dub may use, and a wicket call need not be rushed.
 */
const PAUSE_MS = 500;
const UNPAUSED_MS = 7_000;
const ROOM_FROM_MS = 4_500;

/** How long to wait before asking Prism again after it failed to answer. */
const CHECK_AGAIN_MS = 600;
const UNCHECKED = "The fact check was not available.";

/**
 * Rough speaking time at pace 1 with the default voices: a fixed 900 ms plus this much per character. Fitted to about
 * 70 clips. It is only a first guess to save a second call on lines that are clearly too long: the audio is then measured.
 */
const MS_PER_CHAR: Partial<Record<LangCode, number>> = {
  "hi-IN": 57, "en-IN": 55, "bn-IN": 65, "gu-IN": 60, "kn-IN": 57, "ml-IN": 55, "mr-IN": 68, "od-IN": 72, "pa-IN": 75, "ta-IN": 58, "te-IN": 54, "as-IN": 65,
};

/** Sarvam Translate made "the bowler" a woman in Urdu unless told otherwise, so read it off the commentary. */
const WOMEN = /\b(?:she|her|hers|herself|women|woman|women's|batswoman)\b/i;

const message = (error: unknown) => (error instanceof SarvamError ? error.message : "Something went wrong");
/** Nothing else will work either, so do not try the fallback. */
const hopeless = (error: unknown) => error instanceof SarvamError && (error.kind === "auth" || error.kind === "credits");

/** Mayura and Prism know the same 11 languages Bulbul speaks. */
const isMain = (lang: LangCode) => byCode(lang).voice;

/**
 * Languages the writer mixes up when it writes them in one answer. Every slip in 316 recorded lines came from a language in
 * the same call: Punjabi in the Hindi slot, Tamil words in Malayalam, Marathi words in Gujarati.
 */
const MIXED_UP: [LangCode, LangCode][] = [
  ["hi-IN", "mr-IN"], ["hi-IN", "pa-IN"], ["mr-IN", "pa-IN"], ["mr-IN", "gu-IN"], ["ta-IN", "ml-IN"], ["te-IN", "kn-IN"], ["bn-IN", "od-IN"],
];
const clash = (a: LangCode, b: LangCode) => MIXED_UP.some(([x, y]) => (a === x && b === y) || (a === y && b === x));

/** Splits languages into calls: as few and as even as possible, never two that get mixed up. All ten still fit in three. */
export function groups(langs: LangCode[], size: number): LangCode[][] {
  const out: LangCode[][] = Array.from({ length: Math.ceil(langs.length / size) }, () => []);
  for (const lang of langs) {
    const free = out.filter((g) => g.length < size && !g.some((other) => clash(lang, other)));
    if (free.length) free.reduce((a, b) => (b.length < a.length ? b : a)).push(lang);
    else out.push([lang]);
  }
  return out;
}

const asLang = (code: string | null): LangCode | undefined => {
  const fixed = code?.startsWith("en") ? "en-IN" : code === "or-IN" ? "od-IN" : code;
  return LANGUAGES.find((l) => l.code === fixed)?.code;
};

/** Speech to text rarely hears more than this many characters a second. */
const CHARS_PER_SECOND = 25;
/** Two drafts and four fact checks for one language, with room for long prompts. */
const MODELS_PER_LANG = 0.1;

/**
 * The most a line can cost: both drafts fail, both translations are tried, and the longest line
 * that may air is spoken twice. Most lines cost a small part of this, so give the rest back when the line is done.
 */
export function estimateRupees(req: LineRequest): number {
  const audioMs = req.audio ? (wavInfo(req.audio)?.durationMs ?? 30_000) : 0;
  const chars = req.text?.length ?? Math.ceil((audioMs / 1000) * CHARS_PER_SECOND);
  let rupees = (audioMs / 60_000) * PRICE.sttPerMinute;
  for (const lang of new Set(req.targets)) {
    rupees += isMain(lang) ? MODELS_PER_LANG + (chars + longestLine(chars)) * PRICE.translatePerChar + chars * 0.0002 : MODELS_PER_LANG / 2 + (chars + longestLine(chars)) * PRICE.translatePerChar;
    if (speaks(req, lang)) rupees += 2 * longestLine(chars) * PRICE.ttsPerChar;
  }
  return rupees;
}

function speaks(req: LineRequest, lang: LangCode): boolean {
  if (req.speak === false) return false;
  const { voice, clone } = byCode(lang);
  return voice || (clone && !!req.voices?.[lang]?.cloneVoiceId);
}

export async function* runLine(req: LineRequest, deps: Deps = {}): AsyncGenerator<LineEvent> {
  const started = Date.now();
  const stop = new AbortController();
  const signal = deps.signal ? AbortSignal.any([deps.signal, stop.signal]) : stop.signal;
  const ready: LineEvent[] = [];
  let rupees = 0;
  let finished = false;
  let wake = () => {};

  const line = new Line(req, {
    client: deps.client ?? createSarvamClient(),
    phrasebook: deps.phrasebook ?? getPhrasebook,
    signal,
    elapsed: () => Date.now() - started,
    emit: (event) => {
      if (signal.aborted) return;
      ready.push(event);
      wake();
    },
    pay: (cost) => (rupees += cost),
    report: (error) => {
      if (!signal.aborted) deps.onError?.(error);
    },
  });
  const finish = () => {
    finished = true;
    wake();
  };
  signal.addEventListener("abort", finish, { once: true });
  void line.run().finally(finish);

  try {
    for (;;) {
      while (ready.length) yield ready.shift()!;
      if (finished) break;
      await new Promise<void>((resolve) => (wake = resolve));
    }
    if (!signal.aborted) yield { type: "done", id: req.id, totalMs: Date.now() - started, rupees: Number(rupees.toFixed(4)) };
  } finally {
    stop.abort(); // The caller may have left early.
  }
}

interface Tools {
  client: SarvamClient;
  phrasebook: typeof getPhrasebook;
  signal: AbortSignal;
  elapsed: () => number;
  emit: (event: LineEvent) => void;
  pay: (rupees: number) => void;
  report: (error: unknown) => void;
}

type Stage = Extract<LineEvent, { type: "error" }>["stage"];
interface Verdict {
  /** Null when the line passed. */
  reason: string | null;
  faithful: number | null;
}

/** The state of one line while its languages are worked on side by side. */
class Line {
  private text = "";
  private source: LangCode = "en-IN";
  private names: string[] = [];
  private sourceMs?: number;
  private moment: Moment = "calm";
  /** The line in plain English, from the first writer to answer. Rewrites and translations of an idiom start from this. */
  private plain = "";
  /** The plain line once Prism has passed it too. Only then may it help judge other lines. */
  private meaning = "";

  constructor(
    private readonly req: LineRequest,
    private readonly tools: Tools,
  ) {
    this.sourceMs = req.sourceMs;
  }

  async run(): Promise<void> {
    try {
      if (!(await this.hear())) return;
    } catch (error) {
      return this.fail("listen", error);
    }
    const targets = [...new Set(this.req.targets)];
    const same = targets.filter((t) => t === this.source);
    const written = targets.filter((t) => t !== this.source && isMain(t));
    const captions = targets.filter((t) => t !== this.source && !isMain(t));
    const calls = groups(written, LANGS_PER_CALL);
    // Captions wait for the plain meaning, which arrives with the first drafts. They have no audio to make, so they can.
    let checked = () => {};
    let left = calls.length;
    const understood = calls.length ? new Promise<void>((resolve) => (checked = () => (--left === 0 || this.meaning) && resolve())) : captions.length ? this.understand() : Promise.resolve();
    await Promise.all([
      ...same.map((lang) => this.guard("speak", lang, () => this.air(lang, this.text, "aired", null))),
      ...calls.map((group) => this.write(group, checked)),
      ...captions.map((lang) => this.guard("write", lang, () => understood.then(() => this.caption(lang)))),
    ]);
  }

  private fail(stage: Stage, error: unknown, lang?: LangCode) {
    this.tools.report(error);
    this.tools.emit({ type: "error", id: this.req.id, ...(lang ? { lang } : {}), stage, message: message(error), ...(hopeless(error) ? { account: (error as SarvamError).kind as "auth" | "credits" } : {}) });
  }

  /** Keeps one language's failure to itself. */
  private async guard(stage: Stage, lang: LangCode, work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      this.fail(stage, error, lang);
    }
  }

  private async hear(): Promise<boolean> {
    const { req, tools } = this;
    if (req.audio) {
      const durationMs = wavInfo(req.audio)?.durationMs ?? 30_000;
      this.sourceMs ??= durationMs;
      const heard = await tools.client.listen(
        { audio: req.audio, lang: req.source === "auto" ? "unknown" : req.source, keyterms: [...(req.names ?? []), ...(HEAR_FOR[req.domain] ?? [])], durationMs },
        { signal: tools.signal },
      );
      tools.pay(heard.rupees);
      this.source = req.source === "auto" ? (asLang(heard.lang) ?? guessLanguage(heard.text)) : req.source;
      this.text = req.domain === "cricket" && this.source === "en-IN" ? boundaryWords(heardWicket(heard.text)) : heard.text;
    } else {
      this.text = req.text?.trim() ?? "";
      this.source = req.source === "auto" ? guessLanguage(this.text) : req.source;
    }
    if (!/[\p{L}\p{N}]/u.test(this.text)) {
      tools.emit({ type: "error", id: req.id, stage: "listen", message: "No speech was heard" });
      return false;
    }
    this.names = namesIn(this.text, req.names ?? []);
    this.moment = momentOf(this.text, this.source, req.domain, req.voiceDb);
    tools.emit({ type: "heard", id: req.id, text: this.text, lang: this.source, moment: this.moment, ms: tools.elapsed() });
    return true;
  }

  /** Asks for several languages at once, then lets each go its own way. */
  private async write(group: LangCode[], checked: () => void): Promise<void> {
    let lines: Partial<Record<LangCode, string>>;
    try {
      lines = await this.draft(group);
    } catch (error) {
      checked();
      if (hopeless(error)) return group.forEach((lang) => this.fail("write", error, lang));
      this.tools.report(error);
      await Promise.all(group.map((lang) => this.guard("write", lang, () => this.literal(lang, undefined, "The writer was not available."))));
      return;
    }
    const verdicts = this.check(lines, group);
    void Promise.all(Object.values(verdicts)).then(checked);
    await Promise.all(
      group.map((lang) =>
        this.guard("write", lang, async () => {
          const text = lines[lang] ?? "";
          const { reason, faithful } = await verdicts[lang]!;
          if (reason === null) return this.air(lang, text, "aired", faithful);
          if (reason === UNCHECKED) return this.literal(lang, text, reason); // A rewrite could not be checked either.
          await this.repair(lang, text, reason);
        }),
      ),
    );
  }

  private async draft(langs: LangCode[], repair?: { line: string; reason: string }): Promise<Partial<Record<LangCode, string>>> {
    const { req, tools } = this;
    const prompt = writePrompt({
      text: this.text,
      source: this.source,
      targets: langs,
      domain: req.domain,
      names: this.names,
      context: (req.context ?? []).slice(-3),
      sourceMs: this.sourceMs,
      moment: this.moment,
      speaker: req.speaker?.sounds,
      room: (lang) => this.room(lang),
      book: (lang) => tools.phrasebook(lang, req.domain),
      repair,
      plain: this.plain,
    });
    const out = await tools.client.write(prompt, { signal: tools.signal });
    tools.pay(out.rupees);
    const plain = out.lines.plain?.trim() ?? "";
    // It was written by a model, so it must pass the same checks before anything is built on it.
    if (!this.plain && plain && !factProblem(this.text, this.source, plain, "en-IN", req.names, req.domain)) this.plain = plain;
    return Object.fromEntries(langs.map((lang) => [lang, tidy(out.lines[lang] ?? "", lang, this.names)]));
  }

  /** How many characters fit the original's time. Only for long lines: they run into the next one, while short ones end in a pause. */
  private room(lang: LangCode): number | undefined {
    if (!this.sourceMs || this.sourceMs < ROOM_FROM_MS || !speaks(this.req, lang)) return undefined;
    return Math.round(((this.sourceMs - 900) / (MS_PER_CHAR[lang] ?? 65)) * 1.1);
  }

  /** With only caption languages there is no draft to learn the meaning from, so ask for one. Asked for the meaning with no line to write, the writer rambles. Without a meaning, captions start from the original. */
  private async understand(): Promise<void> {
    try {
      await this.draft([this.source === "hi-IN" ? "en-IN" : "hi-IN"]);
      if (!this.plain) return;
      const { req, tools } = this;
      const state = { topic: req.domain, original: this.text, glossary: glossary(this.text, tools.phrasebook("en-IN", req.domain)) };
      const { answers, rupees } = await tools.client.judge({ state, questions: plainQuestion(this.plain) }, { signal: tools.signal });
      this.tools.pay(rupees);
      if (answers.plain?.type === "noul" && answers.plain.noul >= PLAIN_TRUSTED) this.meaning = this.plain;
    } catch (error) {
      this.tools.report(error);
    }
  }

  /**
   * Code checks first, so a line with a wrong number goes to repair at once. The rest share one Prism call.
   * If Prism cannot answer, the line counts as failed: an unchecked line does not air.
   */
  private check(lines: Partial<Record<LangCode, string>>, langs: LangCode[]): Partial<Record<LangCode, Promise<Verdict>>> {
    const { req, tools } = this;
    const verdicts: Partial<Record<LangCode, Promise<Verdict>>> = {};
    const open: LangCode[] = [];
    for (const lang of langs) {
      const reason = factProblem(this.text, this.source, lines[lang] ?? "", lang, req.names, req.domain);
      if (reason) verdicts[lang] = Promise.resolve({ reason, faithful: null });
      else open.push(lang);
    }
    if (open.length === 0) return verdicts;
    const plain = this.meaning ? "" : this.plain;
    const meanings = glossary(this.text, tools.phrasebook("en-IN", req.domain));
    const ask = () =>
      tools.client.judge(
        {
          state: { topic: req.domain, original: this.text, ...(this.meaning ? { meaning: this.meaning } : {}), ...(Object.keys(meanings).length ? { glossary: meanings } : {}) },
          questions: { ...checkQuestions(Object.fromEntries(open.map((lang) => [lang, lines[lang]!]))), ...(plain ? plainQuestion(plain) : {}) },
        },
        { signal: tools.signal },
      );
    // A good line is worth one more try before it is thrown away unchecked.
    const asked = ask()
      .catch(async (error) => {
        tools.report(error);
        if (hopeless(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, CHECK_AGAIN_MS));
        return ask();
      })
      .then(({ answers, rupees }) => {
        tools.pay(rupees);
        if (plain && !this.meaning && answers.plain?.type === "noul" && answers.plain.noul >= PLAIN_TRUSTED) this.meaning = plain;
        return answers;
      })
      .catch((error) => {
        tools.report(error);
        return null;
      });
    for (const lang of open) {
      verdicts[lang] = asked.then((answers) => {
        const result = answers && readCheck(answers, lang);
        if (!result) return { reason: UNCHECKED, faithful: null };
        return { reason: result.faithful >= FAITHFUL ? null : result.fault, faithful: result.faithful };
      });
    }
    return verdicts;
  }

  private async repair(lang: LangCode, rejected: string, reason: string): Promise<void> {
    let second = "";
    let problem = reason;
    try {
      second = (await this.draft([lang], { line: rejected || "(nothing)", reason }))[lang] ?? "";
      const verdict = await this.check({ [lang]: second }, [lang])[lang]!;
      if (verdict.reason === null) return this.air(lang, second, "repaired", verdict.faithful, rejected, reason);
      problem = verdict.reason;
    } catch (error) {
      if (hopeless(error)) throw error;
      this.tools.report(error);
    }
    await this.literal(lang, second || rejected, problem);
  }

  /**
   * The plain translation. First from the line's plain meaning, since a translator takes idioms word by word, then from the
   * original. It must pass the same checks as any other line. If neither does, nothing airs, because silence is better than a wrong wicket.
   */
  private async literal(lang: LangCode, rejected: string | undefined, reason: string): Promise<void> {
    let problem = "";
    const tries = this.plain ? [{ plain: this.plain, colloquial: true }, { plain: "", colloquial: false }] : [{ plain: "", colloquial: true }, { plain: "", colloquial: false }];
    for (const { plain, colloquial } of tries) {
      const text = await this.translate(lang, colloquial, plain);
      const inCode = factProblem(this.text, this.source, text, lang, this.req.names, this.req.domain);
      const verdict = reason === UNCHECKED ? { reason: inCode, faithful: null } : await this.check({ [lang]: text }, [lang])[lang]!;
      // If Prism is down, a translation that passes every check in code still airs, or one outage would silence every language.
      if (verdict.reason === null || verdict.reason === UNCHECKED) return this.air(lang, text, "literal", verdict.faithful, rejected, reason);
      problem = verdict.reason;
    }
    this.hold(lang, problem);
  }

  /** Languages Bulbul does not speak. The status is `literal` because it is a plain translation that Prism cannot check. */
  private async caption(lang: LangCode): Promise<void> {
    const { req } = this;
    let good = "";
    let problem = "";
    for (const plain of this.meaning ? [this.meaning, ""] : [""]) {
      const text = await this.translate(lang, false, plain);
      const wrong = factProblem(this.text, this.source, text, lang, req.names, req.domain);
      if (wrong) problem = wrong;
      else good ||= text;
      if (wrong || !inUsualScript(text, lang)) continue;
      good = text;
      break;
    }
    if (!good) return this.hold(lang, problem);
    await this.air(lang, good, "literal", null, undefined, "Caption language: plain translation.");
  }

  private hold(lang: LangCode, problem: string) {
    this.tools.emit({ type: "error", id: this.req.id, lang, stage: "check", message: `No version passed the fact check, so this line was held back. ${problem}` });
  }

  /** Translates `plain` if there is one, else the line itself. */
  private async translate(lang: LangCode, colloquial: boolean, plain = ""): Promise<string> {
    const from = plain ? "en-IN" : this.source;
    const text = from === "en-IN" ? scoresAsDigits(plain || this.text) : this.text;
    // The setting is for the speaker, but it also tips the gender of the players. So it follows the speaker only in lines about themselves.
    const about = this.req.speaker && ofThemselves(this.text, this.source) ? this.req.speaker.sounds === "woman" : WOMEN.test([this.text, this.plain, ...(this.req.context ?? [])].join(" "));
    const gender = about ? "Female" : "Male";
    const out = await this.tools.client.translate({ text, from, to: lang, colloquial, gender }, { signal: this.tools.signal });
    this.tools.pay(out.rupees);
    return tidy(out.text, lang, this.names);
  }

  private async air(lang: LangCode, text: string, status: LineStatus, faithful: number | null, rejected?: string, reason?: string): Promise<void> {
    const { req, tools } = this;
    tools.emit({
      type: "line", id: req.id, lang, text, status, faithful,
      ...(rejected ? { rejected } : {}),
      ...(reason ? { reason } : {}),
      ms: tools.elapsed(),
    });
    if (speaks(req, lang)) await this.guard("speak", lang, () => this.speak(lang, text, req.voices?.[lang] ?? {}));
  }

  /** Speaks as the moment calls for, unless the person set the delivery, and faster only if the dub would run past the original. */
  private async speak(lang: LangCode, text: string, chosen: VoiceOptions): Promise<void> {
    const voice: VoiceOptions = { ...DELIVERY[this.moment], ...chosen };
    const { req, tools } = this;
    const sourceMs = this.sourceMs && this.sourceMs + (this.sourceMs < UNPAUSED_MS ? PAUSE_MS : 0);
    const say = async (pace: number) => {
      const out = await tools.client.speak({ ...voice, speaker: voice.speaker ?? defaultVoice(lang, this.moment, req.speaker), text, lang, pace }, { signal: tools.signal });
      tools.pay(out.rupees);
      return { ...out, pace, durationMs: audioMs(out.base64, out.mime) };
    };
    const fit = (overrun: number, from: number) => Math.max(from, Math.min(MAX_FIT_PACE, Number((from * overrun).toFixed(2))));

    let pace = voice.pace!;
    if (sourceMs) {
      const guess = (900 + text.length * (MS_PER_CHAR[lang] ?? 65)) / pace;
      // The guess is rough, so trust it only when the line is clearly too long. This saves a second call.
      if (guess > sourceMs * 1.15) pace = fit(guess / sourceMs, pace);
    }
    let best = await say(pace);
    if (sourceMs && best.durationMs > sourceMs * OVERRUN) {
      const faster = fit(best.durationMs / sourceMs, pace);
      if (faster >= pace + 0.03) {
        try {
          const again = await say(faster);
          if (again.durationMs < best.durationMs) best = again;
        } catch (error) {
          tools.report(error); // The first take still airs.
        }
      }
    }
    tools.emit({ type: "audio", id: req.id, lang, mime: best.mime, base64: best.base64, durationMs: best.durationMs, pace: best.pace, ms: tools.elapsed() });
  }
}
