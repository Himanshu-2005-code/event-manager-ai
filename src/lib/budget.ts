import type { BudgetDraft, BudgetLine } from "./schema";

/**
 * Turns the Workhorse's percentages into rupee amounts that add up to the
 * budget exactly. Percentages are rescaled to 100 first, then the largest
 * remainder method hands out the leftover rupees, so no rupee is lost or
 * invented by rounding.
 */
export function allocateBudget(total: number, draft: BudgetDraft): BudgetLine[] {
  const lines = draft.lines.filter((line) => line.percent > 0);
  const percentSum = lines.reduce((sum, line) => sum + line.percent, 0);
  if (lines.length === 0 || percentSum <= 0) return [];

  const exact = lines.map((line) => (line.percent / percentSum) * total);
  const floored = exact.map(Math.floor);
  let leftover = total - floored.reduce((a, b) => a + b, 0);

  const order = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of order) {
    if (leftover <= 0) break;
    floored[index] = (floored[index] ?? 0) + 1;
    leftover -= 1;
  }

  return lines.map((line, index) => {
    const amount = floored[index] ?? 0;
    return {
      category: line.category,
      reason: line.reason,
      amount,
      percent: Math.round((amount / total) * 1000) / 10,
    };
  });
}

export function sumAmounts(lines: BudgetLine[]): number {
  return lines.reduce((sum, line) => sum + line.amount, 0);
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
    amount,
  );
}
