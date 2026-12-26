/** Reads newline-delimited JSON as it arrives. Network chunks can split a line, or a letter, anywhere. */
export async function* readNdjson<T>(body: ReadableStream<Uint8Array>): AsyncGenerator<T> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      pending += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = pending.split("\n");
      pending = done ? "" : (lines.pop() ?? "");
      for (const line of lines) {
        const parsed = parse<T>(line);
        if (parsed !== undefined) yield parsed;
      }
      if (done) return;
    }
  } finally {
    // Reached early when the caller stops listening. Tells the server to stop too.
    await reader.cancel().catch(() => {});
  }
}

/** One broken line must not take down the rest of the stream. */
function parse<T>(line: string): T | undefined {
  if (!line.trim()) return undefined;
  try {
    return JSON.parse(line) as T;
  } catch {
    console.warn("Skipped a line that was not JSON", line.slice(0, 120));
    return undefined;
  }
}
