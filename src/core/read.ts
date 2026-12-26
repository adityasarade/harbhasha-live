/**
 * Reads the room before anything is written: what kind of commentary a line is, whether a big play is happening in it, and
 * which sport it is. "That six changed the game" and "SIX!" share a word and nothing else, so words alone cannot decide this.
 * Prism answers all three questions in one call, with the lines before as context.
 */
import type { PrismAnswer, PrismQuestion } from "./sarvam";
import type { Domain, Kind } from "./types";

const KINDS: Record<Kind, string> = {
  call: "Live call: says what is happening on the field at this very moment, such as a ball, a shot, a catch or a raid",
  score: "Score: reads out runs, wickets, overs, points, time left or what is needed to win",
  analysis: "Analysis: explains, judges or gives a view on something that has already happened, a player, or tactics",
  buildup: "Build-up: sets the scene just before the next ball, raid or kick",
  chat: "Chat: greets, jokes, introduces someone, or talks about anything other than the play",
};

const SPORTS: Record<Domain, string> = {
  cricket: "Cricket",
  kabaddi: "Kabaddi",
  football: "Football",
  news: "A news bulletin",
  general: "Something else, such as an event, a speech or another sport",
};

export const readQuestions = (sport: boolean): Record<string, PrismQuestion> => ({
  kind: { type: "choice", instructions: "A TV commentator says `line`. What kind of commentary is it?", criteria: KINDS },
  big: {
    type: "noul",
    instructions:
      "Is `line` the call of a huge moment as it happens: a six, a wicket falling, a goal, a super tackle or super raid, or the win itself? Answer no for a score update, an ordinary shot or run, a look back at an earlier moment, or a view about one.",
  },
  ...(sport ? { sport: { type: "choice" as const, instructions: "What is being commentated on, judging by `line` and `earlier`?", criteria: SPORTS } } : {}),
});

export interface Reading {
  kind?: Kind;
  /** 0 to 1: how sure Prism is that a huge moment is happening in this line. */
  big?: number;
  sport?: Domain;
}

/** Below this the answer is a guess, so it is left out and the rules in code decide. */
const SURE = 0.6;

export function readAnswers(answers: Record<string, PrismAnswer>): Reading {
  const pick = <T extends string>(name: string, known: Record<T, string>): T | undefined => {
    const a = answers[name];
    return a?.type === "choice" && a.choice in known && (a.probabilities[a.choice] ?? a.confidence) >= SURE ? (a.choice as T) : undefined;
  };
  return { kind: pick("kind", KINDS), big: answers.big?.type === "noul" ? answers.big.noul : undefined, sport: pick("sport", SPORTS) };
}
