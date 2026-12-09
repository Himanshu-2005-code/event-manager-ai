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

describe("review fixes", () => {
  it("adds up every buffer line in the contingency check", async () => {
    const { checkBudget } = await import("@/lib/checks");
    const lines = [
      { category: "Venue", percent: 40, reason: "hall" },
      { category: "Food", percent: 40, reason: "meals" },
      { category: "Reserve", percent: 10, reason: "spare" },
      { category: "Emergency buffer", percent: 10, reason: "spare" },
    ];
    const problems = checkBudget({ lines }, context()).map((i) => i.problem).join(" ");
    expect(problems).toContain("Contingency is 20%");
  });

  it("measures the day from the earliest start to the latest end, even if unsorted", async () => {
    const { checkSchedule } = await import("@/lib/checks");
    const items = [
      { start: "20:00", end: "23:00", activity: "Party", owner: "Host" },
      { start: "05:00", end: "06:00", activity: "Setup", owner: "Host" },
    ];
    expect(checkSchedule({ items }).some((i) => i.problem.includes("18.0 hours"))).toBe(true);
  });

  it("refuses true/false as a number of guests", async () => {
    const { planRequestSchema } = await import("@/lib/schema");
    const base = { eventType: "wedding", date: "2027-03-01", budget: 500000 };
    expect(planRequestSchema.safeParse({ ...base, guests: true }).success).toBe(false);
    expect(planRequestSchema.safeParse({ ...base, guests: "200" }).success).toBe(true);
    for (const empty of ["", "  ", null]) {
      const result = planRequestSchema.safeParse({ ...base, guests: empty });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe("Guests must be a number.");
    }
  });

  it("makes no model calls once the browser has left", async () => {
    const { Orchestrator } = await import("@/lib/agents/orchestrator");
    let calls = 0;
    const llm = { generateJson: () => ((calls += 1), Promise.reject(new Error("should not run"))) };
    const gone = new AbortController();
    gone.abort();
    const plan = await new Orchestrator(llm, () => {}, 45_000, gone.signal).run(context());
    expect(calls).toBe(0);
    expect(plan.source).toBe("fallback");
  });

  it("shows at most one System warning per plan", async () => {
    const { Orchestrator } = await import("@/lib/agents/orchestrator");
    const events: { agent: string }[] = [];
    const broken = { generateJson: () => Promise.reject(new Error("timeout")) };
    const warn = (await import("vitest")).vi.spyOn(console, "warn").mockImplementation(() => {});
    await new Orchestrator(broken, (e) => events.push(e)).run(context());
    warn.mockRestore();
    expect(events.filter((e) => e.agent === "System")).toHaveLength(1);
  });
});

describe("third review round", () => {
  it("never lets a hung call stall a request", async () => {
    const { withTimeout } = await import("@/lib/agents/llm");
    const hung = new Promise<string>(() => {});
    await expect(withTimeout(hung, 10, "timed out")).rejects.toThrow("timed out");
    await expect(withTimeout(Promise.resolve("ok"), 1000, "timed out")).resolves.toBe("ok");
  });

  it("words the final message to match what the user will see", async () => {
    const { finalMessage } = await import("@/lib/agents/orchestrator");
    expect(finalMessage(1, true, [])).toMatch(/Approved after 1/);
    expect(finalMessage(2, false, [])).toMatch(/repaired the last problems/);
    const note = { area: "budget" as const, problem: "Decor is high.", fix: "Lower decor." };
    expect(finalMessage(2, false, [note])).toMatch(/1 minor note/);
  });
});
