import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/plan/route";
import { isRetryable } from "@/lib/agents/llm";
import { TtlCache } from "@/lib/cache";
import { mastermindSchema, workhorseSchema } from "@/lib/schema";
import { planStream } from "@/lib/service";
import { context } from "./helpers";

const task = (area: string) => ({ area, instruction: "Do this part of the plan well.", constraints: [] });
const profile = { scale: "small", style: "evening party", keyPriorities: ["fun"] };

describe("hardening", () => {
  it("rejects a Mastermind plan that assigns the same area twice", () => {
    const tasks = [task("schedule"), task("schedule"), task("budget")];
    expect(mastermindSchema.safeParse({ eventProfile: profile, tasks, assumptions: [] }).success).toBe(false);
  });

  it("rejects an empty Workhorse answer so another model is tried", () => {
    expect(workhorseSchema.safeParse({}).success).toBe(false);
  });

  it("treats broken JSON from a model as retryable", () => {
    expect(isRetryable(new SyntaxError("Unexpected token } in JSON"))).toBe(true);
    expect(isRetryable(new Error("Invalid API key"))).toBe(false);
  });

  it("stops writing quietly when the browser disconnects", async () => {
    const stream = planStream(context(), null, new TtlCache(10, 1000), 5);
    const reader = stream.getReader();
    await reader.read();
    await expect(reader.cancel()).resolves.toBeUndefined();
  });

  it("rejects an oversized body from its declared size before reading it", async () => {
    const request = new Request("http://localhost/api/plan", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "999999", host: "localhost", origin: "http://localhost" },
      body: "{}",
    });
    expect((await POST(request as never)).status).toBe(413);
  });
});
