/**
 * Every bulbul:v4-flash persona (261), as listed by the API itself on 26 December 2026.
 */
import type { LangCode, Speaker } from "./types";

export interface Voice {
  id: string;
  name: string;
  style: string;
}

const IDS: Partial<Record<LangCode, string>> = {
  "hi-IN": "ratan_hi_sports aarti_hi_customer aayan_hi_conversational aditya_hi_conversational aditya_hi_sales advait_hi_character amit_hi_conversational anand_hi_documentary anand_hi_news aparna_hi_customer aparna_hi_kyc aryaman_hi_ads ashok_hi_character ashok_hi_news ashutosh_hi_conversational chaitra_hi_customer chhavi_hi_kids chirag_hi_social girish_hi_devotional ishita_hi_ads ishita_hi_ads_informal ishita_hi_banking ishita_hi_devotional ishita_hi_edtech ishita_hi_numbers ishita_hi_social kabir_hi_conversational kavya_hi_conversational kunal_hi_kids mahesh_hi_documentary manan_hi_conversational mani_hi_conversational mani_hi_devotional mohit_hi_conversational mukul_hi_ads mukul_hi_suspense nachiket_hi_devotional priya_hi_recovery rahul_hi_conversational ratan_hi_customer_expressive ratan_hi_devotional ratan_hi_documentary ratan_hi_latenight ratan_hi_latenight_warm ratan_hi_recovery ratan_hi_social rehan_hi_social ritu_hi_ads_formal ritu_hi_ads_informal ritu_hi_banking ritu_hi_conversation ritu_hi_customer ritu_hi_customer_utility ritu_hi_customer_warm ritu_hi_edtech ritu_hi_edtech_bot ritu_hi_insurance ritu_hi_kids ritu_hi_medical ritu_hi_reels ritu_hi_sales ritu_hi_social ritu_hi_social_lively roopa_hi_companion roopa_hi_conversational roopa_hi_market roopa_hi_narration roopa_hi_recovery sanchita_hi_ads_formal sanchita_hi_ads_informal sanchita_hi_assistant sanchita_hi_banking sanchita_hi_edtech sanchita_hi_feedback sanchita_hi_interview sanchita_hi_kyc sanchita_hi_market sanchita_hi_romantic sanchita_hi_social sarika_hi_conversation shalini_hi_companion shalini_hi_social shilpa_hi_narration shreya_hi_conversational shreya_hi_news shruti_hi_edtech shubh_hi_ads shubh_hi_customer shubh_hi_devotional shubh_hi_ecomm shubh_hi_recovery shubh_hi_stories_dramatic shubh_hi_stories_mixed simran_hi_assistant simran_hi_automobile simran_hi_conversation simran_hi_latenight simran_hi_narration simran_hi_news simran_hi_news_breaking simran_hi_recovery simran_hi_sales simran_hi_social_energetic simran_hi_social_excited suchitra_hi_ecomm suhani_hi_social suman_hi_companion sumit_hi_conversational sunny_hi_ads sunny_hi_reels tanya_hi_narration tarun_hi_conversational tarun_hi_sales vaibhav_hi_social vandana_hi_ecomm vipul_hi_social ishita_enhi_companion ishita_enhi_customer ishita_enhi_customer_expressive sanchita_enhi_companion shalini_enhi_companion shalini_enhi_customer shubh_enhi_ads shubh_enhi_banking shubh_enhi_companion simran_enhi_banking_expressive simran_enhi_companion simran_enhi_customer sunny_enhi_customer",
  "en-IN": "ashwin_en_sports_energetic aditi_en_stories amelia_en_conversational aparna_en_companion aparna_en_edtech ashwin_en_sports chandrika_en_stories dev_en_conversational dev_en_recovery deven_en_conversation girish_en_devotional girish_en_documentary ishita_en_customer ishita_en_medical ishita_en_numbers ishita_en_social ishita_en_stories kalpit_en_edtech nachiket_en_ads neha_en_customer neha_en_latenight nupur_en_kids ojas_en_social payal_en_edtech ritu_en_edtech ritu_en_latenight ritu_en_medical ritu_en_reels rohan_en_recovery roopa_en_conversational rustom_en_suspense sanchita_en_companion sanchita_en_insurance sanchita_en_market sanchita_en_recovery sanchita_en_social sarang_en_narration shabana_en_edtech shalini_en_companion shalini_en_customer shubh_en_ads shubh_en_audiobook shubh_en_narration shubh_en_narration_gentle shubh_en_numbers shubh_en_recovery shubh_en_sports simran_en_ads simran_en_automobile simran_en_conversation simran_en_customer simran_en_edtech simran_en_edtech_bot simran_en_narration simran_en_recovery simran_en_sales simran_en_therapist sophia_en_conversational sunny_en_social varun_en_ads varun_en_suspense zarina_en_conversation ishita_enhi_companion ishita_enhi_customer ishita_enhi_customer_expressive sanchita_enhi_companion shalini_enhi_companion shalini_enhi_customer shubh_enhi_ads shubh_enhi_banking shubh_enhi_companion simran_enhi_banking_expressive simran_enhi_companion simran_enhi_customer sunny_enhi_customer",
  "bn-IN": "arnab_bn_conversation bimal_bn_suspense roopa_bn_conversational",
  "gu-IN": "pooja_gu_conversational bhavik_gu_conversation pooja_gu_customer",
  "kn-IN": "yashas_kn_sales chaitra_kn_conversation chaitra_kn_narration chetan_kn_conversation darshan_kn_customer hamsa_kn_narration manjunath_kn_ivr prajwal_kn_narration sahana_kn_customer spoorthi_kn_customer suchitra_kn_narration",
  "ml-IN": "sreejith_ml_customer anagha_ml_companion midhun_ml_companion nimisha_ml_companion",
  "mr-IN": "soham_mr_narration ishita_mr_conversational mrunal_mr_narration mukul_mr_stories neha_mr_narration nilesh_mr_conversation ritu_mr_insurance ritu_mr_narration rupali_mr_stories",
  "od-IN": "manas_or_customer ashis_or_customer barsha_or_stories debasish_or_narration ipsita_or_customer jyotirmayee_or_edtech niranjan_or_companion prasanta_or_documentary rashmita_or_companion snigdha_or_customer soumya_or_stories subhashree_or_customer",
  "pa-IN": "anand_pa_conversation anand_pa_customer harpreet_pa_narration jaspal_pa_banking",
  "ta-IN": "aravind_ta_ads aravind_ta_suspense arun_ta_customer gokul_ta_narration ilango_ta_customer meenakshi_ta_narration nila_ta_customer senthil_ta_documentary thenmozhi_ta_customer vijay_ta_narration",
  "te-IN": "chiranjeevi_te_stories bindu_te_customer charan_te_companion harika_te_stories_dramatic kavitha_te_conversation kavitha_te_narration lavanya_te_narration mounika_te_narration pooja_te_conversation raviteja_te_narration sravani_te_companion srinath_te_customer tarun_te_narration venkat_te_narration",
};

