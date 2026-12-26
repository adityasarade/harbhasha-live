import type { Domain, LangCode, Phrasebook } from "../types";
import * as bn from "./bn";
import * as en from "./en";
import * as gu from "./gu";
import * as hi from "./hi";
import * as kn from "./kn";
import * as ml from "./ml";
import * as mr from "./mr";
import * as od from "./od";
import * as pa from "./pa";
import * as ta from "./ta";
import * as te from "./te";

const BOOKS: Partial<Record<LangCode, Partial<Record<Domain, Phrasebook>>>> = {
  "bn-IN": bn,
  "en-IN": en,
  "gu-IN": gu,
  "hi-IN": hi,
  "kn-IN": kn,
  "ml-IN": ml,
  "mr-IN": mr,
  "od-IN": od,
  "pa-IN": pa,
  "ta-IN": ta,
  "te-IN": te,
};

export function getPhrasebook(lang: LangCode, domain: Domain): Phrasebook | undefined {
  return BOOKS[lang]?.[domain];
}
