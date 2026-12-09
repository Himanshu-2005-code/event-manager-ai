/** Splits streamed text into complete JSON lines, keeping any unfinished tail for the next chunk. */
export function splitNdjson(buffer: string): { lines: unknown[]; rest: string } {
  const parts = buffer.split("\n");
  const rest = parts.pop() ?? "";
  const lines: unknown[] = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    try {
      lines.push(JSON.parse(trimmed));
    } catch {
      // Skip a malformed line rather than breaking the whole stream.
    }
  }
  return { lines, rest };
}

/** Reads an NDJSON response body and calls onMessage for every line. */
export async function readNdjson(body: ReadableStream<Uint8Array>, onMessage: (message: unknown) => void): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const { lines, rest } = splitNdjson(done ? `${buffer}\n` : buffer);
    lines.forEach(onMessage);
    buffer = rest;
    if (done) break;
  }
}
