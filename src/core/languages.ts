import type { LangCode } from "./types";

export interface Language {
  code: LangCode;
  name: string;
  native: string;
  /** Bulbul can speak it. */
  voice: boolean;
  /** Sarvam voice cloning can speak it. */
  clone: boolean;
  rtl?: boolean;
}

/** Every language Sarvam supports for speech to text and translation (23). Source: docs.sarvam.ai supported languages. */
export const LANGUAGES: readonly Language[] = [
  { code: "hi-IN", name: "Hindi", native: "हिन्दी", voice: true, clone: true },
  { code: "bn-IN", name: "Bengali", native: "বাংলা", voice: true, clone: true },
  { code: "mr-IN", name: "Marathi", native: "मराठी", voice: true, clone: true },
  { code: "te-IN", name: "Telugu", native: "తెలుగు", voice: true, clone: true },
  { code: "ta-IN", name: "Tamil", native: "தமிழ்", voice: true, clone: true },
  { code: "gu-IN", name: "Gujarati", native: "ગુજરાતી", voice: true, clone: true },
  { code: "kn-IN", name: "Kannada", native: "ಕನ್ನಡ", voice: true, clone: true },
  { code: "ml-IN", name: "Malayalam", native: "മലയാളം", voice: true, clone: true },
  { code: "od-IN", name: "Odia", native: "ଓଡ଼ିଆ", voice: true, clone: true },
  { code: "pa-IN", name: "Punjabi", native: "ਪੰਜਾਬੀ", voice: true, clone: true },
  { code: "en-IN", name: "English", native: "English", voice: true, clone: true },
  { code: "as-IN", name: "Assamese", native: "অসমীয়া", voice: false, clone: true },
  { code: "ur-IN", name: "Urdu", native: "اردو", voice: false, clone: false, rtl: true },
  { code: "ne-IN", name: "Nepali", native: "नेपाली", voice: false, clone: false },
  { code: "kok-IN", name: "Konkani", native: "कोंकणी", voice: false, clone: false },
  { code: "ks-IN", name: "Kashmiri", native: "کٲشُر", voice: false, clone: false, rtl: true },
  { code: "sd-IN", name: "Sindhi", native: "سنڌي", voice: false, clone: false, rtl: true },
  { code: "sa-IN", name: "Sanskrit", native: "संस्कृतम्", voice: false, clone: false },
  { code: "sat-IN", name: "Santali", native: "ᱥᱟᱱᱛᱟᱲᱤ", voice: false, clone: false },
  { code: "mni-IN", name: "Manipuri", native: "ꯃꯩꯇꯩꯂꯣꯟ", voice: false, clone: false },
  { code: "brx-IN", name: "Bodo", native: "बड़ो", voice: false, clone: false },
  { code: "mai-IN", name: "Maithili", native: "मैथिली", voice: false, clone: false },
  { code: "doi-IN", name: "Dogri", native: "डोगरी", voice: false, clone: false },
];

export const VOICED = LANGUAGES.filter((l) => l.voice);
export const byCode = (code: LangCode): Language => {
  const found = LANGUAGES.find((l) => l.code === code);
  if (!found) throw new Error(`Unsupported language: ${code}`);
  return found;
};
