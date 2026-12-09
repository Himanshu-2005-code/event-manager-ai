// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { streamPlan } from "@/components/Planner";
import type { LlmClient } from "@/lib/agents/llm";
import { TtlCache } from "@/lib/cache";
import { planStream } from "@/lib/service";
import { context } from "./helpers";

const values = {
  eventType: "wedding",
  customEventType: "",
  date: "2027-03-01",
  budget: "500000",
  guests: "200",
  priority: "balanced",
  venue: "any",
  food: "mixed",
  timeOfDay: "any",
};
const handlers = () => ({ onTrace: vi.fn(), onResult: vi.fn(), onError: vi.fn() });

afterEach(() => vi.unstubAllGlobals());

describe("connection safety", () => {
  it("sends heartbeat lines while a slow model is thinking", async () => {
    const slow: LlmClient = {
      generateJson: <T,>() =>
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), 60)),
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const text = await new Response(planStream(context(), slow, new TtlCache(10, 1000), 10)).text();
    warn.mockRestore();
    expect(text).toContain('{"type":"ping"}');
    expect(text).toContain('"type":"result"');
  });

  it("reports a dropped connection so the page can reconnect", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network error")));
    expect(await streamPlan(values, handlers())).toBe("dropped");
  });

  it("treats a stream that ends without a plan as dropped", async () => {
    const body = '{"type":"trace","event":{"agent":"Mastermind","status":"working","message":"x"}}\n';
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { status: 200 })));
    const h = handlers();
    expect(await streamPlan(values, h)).toBe("dropped");
    expect(h.onTrace).toHaveBeenCalledOnce();
  });

  it("never retries a server error such as a rate limit", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "Too many requests." }, { status: 429 })));
    await expect(streamPlan(values, handlers())).rejects.toThrow("Too many requests.");
  });
});
