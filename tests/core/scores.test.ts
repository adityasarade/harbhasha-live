import { describe, expect, it } from "vitest";
import { scoresAsDigits } from "../../src/core/facts";

describe("scoresAsDigits", () => {
  it.each([
    ["Sixty six for five after sixteen overs, chasing ninety nine to win.", "66 for 5 after 16 overs, chasing 99 to win."],
    ["They need thirty-three from the last four overs.", "They need 33 from the last four overs."],
    ["One forty two for no loss", "142 for no loss"],
    ["two hundred and six on the board", "206 on the board"],
  ])("%s", (line, expected) => expect(scoresAsDigits(line)).toBe(expected));

  it.each(["Down on one knee and away for six!", "Taken at second slip.", "Back to back: six, four, six!", "66 for 5 already"])(
    "leaves small numbers alone: %s",
    (line) => expect(scoresAsDigits(line)).toBe(line),
  );
});
