import { createDefaultClient } from "@/lib/agents/llm";
import { TtlCache } from "@/lib/cache";
import { clientKey, RateLimiter } from "@/lib/rateLimit";
import type { FinalPlan } from "@/lib/schema";
import { MAX_BODY_BYTES, parseInput, planStream } from "@/lib/service";

const encoder = new TextEncoder();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Agents can take a while when the model is slow; allow up to 2 minutes. */
export const maxDuration = 120;

// Module-level so they live across requests on the same instance.
const cache = new TtlCache<FinalPlan>();
const limiter = new RateLimiter();
const llm = createDefaultClient();

const json = (status: number, message: string) =>
  Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });

/** Rejects cross-site requests: the browser always sends Origin on POST. */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser clients (curl, tests).
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return json(403, "Cross-site requests are not allowed.");
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return json(415, "Send JSON.");
  }
  if (!limiter.allow(clientKey(request.headers))) {
    return json(429, "Too many plans in a minute. Please wait and try again.");
  }

  // Reject large bodies from the declared size before reading anything into memory.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json(413, "Request is too large.");
  const text = await request.text();
  if (encoder.encode(text).length > MAX_BODY_BYTES) return json(413, "Request is too large.");

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json(400, "Invalid JSON.");
  }

  const parsed = parseInput(raw);
  if (!parsed.ok) return json(400, parsed.message);

  return new Response(planStream(parsed.context, llm, cache), {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
