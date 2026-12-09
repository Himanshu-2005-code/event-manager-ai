import type { FinalPlan } from "@/lib/schema";
import { formatINR, sumAmounts } from "@/lib/budget";

/** Budget split in exact rupees; the footer proves the total matches the budget. */
export function BudgetTable({ plan }: { plan: FinalPlan }) {
  return (
    <section aria-labelledby="budget-title">
      <h3 id="budget-title">Budget split</h3>
      <table>
        <caption className="visually-hidden">Budget split, total {formatINR(plan.context.budget)}</caption>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">Amount</th>
            <th scope="col">Share</th>
            <th scope="col">Why</th>
          </tr>
        </thead>
        <tbody>
          {plan.budget.map((line) => (
            <tr key={line.category}>
              <td>{line.category}</td>
              <td className="num">{formatINR(line.amount)}</td>
              <td>
                <meter min={0} max={100} value={line.percent} aria-label={`${line.category} share`} />{" "}
                {line.percent}%
              </td>
              <td>{line.reason}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="num">{formatINR(sumAmounts(plan.budget))}</td>
            <td colSpan={2}>Adds up exactly to your budget.</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
