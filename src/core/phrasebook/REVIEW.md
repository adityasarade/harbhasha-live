# Phrasebook review list

**Nothing here has been checked by a native speaker.** An AI wrote every entry. `types.ts` says "checked by speakers"; that is not yet true. The eval (`evals/run.ts`) only asks Sarvam Prism whether the event survived, not whether the line sounds natural.

Each language's file holds its terms and examples. Keys and meanings are shared, in `build.ts`. Check Hindi, Marathi and Gujarati first. Kabaddi packs are less tested than cricket (the eval does not cover them).

## Hindi (`hi.ts`)
- `sitter`: "हलवा कैच" is informal; would a broadcaster say it?
- `tail-enders`: "पुछल्ले बल्लेबाज़" can sound dismissive.
- `holed out`: "आउटफ़ील्ड में कैच दे बैठे". The model still produced "होल्ड आउट" at least once.
- `gone fishing`: "ऑफ़ स्टंप के बाहर बल्ला अड़ा बैठे"
- `the charge`: "क्रीज़ से आगे निकलकर मारा" assumes the shot connected.
- `beaten`: "बल्लेबाज़ पूरी तरह चकमा खा गए"

- `chopped on`, `rope`: added later in all 11 languages and not in the eval.

## Marathi (`mr.ts`)
- `bowled`: "त्रिफळाचीत" is newspaper/radio Marathi; TV may just say "बोल्ड".
- `nervous nineties`: "नव्वदीतली धाकधूक" is my coinage.
- `dot ball`: "निर्धाव चेंडू" against plain "डॉट बॉल".
- `gully`: "गली" may want to be "गल्ली".
- `edged`: "बॅटची कड" against "एज".
- `jaffa`, `gone fishing`, `the charge`
- Kabaddi `do-or-die raid` keeps the Hindi "करो या मरो"; `super tackle` / `super raid` left in English.

## Gujarati (`gu.ts`)
- `tail-enders`: "પૂંછડિયા બેટ્સમેન" may be a calque from Hindi.
- `sitter`: "સાવ સહેલો કેચ" is safe but flat; there may be a livelier idiom.
- `edged`: "બેટની ધાર વાગી"
- `beaten`: "થાપ ખાઈ ગયા"
- `cleaned up`: "દાંડિયા ઊડ્યા"
- `jaffa`, `gone fishing`, `the charge`
- Plural/respectful forms ("ગયા", "બચી ગયા") for a batter: check this is how TV speaks.

## Punjabi (`pa.ts`)
- `beaten` "ਝਕਾਨੀ ਖਾ ਗਿਆ", example "ਕਿਆ ਬੋਚਿਆ", `tail-enders`, `nervous nineties`, `gone fishing`.

## Bengali (`bn.ts`)
- `sitter` "লোপ্পা ক্যাচ", `tail-enders` "লেজের দিকের ব্যাটাররা", `through the gate`, `gone fishing`.
- Verb respect level (নিল / নিলেন) is not consistent.

## Tamil (`ta.ts`)
- Whole register: colloquial level may be uneven. `gully` "கல்லி" (also reads as "stone-in"), `through the gate`, `nervous nineties`, `gone fishing`, `the charge`.

## Telugu (`te.ts`)
- `raid` "కూత" (the chant, maybe not the raid), `beaten` "బోల్తా పడ్డాడు", `gone fishing` "గెలికాడు" (may be too slangy), `nervous nineties`.

## Kannada (`kn.ts`)
- `in the air and safe` "ಬಚಾವ್", `beaten`, `gone fishing`, `the charge`, respectful plural verbs for the batter.

## Malayalam (`ml.ts`) - low confidence
- Most full sentences, especially `through the gate`, `beaten`, `gone fishing`, `nervous nineties`, and all examples.

## Odia (`od.ts`) - lowest confidence
- Treat every idiom and example as a draft: `through the gate`, `in the air and safe`, `sitter`, `gone fishing`, `jaffa`, verb endings.

## English (`en.ts`)
- The Hindi hints inside `say` are source idioms to recognise, not words to output. Watch that none leak into English lines.
- Keys are English, so `relevant()` in the engine matches none of them against a Hindi source line; only `style` and examples reach the prompt.
