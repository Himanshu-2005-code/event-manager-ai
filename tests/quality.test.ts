import { describe, expect, it } from "vitest";
import { Orchestrator } from "@/lib/agents/orchestrator";
import { qualityChecks } from "@/lib/quality";
import { subtractDays } from "@/lib/context";
import { context } from "./helpers";

describe("qualityChecks", () => {
  it("passes every check for a plan built by the rule-based planner", async () => {
    const plan = await new Orchestrator(null).run(context());
    const checks = qualityChecks(plan);
    expect(checks).toHaveLength(4);
    expect(checks.every((c) => c.passed)).toBe(true);
  });

  it("fails when the budget no longer adds up or a deadline is after the event", async () => {
    const plan = await new Orchestrator(null).run(context());
    const first = plan.budget[0]!;
    const broken = {
      ...plan,
      budget: [{ ...first, amount: first.amount + 1 }, ...plan.budget.slice(1)],
      checklist: [{ ...plan.checklist[0]!, daysBefore: -3, dueDate: subtractDays(plan.context.date, -3) }],
    };
    const result = Object.fromEntries(qualityChecks(broken).map((c) => [c.label, c.passed]));
    expect(result["Budget adds up to the exact rupee"]).toBe(false);
    expect(result["Every deadline is possible"]).toBe(false);
  });
});
