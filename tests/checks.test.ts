import { describe, expect, it } from "vitest";
import { checkBudget, checkChecklist, checkSchedule, contextWarnings, toMinutes } from "@/lib/checks";
import { context } from "./helpers";

const goodBudget = {
  lines: [
    { category: "Venue", percent: 30, reason: "space for guests" },
    { category: "Food & beverages", percent: 45, reason: "meals for 50" },
    { category: "Decor", percent: 17, reason: "theme" },
    { category: "Contingency", percent: 8, reason: "buffer" },
  ],
};

describe("checkSchedule", () => {
  it("accepts an ordered, non-overlapping day", () => {
    expect(
      checkSchedule({
        items: [
          { start: "17:00", end: "18:00", activity: "Setup", owner: "Host" },
          { start: "18:00", end: "20:00", activity: "Party", owner: "Host" },
          { start: "20:00", end: "21:00", activity: "Dinner", owner: "Caterer" },
        ],
      }),
    ).toEqual([]);
  });

  it("flags overlaps, reversed times and very long days", () => {
    const issues = checkSchedule({
      items: [
        { start: "06:00", end: "09:00", activity: "Setup", owner: "Host" },
        { start: "08:30", end: "08:00", activity: "Reversed", owner: "Host" },
        { start: "10:00", end: "23:30", activity: "Party", owner: "Host" },
      ],
    });
    const text = issues.map((i) => i.problem).join(" ");
    expect(text).toMatch(/before "Setup" ends/);
    expect(text).toMatch(/ends \(08:00\) before/);
    expect(text).toMatch(/too long/);
    expect(issues.every((i) => i.area === "schedule")).toBe(true);
  });

  it("converts times to minutes", () => {
    expect(toMinutes("09:30")).toBe(570);
  });
});

describe("checkBudget", () => {
  it("accepts a sensible split", () => {
    expect(checkBudget(goodBudget, context())).toEqual([]);
  });

  it("catches a wrong total, a huge line, missing contingency and food", () => {
    const issues = checkBudget(
      {
        lines: [
          { category: "Venue", percent: 80, reason: "big hall" },
          { category: "Decor", percent: 30, reason: "flowers" },
          { category: "Music", percent: 10, reason: "dj" },
        ],
      },
      context(),
    );
    const text = issues.map((i) => i.problem).join(" ");
    expect(text).toMatch(/add up to 120/);
    expect(text).toMatch(/takes 80%/);
    expect(text).toMatch(/no contingency/);
    expect(text).toMatch(/no food/);
  });

  it("checks the contingency range and duplicate categories", () => {
    const issues = checkBudget(
      {
        lines: [
          { category: "Food", percent: 40, reason: "meals" },
          { category: "food", percent: 30, reason: "snacks" },
          { category: "Contingency", percent: 30, reason: "buffer" },
        ],
      },
      context(),
    );
    const text = issues.map((i) => i.problem).join(" ");
    expect(text).toMatch(/Contingency is 30%/);
    expect(text).toMatch(/appears twice/);
  });

  it("does not demand food for a single guest", () => {
    const solo = { lines: goodBudget.lines.filter((l) => !/Food/.test(l.category)) };
    const issues = checkBudget(solo, context({ guests: 1 }));
    expect(issues.some((i) => /food/i.test(i.problem))).toBe(false);
  });
});

describe("checkChecklist", () => {
  const base = [
    { task: "Book venue", daysBefore: 30, owner: "Host", priority: "high" as const },
    { task: "Send invites", daysBefore: 20, owner: "Host", priority: "medium" as const },
    { task: "Order cake", daysBefore: 5, owner: "Host", priority: "medium" as const },
    { task: "Confirm vendors", daysBefore: 2, owner: "Host", priority: "low" as const },
    { task: "Setup", daysBefore: 0, owner: "Host", priority: "high" as const },
  ];

  it("accepts a valid checklist", () => {
    expect(checkChecklist({ tasks: base }, context())).toEqual([]);
  });

  it("flags tasks due before today, no high priority, no event-day task and duplicates", () => {
    const tasks = base.map((t) => ({ ...t, priority: "low" as const, daysBefore: t.daysBefore + 1 }));
    tasks.push({ ...tasks[0]! });
    const issues = checkChecklist({ tasks }, context({ daysUntilEvent: 10 }));
    const text = issues.map((i) => i.problem).join(" ");
    expect(text).toMatch(/due before today/);
    expect(text).toMatch(/No task is marked high/);
    expect(text).toMatch(/event day itself/);
    expect(text).toMatch(/appears twice/);
  });
});

describe("contextWarnings", () => {
  it("warns about tight budgets and short notice", () => {
    expect(contextWarnings(context({ budgetPerGuest: 100, daysUntilEvent: 3 }))).toHaveLength(2);
    expect(contextWarnings(context())).toEqual([]);
  });
});
