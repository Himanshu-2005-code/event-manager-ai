import type { FinalPlan } from "@/lib/schema";

export const BAR_COLOURS = ["#1f3a5f", "#b36b00", "#1d6b3a", "#6b2fa3", "#0f7b8a", "#a3192b", "#5a6b2f", "#8a4b00"];

/** One stacked bar of the whole budget (decorative; the table below has the same data). */
export function BudgetBar({ plan }: { plan: FinalPlan }) {
  return (
    <div className="budget-bar" aria-hidden="true">
      {plan.budget.map((line, i) => (
        <span
          key={line.category}
          style={{ flexGrow: line.percent, background: BAR_COLOURS[i % BAR_COLOURS.length] }}
          title={`${line.category}: ${line.percent}%`}
        >
          {line.percent >= 8 ? `${line.category} ${line.percent}%` : ""}
        </span>
      ))}
    </div>
  );
}
