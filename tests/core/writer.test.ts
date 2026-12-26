import { afterEach, expect, it, vi } from "vitest";
import { createSarvamClient } from "../../src/core/sarvam";

afterEach(() => vi.unstubAllGlobals());

const ask = () => createSarvamClient("key").write({ system: "s", user: "u", keys: ["plain"], maxTokens: 50 });
const reply = () => Response.json({ choices: [{ message: { content: '{"plain":"Six."}' } }], usage: { prompt_tokens: 100, completion_tokens: 10 } });

it("switches to the sibling writer when the first is at its limit", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("", { status: 429 })).mockResolvedValueOnce(reply());
  vi.stubGlobal("fetch", send);
  expect((await ask()).lines).toEqual({ plain: "Six." });
  expect(send.mock.calls.map((c) => JSON.parse(c[1]?.body as string).model)).toEqual(["sarvam-105b-conversations", "sarvam-105b"]);
});

it("does not try twice when the key is refused", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response("", { status: 403 }));
  vi.stubGlobal("fetch", send);
  await expect(ask()).rejects.toMatchObject({ kind: "auth" });
  expect(send).toHaveBeenCalledTimes(1);
});
