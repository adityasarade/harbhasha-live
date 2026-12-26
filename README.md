# HarBhasha Live

**One commentary box in. Every Indian language out, while the match is on.**

*Har bhasha* means "every language". One commentator speaks, and viewers hear the match in their own language, in time with the picture.

> **Status, 26 December 2026:** built for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), Open Initiative track. See [what is tested and what is not](#tested-and-not-tested).

**Try it: https://harbhasha-live.vercel.app**

## Why

The biggest matches get commentary in a dozen languages. State leagues, women's cricket, kabaddi and local tournaments usually get one or two, because every extra language needs another commentary team.

## How it works

The video is held for about 12 seconds. In that time each line of commentary is heard, re-voiced the way a commentator in that language would call it, checked against the original facts, and spoken.

| Step | Sarvam product |
|---|---|
| Hear the commentator, in any of 23 languages | Saaras v4 |
| Re-voice the line, using a phrasebook for each language | Sarvam 105B |
| Check that no fact changed before it airs | Sarvam Prism |
| Speak it, in 11 languages | Bulbul v4 Flash |
| Caption the other 12 languages, and act as the fallback | Mayura and Sarvam Translate |

If a line fails its fact check, it is rewritten once. If it fails again, a plain translation is used instead. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design.

### A wicket does not sound like a score update

Each line is read as one of five moments: big, exciting, tense, quiet or serious. The words decide, and a raised voice from the commentator can lift a line one step. The moment sets how the line is written and how fast, high and loud it is spoken. In the sample match, the six and the wicket are 2.4 to 4.6 dB louder than quiet play, depending on the language. **Under the hood** shows the moment chosen for every line.

The writer is told to call the action afresh, not translate it, and to keep the English words commentators in each language really use, such as बॉल, टार्गेट and प्रेशर.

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

Open http://localhost:3000. **Watch** plays a sample match. **Take the mic** lets you commentate yourself, and uses credits on your key.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the site. The public demo stops at ₹60 a day, ₹15 a visitor and ₹500 in total. Change these in `.env`. |
| `npm test` | Runs the tests. No key needed. |
| `npm run eval` | Scores the re-voiced lines on 40 cricket lines, with and without the phrasebook. Uses credits. |
| `npm run broadcast -- --help` | Turns a video into an HLS stream with a language menu. Needs `ffmpeg`. See [its guide](tools/broadcast/README.md). |

## Tested and not tested

- The web app has been tried in a desktop browser. It has not been tried on real phones, Safari or Firefox.
- The broadcast tool dubbed a one-minute match at live speed into Hindi, Marathi and Tamil, with Urdu captions. All ten lines made it on time with a 12-second hold. That was a local file: it has not been tried with a live camera feed.
- No native speaker has checked the phrasebooks yet. Entries we are unsure of are in [REVIEW.md](src/core/phrasebook/REVIEW.md). Corrections are welcome.
- We also ran 45 seconds of [real Twenty20 commentary](https://commons.wikimedia.org/wiki/File:Twenty20_game_commentary.ogg) (CC BY-SA 3.0), with two people talking almost without a pause. The Hindi dub was at most 0.9 seconds late and the Marathi one 2.4. Of 14 dubs, 4 were held back because no version passed the fact check.
- On 24 varied cricket lines in ten languages, 218 of 240 re-voiced lines passed the fact check first time. The rest were rewritten or replaced by a plain translation.
- The voices were chosen by measuring pitch movement and by checking that speech to text heard every word back. Nobody has judged them by ear yet.
- The sample match is spoken by a synthetic voice.
- The fact check can miss a mistake. In one test a wrong Marathi word for "bowler" got through, so a real broadcast still needs a person listening.

## Credits

Match footage by Acabashi, from Wikimedia Commons, CC BY-SA 4.0. See [public/sample/CREDITS.md](public/sample/CREDITS.md). The commentary is ours.
