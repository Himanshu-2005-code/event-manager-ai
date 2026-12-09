import { Orchestrator } from "./agents/orchestrator";
import type { LlmClient } from "./agents/llm";
import { TtlCache } from "./cache";
import { contextWarnings } from "./checks";
import { buildContext, cacheKey, InputError } from "./context";
import { planRequestSchema, type FinalPlan, type TraceEvent } from "./schema";

/** One line of the newline-delimited JSON stream the browser reads. */
export type StreamMessage =
  | { type: "trace"; event: TraceEvent }
  | { type: "result"; plan: FinalPlan; warnings: string[]; cached: boolean }
  | { type: "error"; message: string }
  | { type: "ping" };

/** How often the server sends a small "still working" line, so networks never close a quiet connection. */
export const HEARTBEAT_MS = 5_000;

export const MAX_BODY_BYTES = 2_048;

export type ParseResult = { ok: true; context: ReturnType<typeof buildContext> } | { ok: false; message: string };

/** Validates raw input into an EventContext. Never throws; returns a user-safe message instead. */
export function parseInput(raw: unknown, today?: string): ParseResult {
  const result = planRequestSchema.safeParse(raw);
  if (!result.success) {
    return { ok: false, message: result.error.issues[0]?.message ?? "Invalid input." };
  }
  try {
    return { ok: true, context: buildContext(result.data, today) };
  } catch (error) {
    if (error instanceof InputError) return { ok: false, message: error.message };
    throw error;
  }
}

const encoder = new TextEncoder();
const line = (message: StreamMessage) => encoder.encode(`${JSON.stringify(message)}\n`);

/** Runs the agents and streams their progress, then the final plan. Cached plans return at once. */
export function planStream(
  context: ReturnType<typeof buildContext>,
  llm: LlmClient | null,
  cache: TtlCache<FinalPlan>,
  heartbeatMs: number = HEARTBEAT_MS,
): ReadableStream<Uint8Array> {
  const key = cacheKey(context);
  const warnings = contextWarnings(context);
  let closed = false;
  const abort = new AbortController();
  return new ReadableStream({
    async start(controller) {
      /** Enqueue safely: after the browser disconnects, further writes are skipped instead of throwing. */
      const send = (message: StreamMessage) => {
        if (closed) return;
        try {
          controller.enqueue(line(message));
        } catch {
          closed = true;
        }
      };
      const cached = cache.get(key);
      if (cached) {
        send({ type: "trace", event: { agent: "System", status: "done", message: "Served instantly from cache." } });
        send({ type: "result", plan: cached, warnings, cached: true });
        closed = true;
        controller.close();
        return;
      }
      const heartbeat = setInterval(() => send({ type: "ping" }), heartbeatMs);
      try {
        const orchestrator = new Orchestrator(llm, (event) => send({ type: "trace", event }), undefined, abort.signal);
        const plan = await orchestrator.run(context);
        if (plan.source === "ai") cache.set(key, plan);
        send({ type: "result", plan, warnings, cached: false });
      } catch (error) {
        console.error("Planning failed:", error instanceof Error ? error.message : error);
        send({ type: "error", message: "Something went wrong while planning. Please try again." });
      } finally {
        clearInterval(heartbeat);
        if (!closed) {
          closed = true;
          controller.close();
        }
      }
    },
    cancel() {
      closed = true; // The browser left: stop writing and skip any further model calls.
      abort.abort();
    },
  });
}
