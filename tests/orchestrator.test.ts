import { describe, expect, it, vi } from "vitest";
import type { z } from "zod";
import { sumAmounts } from "@/lib/budget";
import type { LlmClient } from "@/lib/agents/llm";
import { MAX_REVISIONS, Orchestrator } from "@/lib/agents/orchestrator";
import type { TraceEvent } from "@/lib/schema";
import { context } from "./helpers";

const mastermind = {
  eventProfile: { scale: "small", style: "evening birthday party", keyPriorities: ["fun"] },
  tasks: [
    { area: "schedule", instruction: "Plan the evening party schedule.", constraints: ["cake before dinner"] },
    { area: "budget", instruction: "Split the budget for 50 guests.", constraints: [] },
    { area: "checklist", instruction: "List tasks for the next 40 days.", constraints: [] },
  ],
  assumptions: ["INR"],
};
const schedule = {
  items: [
    { start: "17:00", end: "18:00", activity: "Setup", owner: "Host" },
    { start: "18:00", end: "19:00", activity: "Cake cutting", owner: "Host" },
    { start: "19:00", end: "21:00", activity: "Dinner", owner: "Caterer" },
  ],
};
const badBudget = {
  lines: [
    { category: "Venue", percent: 60, reason: "big hall for guests" },
    { category: "Food", percent: 50, reason: "meals for guests" },
    { category: "Decor", percent: 10, reason: "balloons" },
  ],
};
const goodBudget = {
  lines: [
    { category: "Venue", percent: 30, reason: "hall for 50 guests" },
    { category: "Food", percent: 45, reason: "meals for 50 guests" },
    { category: "Decor", percent: 17, reason: "theme decor" },
    { category: "Contingency", percent: 8, reason: "surprises" },
  ],
};
const checklist = {
  tasks: [
    { task: "Book venue", daysBefore: 30, owner: "Host", priority: "high" },
    { task: "Send invites", daysBefore: 25, owner: "Host", priority: "medium" },
    { task: "Order cake", daysBefore: 5, owner: "Host", priority: "medium" },
    { task: "Confirm vendors", daysBefore: 2, owner: "Host", priority: "low" },
    { task: "Setup", daysBefore: 0, owner: "Host", priority: "high" },
  ],
};

/** Fake model: answers by which agent's prompt it receives. */
function fakeLlm(budgets: unknown[], review = { approved: true, issues: [] as unknown[] }): LlmClient & { calls: number } {
  const client = {
    calls: 0,
    async generateJson<T>({ system, user, schema }: { system: string; user: string; schema: z.ZodType<T> }) {
      client.calls += 1;
      let answer: unknown;
      if (system.includes("You are Mastermind")) answer = mastermind;
      else if (system.includes("You are Devil's Advocate")) answer = review;
      else {
        const work: Record<string, unknown> = {};
        if (user.includes("AREA: schedule")) work.schedule = schedule;
        if (user.includes("AREA: checklist")) work.checklist = checklist;
        if (user.includes("AREA: budget")) work.budget = budgets.length > 1 ? budgets.shift() : budgets[0];
        answer = work;
      }
      return schema.parse(answer);
    },
  };
  return client;
}

describe("Orchestrator", () => {
  it("sends bad work back, gets it fixed and approves", async () => {
    const events: TraceEvent[] = [];
    const llm = fakeLlm([badBudget, goodBudget]);
    const plan = await new Orchestrator(llm, (e) => events.push(e)).run(context());

    expect(events.some((e) => e.status === "sent-back" && /budget/.test(e.message))).toBe(true);
    expect(events.at(-1)?.status).toBe("approved");
    expect(plan.approved).toBe(true);
    expect(plan.rounds).toBe(1);
    expect(plan.source).toBe("ai");
    expect(plan.caught.length).toBeGreaterThan(0);
    expect(sumAmounts(plan.budget)).toBe(100_000);
    expect(plan.checklist[0]?.dueDate).toBe("2026-12-21");
  });

  it("stops after the revision limit and enforces hard rules", async () => {
    const llm = fakeLlm([badBudget]);
    const plan = await new Orchestrator(llm).run(context());
    expect(plan.rounds).toBe(MAX_REVISIONS);
    expect(plan.approved).toBe(false);
    expect(sumAmounts(plan.budget)).toBe(100_000);
    expect(plan.budget.some((l) => /contingency/i.test(l.category))).toBe(true);
  });

  it("asks Workhorse for all three areas in a single call", async () => {
    const llm = fakeLlm([goodBudget]);
    const spy = vi.spyOn(llm, "generateJson");
    await new Orchestrator(llm).run(context());
    const workCalls = spy.mock.calls.filter(([o]) => o.system.includes("You are Workhorse"));
    expect(workCalls).toHaveLength(1);
    expect(workCalls[0]?.[0].user).toMatch(/REQUESTED AREAS: schedule, budget, checklist/);
  });

  it("finishes with the rule-based planner when the AI time budget runs out", async () => {
    const slow: LlmClient = { generateJson: () => new Promise(() => {}) };
    const plan = await Promise.race([
      new Orchestrator(slow, () => {}, 0).run(context()),
      new Promise((_, reject) => setTimeout(() => reject(new Error("hung")), 1_000)),
    ]);
    expect((plan as { source: string }).source).toBe("fallback");
  });

  it("re-does only the areas the reviewer flags", async () => {
    const review = {
      approved: false,
      issues: [{ area: "schedule", problem: "No cake cutting.", fix: "Add cake cutting." }],
    };
    const llm = fakeLlm([goodBudget], review);
    const spy = vi.spyOn(llm, "generateJson");
    await new Orchestrator(llm).run(context());
    const budgetCalls = spy.mock.calls.filter(([o]) => o.user.includes("AREA: budget"));
    expect(budgetCalls).toHaveLength(1);
  });

  it("uses the rule-based planner when no model is configured", async () => {
    const plan = await new Orchestrator(null).run(context({ eventName: "corporate conference", daysUntilEvent: 3 }));
    expect(plan.source).toBe("fallback");
    expect(plan.approved).toBe(true);
    expect(sumAmounts(plan.budget)).toBe(100_000);
    expect(plan.checklist.every((t) => t.daysBefore <= 3)).toBe(true);
  });

  it("falls back step by step when the model throws", async () => {
    const events: TraceEvent[] = [];
    const broken: LlmClient = {
      generateJson: () => Promise.reject(new Error("timeout")),
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const plan = await new Orchestrator(broken, (e) => events.push(e)).run(context());
    warn.mockRestore();
    expect(plan.source).toBe("fallback");
    expect(events.some((e) => e.agent === "System" && e.status === "warning")).toBe(true);
    expect(sumAmounts(plan.budget)).toBe(100_000);
  });

  it("keeps an AI plan labelled as AI when only the final review call fails", async () => {
    const llm = fakeLlm([goodBudget]);
    const plain = llm.generateJson.bind(llm);
    llm.generateJson = (options) =>
      options.system.includes("You are Devil's Advocate") ? Promise.reject(new Error("timeout")) : plain(options);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const plan = await new Orchestrator(llm).run(context());
    warn.mockRestore();
    expect(plan.source).toBe("ai");
  });
});
