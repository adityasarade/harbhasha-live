import {
  Anek_Latin,
  Noto_Nastaliq_Urdu,
  Noto_Sans_Arabic,
  Noto_Sans_Bengali,
  Noto_Sans_Devanagari,
  Noto_Sans_Gujarati,
  Noto_Sans_Gurmukhi,
  Noto_Sans_Kannada,
  Noto_Sans_Malayalam,
  Noto_Sans_Meetei_Mayek,
  Noto_Sans_Ol_Chiki,
  Noto_Sans_Oriya,
  Noto_Sans_Tamil,
  Noto_Sans_Telugu,
} from "next/font/google";

// Only the interface font is preloaded. A script's font is fetched when its letters first appear.
const anek = Anek_Latin({ subsets: ["latin"], axes: ["wdth"], variable: "--f-anek" });

const devanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], preload: false, adjustFontFallback: false, variable: "--f-deva" });
const bengali = Noto_Sans_Bengali({ subsets: ["bengali"], preload: false, adjustFontFallback: false, variable: "--f-beng" });
const gujarati = Noto_Sans_Gujarati({ subsets: ["gujarati"], preload: false, adjustFontFallback: false, variable: "--f-gujr" });
const gurmukhi = Noto_Sans_Gurmukhi({ subsets: ["gurmukhi"], preload: false, adjustFontFallback: false, variable: "--f-guru" });
const odia = Noto_Sans_Oriya({ subsets: ["oriya"], preload: false, adjustFontFallback: false, variable: "--f-orya" });
const tamil = Noto_Sans_Tamil({ subsets: ["tamil"], preload: false, adjustFontFallback: false, variable: "--f-taml" });
const telugu = Noto_Sans_Telugu({ subsets: ["telugu"], preload: false, adjustFontFallback: false, variable: "--f-telu" });
const kannada = Noto_Sans_Kannada({ subsets: ["kannada"], preload: false, adjustFontFallback: false, variable: "--f-knda" });
const malayalam = Noto_Sans_Malayalam({ subsets: ["malayalam"], preload: false, adjustFontFallback: false, variable: "--f-mlym" });
const olChiki = Noto_Sans_Ol_Chiki({ subsets: ["ol-chiki"], preload: false, adjustFontFallback: false, variable: "--f-olck" });
const meetei = Noto_Sans_Meetei_Mayek({ subsets: ["meetei-mayek"], preload: false, adjustFontFallback: false, variable: "--f-mtei" });
const arabic = Noto_Sans_Arabic({ subsets: ["arabic"], preload: false, adjustFontFallback: false, variable: "--f-arab" });
const nastaliq = Noto_Nastaliq_Urdu({ subsets: ["arabic"], preload: false, adjustFontFallback: false, variable: "--f-nast" });

export const fontVariables = [
  anek, devanagari, bengali, gujarati, gurmukhi, odia, tamil, telugu, kannada, malayalam, olChiki, meetei, arabic, nastaliq,
]
  .map((f) => f.variable)
  .join(" ");
