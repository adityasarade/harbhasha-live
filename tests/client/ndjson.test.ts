import { describe, expect, it, vi } from "vitest";
import { readNdjson } from "../../src/client/ndjson";

const bytes = (s: string) => new TextEncoder().encode(s);
const stream = (chunks: Uint8Array[], onCancel?: () => void) =>
  new ReadableStream<Uint8Array>({
    pull(c) {
      const next = chunks.shift();
      if (next) c.enqueue(next);
      else c.close();
    },
    cancel: onCancel,
  });
const all = async <T>(s: ReadableStream<Uint8Array>) => {
  const out: T[] = [];
  for await (const x of readNdjson<T>(s)) out.push(x);
  return out;
};

describe("readNdjson", () => {
  const events = [{ type: "heard", text: "बोल्ड! गेंद अंदर आई" }, { type: "line", text: "கோல்!" }, { type: "done" }];
  const wire = bytes(events.map((e) => JSON.stringify(e)).join("\n"));

  it.each([1, 2, 3, 7, 1000])("survives chunks of %i bytes, even inside a letter", async (size) => {
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < wire.length; i += size) chunks.push(wire.slice(i, i + size));
    expect(await all(stream(chunks))).toEqual(events);
  });

  it("yields each line as soon as it is complete", async () => {
    let push!: ReadableStreamDefaultController<Uint8Array>;
    const it = readNdjson<{ n: number }>(new ReadableStream({ start: (c) => void (push = c) }));
    push.enqueue(bytes('{"n":1}\n{"n":'));
    expect((await it.next()).value).toEqual({ n: 1 });
    push.enqueue(bytes("2}\r\n\n"));
    expect((await it.next()).value).toEqual({ n: 2 });
    push.close();
    expect((await it.next()).done).toBe(true);
  });

  it("skips a broken line and carries on", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await all(stream([bytes('{"n":1}\noops\n{"n":2}\n')]))).toEqual([{ n: 1 }, { n: 2 }]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("tells the server to stop when the reader leaves early", async () => {
    const cancelled = vi.fn();
    const it = readNdjson(stream([bytes('{"n":1}\n'), bytes('{"n":2}\n'), bytes("{}\n")], cancelled));
    await it.next();
    await it.return(undefined);
    expect(cancelled).toHaveBeenCalled();
  });
});