const title = (word: string) => word[0].toUpperCase() + word.slice(1);

/** IDs read name_language_style, for example "ashwin_en_sports_energetic". */
function describe(id: string): Voice {
  const [name, tag, ...style] = id.split("_");
  return { id, name: title(name), style: title(style.join(" ")) + (tag === "enhi" ? " (Hindi and English mix)" : "") };
}

export const VOICES = Object.fromEntries(
  Object.entries(IDS).map(([lang, ids]) => [lang, ids.split(" ").map(describe)]),
) as Partial<Record<LangCode, Voice[]>>;

/**
 * The commentary team. One person has one voice in every language, so switching language changes the words and not the
 * commentator. A different actor for each language, as before, made a sports voice in Hindi an advert in Tamil.
 *
 * Picked by measuring on 27 December 2026. First man: the only sports voice that stays level on quiet lines and rises by
 * itself on a six, and Saaras heard back at least 96% of his letters in seven of ten languages and 92% in the rest.
 * First woman: the steadiest of 20 voices, under half a semitone between takes. The second of each sits apart from the first.
 */
const TEAM: Record<Speaker["sounds"], [string, string]> = {
  man: ["ashwin_en_sports_energetic", "sunny_en_social"],
  woman: ["shilpa_hi_narration", "shreya_hi_news"],
};

/** Where each of them speaks on a quiet line, in Hz, so a dub can be placed as far above it as the commentator was above theirs. */
export const USUAL_HZ: Partial<Record<string, number>> = { ashwin_en_sports_energetic: 135, shilpa_hi_narration: 214 };

/** The voice for a line: the same one for the same person, whatever the language. Lines with no known speaker get the first. */
export function defaultVoice(lang: LangCode, speaker: Speaker = { sounds: "man", nth: 0 }): string | undefined {
  return VOICES[lang] && TEAM[speaker.sounds][Math.min(speaker.nth, 1)];
}

const KNOWN = new Set(Object.values(VOICES).flatMap((list) => list.map((v) => v.id)));

/** Any persona may speak any language, so this does not tie a voice to one. */
export const isVoice = (id: string) => KNOWN.has(id);
