# HarBhasha Live

**One commentary box in. Every Indian language out, while the match is on.**

*Har bhasha* means "every language". The commentators speak, and viewers hear them in their own language, in time with the picture. Each commentator is dubbed with a voice of their own.

![The sample match on HarBhasha Live, with the Hindi call for a wicket](docs/watch.jpg)

> **Status, 27 December 2026:** built for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), Open Initiative track. See [what is tested and what is not](#tested-and-not-tested).

**Try it: https://harbhasha-live.vercel.app**

**Watch the demo: [1 minute 44 seconds, with sound](https://harbhasha-live.vercel.app/demo/harbhasha-live.mp4)**

1. Press **Play**, then change language in the middle of a line.
2. Open **Commentate** and call the action yourself, alone or with a friend.
3. To go past the demo's daily allowance, choose **Use your key** and paste a Sarvam API key.

## Why

The biggest matches get commentary in a dozen languages. State leagues, women's cricket, kabaddi and local tournaments usually get one or two, because every extra language needs another commentary team.

## How it works

The video is held for about 12 seconds. In that time each line of commentary is heard, re-voiced the way a commentator in that language would call it, checked against the original facts, and spoken.

| Step | Sarvam product |
|---|---|
| Hear the commentator, in any of 23 languages | Saaras v4 |
| Re-voice the line, using a phrasebook for each language | Sarvam 105B |
| Tell what kind of line it is, and check that no fact changed before it airs | Sarvam Prism |
| Speak it, in 11 languages | Bulbul v4 Flash |
| Caption the other 12 languages, and act as the fallback | Mayura and Sarvam Translate |

If a line fails its fact check, it is rewritten once. If it fails again, a plain translation is used instead. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design.

### It is said the way the commentator said it

Commentary is mostly natural speech, with a shout when something happens. HarBhasha keeps it that way:

1. **It reads the room.** Before a line is written, Sarvam Prism says what it is (a live call, the score, analysis, build-up or chat), whether it is a big play, and which sport it belongs to. That sets how the line is written. A score is read plainly. A six is called.
2. **It follows the voice.** The rise and fall of the commentator's voice, its loudness and how far the line was drawn out are measured against that person's usual voice. Bulbul's take is then bent towards them, by our own signal processing in [src/core/manner.ts](src/core/manner.ts). Only broad movement is copied, because another language puts its words in another order.
3. **It listens to its own dub.** If a quiet line comes back excited, or a shout comes back flat, it is spoken again.

On clips of real commentary, the pitch movement of the dubs went from unrelated to the original (correlation -0.27) to following it (0.60), over 15 dubs in Hindi and Marathi. Speech to text understood them just as well.

The writer is told to call the action afresh, not translate it, and to keep the English words commentators in each language really use, such as बॉल, टार्गेट and प्रेशर.

### Two commentators stay two people

HarBhasha tells speakers apart by the sound of their voices, and gives each one a voice of their own. It is the same voice in every language: a man for a man, a woman for a woman. It handles up to four people. If one line runs from a man to a woman, it is split where the voice changes.

Sarvam's speaker labels come only from its batch service, which is too slow for live use. So we measure pitch and tone ourselves, in the browser, in about 2 ms for each second of speech. A guess can be wrong, so the crew can set how many people are talking and change any of them with a tap.

### Use your own Sarvam key

The public demo has a small daily allowance and dubs four languages at a time. With your own key you get all 11 at once, no daily allowance, and voice cloning. The key is kept in your browser and sent with each request. Our server passes it to Sarvam and does not store or log it.

## Languages

A commentator can speak any of the 23 languages below, and viewers can read captions in any of them.

- **Voice and captions (11):** Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada, Malayalam, Odia, Punjabi, English
- **Captions only (12):** Assamese, Urdu, Nepali, Konkani, Kashmiri, Sindhi, Sanskrit, Santali, Manipuri, Bodo, Maithili, Dogri

The cricket phrasebook covers all 11 voiced languages. The kabaddi one covers Hindi, Marathi, Tamil, Telugu and Kannada.

## Run it

You need Node.js 22 or later and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
git clone https://github.com/adityasarade/harbhasha-live.git
cd harbhasha-live
npm install
cp .env.example .env   # add your key
npm run dev
```

Open http://localhost:3000. **Watch** plays a sample match. **Commentate** lets you call it yourself, and uses credits on your key.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the site. The public demo stops at ₹60 a day, ₹15 a visitor and ₹500 in total. Change these in `.env`. |
| `npm test` | Runs the tests. No key needed. |
| `npm run eval` | Scores the re-voiced lines on 40 cricket lines, with and without the phrasebook. Uses credits. |
| `npm run broadcast -- --help` | Turns a video into an HLS stream with a language menu. Needs `ffmpeg`. See [its guide](tools/broadcast/README.md). |

## Tested and not tested

- The web app has been tried in desktop Chrome and at phone screen sizes. It has not been tried on real phones, Safari or Firefox.
- **Man or woman:** right on 97 of 100 test lines from synthetic voices that were kept out of the tuning, and on all 65 lines of a real recording of two men.
- **Who is speaking:** a man and a woman are told apart reliably. Two similar voices are not: the two men in that recording were taken for one person. Told there were two, it still put only about 60% of lines with the right one.
- **Tone:** on 26 lines labelled by hand, Prism got the kind of line right on 22 and big play or not on 23.
- **Voices:** speech to text read back all 100 dubs of the sample match with 1 to 6% of letters wrong, depending on the language.
- Voice cloning with your own key has not been tested.
- The broadcast tool dubbed a one-minute match at live speed into Hindi, Marathi and Tamil, with Urdu captions. All ten lines made it on time with a 12-second hold. That was a local file: it has not been tried with a live camera feed.
- No native speaker has checked the phrasebooks yet. Entries we are unsure of are in [REVIEW.md](src/core/phrasebook/REVIEW.md). Corrections are welcome.
- We also ran 45 seconds of [real Twenty20 commentary](https://commons.wikimedia.org/wiki/File:Twenty20_game_commentary.ogg) (CC BY-SA 3.0), with two people talking almost without a pause. The Hindi dub was at most 0.9 seconds late and the Marathi one 2.4. Of 14 dubs, 4 were held back because no version passed the fact check.
- On 24 varied cricket lines in ten languages, 218 of 240 re-voiced lines passed the fact check first time. The rest were rewritten or replaced by a plain translation.
- The voices were chosen by measurement. The first man is an English-language persona, and no native speaker has judged his accent in the other languages yet.
- The sample match is spoken by two synthetic voices, a man and a woman. Its six and wicket are the best of several takes. The dubs are what the engine made from them.
- The fact check can miss a mistake. In one test a wrong Marathi word for "bowler" got through, so a real broadcast still needs a person listening.

## Credits

Match footage by Acabashi, from Wikimedia Commons, CC BY-SA 4.0. See [public/sample/CREDITS.md](public/sample/CREDITS.md). The commentary is ours.
