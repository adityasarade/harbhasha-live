import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TransportError } from "../../src/client/transport";

const store = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data };
};
const send = vi.fn();
let tab: ReturnType<typeof store>;
let device: ReturnType<typeof store>;
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("window", {});
  vi.stubGlobal("sessionStorage", (tab = store()));
  vi.stubGlobal("localStorage", (device = store()));
  vi.stubGlobal("fetch", send.mockReset());
});
afterEach(() => vi.unstubAllGlobals());

it("keeps the key for the tab, on the device only when asked, and forgets it everywhere", async () => {
  const { getKey, setKey } = await import("../../src/client/ownKey");
  expect(getKey()).toBeNull();
  setKey("abc");
  expect([getKey(), tab.data.size, device.data.size]).toEqual(["abc", 1, 0]);
  setKey("abc", true);
  expect(device.data.size).toBe(1);
  setKey(null);
  expect([getKey(), tab.data.size, device.data.size]).toEqual([null, 0, 0]);
});

it("sends the key with paid requests only, and explains a refused one", async () => {
  const { setKey } = await import("../../src/client/ownKey");
  const { HttpTransport } = await import("../../src/client/transport");
  setKey("abc");
  const t = new HttpTransport();
  send.mockImplementation(async () => Response.json({}));
  await t.health();
  expect(new Headers(send.mock.calls[0][1].headers).has("x-sarvam-key")).toBe(false);
  await t.tryKey("another");
  expect(new Headers(send.mock.calls[1][1].headers).get("x-sarvam-key")).toBe("another");
  send.mockImplementation(async () => Response.json({ error: { code: "key_refused", message: "No." } }, { status: 401 }));
  await expect(t.tryKey("another")).rejects.toMatchObject({ kind: "key-refused", message: "No." } satisfies Partial<TransportError>);
});
