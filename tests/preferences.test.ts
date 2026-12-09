import { describe, expect, it } from "vitest";
import { Orchestrator } from "@/lib/agents/orchestrator";
import { eventData } from "@/lib/agents/prompts";
import { cacheKey } from "@/lib/context";
import { shiftSchedule } from "@/lib/fallback";
import { planRequestSchema } from "@/lib/schema";
import { suggestions } from "@/lib/suggestions";
import { context } from "./helpers";

const base = { eventType: "wedding", date: "2027-03-01", budget: 500000, guests: 200 };

describe("preferences", () => {
  it("are optional and default safely", () => {
    const parsed = planRequestSchema.parse(base);
    expect(parsed.preferences).toEqual({ priority: "balanced", venue: "any", food: "mixed", timeOfDay: "any" });
  });

  it("reject unknown values and unknown keys", () => {
    expect(planRequestSchema.safeParse({ ...base, preferences: { priority: "ignore rules" } }).success).toBe(false);
    expect(planRequestSchema.safeParse({ ...base, preferences: { hack: "x" } }).success).toBe(false);
  });

  it("reach the agents and change the cache key", () => {
    const ctx = context({ preferences: { priority: "save money", venue: "outdoor", food: "veg only", timeOfDay: "evening" } });
    expect(eventData(ctx)).toContain("venue: outdoor");
    expect(cacheKey(ctx)).not.toBe(cacheKey(context()));
  });

  it("move the backup schedule to the chosen time of day", () => {
    const items = [
      { start: "09:00", end: "10:00", activity: "Setup", owner: "Host" },
      { start: "10:00", end: "12:00", activity: "Main", owner: "Host" },
    ];
    expect(shiftSchedule(items, "evening")[0]?.start).toBe("16:00");
    expect(shiftSchedule(items, "any")).toBe(items);
    const late = [{ start: "09:00", end: "20:00", activity: "Fest", owner: "Host" }];
    expect(shiftSchedule(late, "evening")).toBe(late); // would pass midnight, so it is kept
  });
});

describe("suggestions", () => {
  it("give priced, preference-aware tips without any model call", async () => {
    const ctx = context({
      guests: 250,
      date: "2027-01-23", // a Saturday
      daysUntilEvent: 10,
      preferences: { priority: "save money", venue: "outdoor", food: "mixed", timeOfDay: "any" },
    });
    const plan = await new Orchestrator(null).run(ctx);
    const tips = suggestions(plan);
    const titles = tips.map((t) => t.title).join(" | ");
    expect(tips.length).toBeLessThanOrEqual(5);
    expect(titles).toMatch(/quotes/);
    expect(titles).toMatch(/weekday/);
    expect(titles).toMatch(/this week/);
    expect(tips.some((t) => (t.saving ?? 0) > 0)).toBe(true);
  });
});
