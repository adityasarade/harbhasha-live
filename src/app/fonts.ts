import {
  Anek_Bangla,
  Anek_Devanagari,
  Anek_Gujarati,
  Anek_Gurmukhi,
  Anek_Kannada,
  Anek_Latin,
  Anek_Malayalam,
  Anek_Odia,
  Anek_Tamil,
  Anek_Telugu,
  Noto_Nastaliq_Urdu,
  Noto_Sans_Arabic,
  Noto_Sans_Meetei_Mayek,
  Noto_Sans_Ol_Chiki,
} from "next/font/google";

// Anek is one family drawn for ten scripts, so every language speaks in the same voice on the page.
// Only the interface font is preloaded. A script's font is fetched when its letters first appear.
const latin = Anek_Latin({ subsets: ["latin"], axes: ["wdth"], variable: "--f-anek" });
const devanagari = Anek_Devanagari({ subsets: ["devanagari"], axes: ["wdth"], preload: false, adjustFontFallback: false, variable: "--f-deva" });
const bangla = Anek_Bangla({ subsets: ["bengali"], axes: ["wdth"], preload: false, adjustFontFallback: false, variable: "--f-beng" });
const gujarati = Anek_Gujarati({ subsets: ["gujarati"], axes: ["wdth"], preload: false, adjustFontFallback: false, variable: "--f-gujr" });
const gurmukhi = Anek_Gurmukhi({ subsets: ["gurmukhi"], axes: ["wdth"], preload: false, adjustFontFallback: false, variable: "--f-guru" });
const odia = Anek_Odia({ subsets: ["oriya"], axes: ["wdth"], preload: false, adjustFontFallback: false, variable: "--f-orya" });
const tamil = Anek_Tamil({ subsets: ["tamil"], axes: ["wdth"], preload: false, adjustFontFallback: false, variable: "--f-taml" });
const telugu = Anek_Telugu({ subsets: ["telugu"], axes: ["wdth"], preload: false, adjustFontFallback: false, variable: "--f-telu" });
const kannada = Anek_Kannada({ subsets: ["kannada"], axes: ["wdth"], preload: false, adjustFontFallback: false, variable: "--f-knda" });
const malayalam = Anek_Malayalam({ subsets: ["malayalam"], axes: ["wdth"], preload: false, adjustFontFallback: false, variable: "--f-mlym" });
const olChiki = Noto_Sans_Ol_Chiki({ subsets: ["ol-chiki"], preload: false, adjustFontFallback: false, variable: "--f-olck" });
const meetei = Noto_Sans_Meetei_Mayek({ subsets: ["meetei-mayek"], preload: false, adjustFontFallback: false, variable: "--f-mtei" });
const arabic = Noto_Sans_Arabic({ subsets: ["arabic"], preload: false, adjustFontFallback: false, variable: "--f-arab" });
const nastaliq = Noto_Nastaliq_Urdu({ subsets: ["arabic"], preload: false, adjustFontFallback: false, variable: "--f-nast" });

export const fontVariables = [
  latin, devanagari, bangla, gujarati, gurmukhi, odia, tamil, telugu, kannada, malayalam, olChiki, meetei, arabic, nastaliq,
]
  .map((f) => f.variable)
  .join(" ");
