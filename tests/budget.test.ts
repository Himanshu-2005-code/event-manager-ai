import { describe, expect, it } from "vitest";
import { allocateBudget, formatINR, sumAmounts } from "@/lib/budget";

describe("allocateBudget", () => {
  it("splits the budget so amounts add up exactly", () => {
    const lines = allocateBudget(100_001, {
      lines: [
        { category: "Venue", percent: 33.3, reason: "space" },
        { category: "Food", percent: 33.3, reason: "meals" },
        { category: "Contingency", percent: 33.4, reason: "buffer" },
      ],
    });
    expect(sumAmounts(lines)).toBe(100_001);
    expect(lines.every((l) => Number.isInteger(l.amount))).toBe(true);
  });

  it("rescales percentages that do not add up to 100", () => {
    const lines = allocateBudget(1_000, {
      lines: [
        { category: "A", percent: 30, reason: "first" },
        { category: "B", percent: 30, reason: "second" },
      ],
    });
    expect(lines.map((l) => l.amount)).toEqual([500, 500]);
    expect(lines.map((l) => l.percent)).toEqual([50, 50]);
  });

  it("drops zero-percent lines and handles an empty draft", () => {
    expect(allocateBudget(1_000, { lines: [{ category: "A", percent: 0, reason: "none" }] })).toEqual([]);
  });

  it("works for many awkward splits", () => {
    for (let total = 1_000; total < 1_050; total++) {
      const lines = allocateBudget(total, {
        lines: [1, 2, 3, 4, 5, 6, 7].map((p) => ({ category: `C${p}`, percent: p * 3.7, reason: "x" })),
      });
      expect(sumAmounts(lines)).toBe(total);
    }
  });
});

describe("formatINR", () => {
  it("formats rupees with Indian grouping", () => {
    expect(formatINR(150000)).toContain("1,50,000");
  });
});
