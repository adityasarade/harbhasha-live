# HarBhasha Live

**One commentary box in. Every Indian language out, while the match is on.**

*Har bhasha* means "every language". One commentator speaks, and viewers hear the match in their own language, in time with the picture.

> **Status, 26 December 2026:** day 1 of building, for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), Open Initiative track. The engine, web app and broadcast tool are in progress. This page lists only what works.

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

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design.

## Run it

You need Node.js 22 or later and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
npm install
cp .env.example .env   # add your key
npm run dev
```
