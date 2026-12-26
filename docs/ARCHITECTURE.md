# Architecture

HarBhasha Live takes the commentators in one box and re-voices each of them in every Indian language while the match is on.

```
commentator ──> cut into lines ──> Saaras v4 ──> Sarvam 105B + phrasebook ──> Sarvam Prism ──> Bulbul v4 Flash ──┐
 (any of 23)     (pause detection)   (hears)        (re-voices)                 (checks facts)   (speaks, 11)     │
video ───────────────────────── held for about 12 seconds ──────────────────────────────────────────────────────> in sync
```

## The rules

1. **Never air a wrong fact.** A line must keep who, what, how and every number. It is checked by code (numbers, names) and by Sarvam Prism (same event, nothing added). If it fails it is rewritten once with the reason. If it fails again, the plain translation airs instead.
2. **Sound like a commentator, not a translator.** Each language has a phrasebook in `src/core/phrasebook/`. "Through the gate" is about bat and pad, not a gate.
3. **Stay in sync.** Video is held for a fixed time. Each dub starts when its original line started, plus the hold. A dub that would overrun is sped up slightly (pace up to 1.25), never cut off.
4. **Keep people apart.** Each commentator has one voice for the whole match, the same in every language. See [Who is speaking](#who-is-speaking).
5. **Be honest about coverage.** 23 languages are heard and captioned. 11 are spoken by Bulbul. Assamese can be spoken only with a cloned voice.

## Limits that shape the design (Sarvam pay as you go)

| API | Per minute | So |
|---|---|---|
| Sarvam 105B | 60 | One call writes up to 4 languages, as JSON |
| Sarvam Prism | 120 | One call reads the line before it is written, and one checks every language of it, one question each |
| Bulbul | 150 | One call per spoken language, and up to three more when a dub runs long or comes back in the wrong tone |
| Saaras REST | 150 | One call per line, 30 seconds at most |
| Translate | 60 | Used for the 12 caption-only languages and as the fallback |

## Who is speaking

Sarvam labels speakers only in its batch API, and does not say whether a voice is a man's or a woman's. So this part is our own signal processing. It runs in the browser on the web and in Node for the broadcast tool, and needs no model download.

1. `src/core/voiceprint.ts` measures each line: its pitch, and 14 numbers for the tone of the voice.
2. `src/core/speakers.ts` scores the line as a man or a woman with a linear fit, then compares it with the people heard so far. A line far enough from all of them is a new person, up to four.
3. Once both a man and a woman have been heard, a line that passes from one to the other is split at the change.
4. The line carries `speaker: { sounds, nth }`. The engine picks the voice from `TEAM` in `src/core/voices.ts`, which has two men and two women who speak every language, and the writer uses that speaker's verb forms.

Two similar voices on one microphone are often taken for one person. The crew can set the number of people and change man or woman by hand.

## Tone and delivery

1. `src/core/read.ts` asks Prism what the line is (call, score, analysis, build-up, chat), whether it is a big play, and the sport if that is not set. It took 63 ms in the middle case. If it is late or fails, the rules in `src/core/moment.ts` decide alone.
2. `moment.ts` turns that into one of five moments. Natural speech is the default. Only a big play, or a raised voice, is excited. The moment sets how the line is written.
3. Bulbul speaks at temperature 0.05. At its usual 0.6, two takes of one line could be 11 semitones apart.
4. `src/core/manner.ts` measures the original against that person's usual voice, at 12 steps: pitch, loudness and length. The numbers travel as `manner`. A voice cannot be rebuilt from them.
5. The pipeline measures the dub the same way. A quiet line that came back excited is spoken once more. A shout that came back flat gets two livelier takes, and the nearest is kept.
6. The dub is then bent 70% of the way towards the original with TD-PSOLA: at most 2.5 semitones up or 1.5 down for the whole line, 2 more within it, 4 dB, and 10% longer. This takes under 30 ms. A dub that is already as excited as the original is not calmed down.

If any of this fails, the dub airs as Bulbul spoke it.

## Visitors' own keys

A visitor's Sarvam key stays in their browser: in `sessionStorage`, or in `localStorage` if they tick "Remember it on this device". It is sent in the `x-sarvam-key` header of each request, used for that request, and never stored or logged. These requests do not touch the demo's budget, but they are limited to 60 lines a minute for each visitor.

## Endpoints

The `line`, `squad` and `clone` routes also accept `x-sarvam-key`.

| Route | In | Out |
|---|---|---|
| `POST /api/line` | multipart: `meta` (JSON `LineRequest` without `audio`), optional `audio` (WAV) | NDJSON stream of `LineEvent` |
| `GET /api/voices` | | `{ [lang]: { id, name, style }[] }` |
| `POST /api/squad` | multipart: `file` (photo or PDF of a team sheet) | `{ names: string[] }` via Document AI |
| `POST /api/clone` | multipart: `file` (10 to 15 s clip), `name`, `language`, `consent=true` | `{ voiceId }` |
| `POST /api/key` | header `x-sarvam-key` | `{ ok: true }`, or why Sarvam refused the key |
| `GET /api/health` | | `{ ok, rupeesToday, rupeesCap }` |

## Who owns what

| Path | Job |
|---|---|
| `src/core/types.ts`, `languages.ts` | The contract. Change it only by agreement |
| `src/core/` (rest), `src/app/api/`, `tests/core/` | Engine and API |
| `src/core/phrasebook/`, `evals/` | Language quality |
| `src/app/` pages, `src/components/`, `src/client/` | Web app |
| `tools/broadcast/` | Turns a video or live feed into HLS with one audio track and one caption track per language |
