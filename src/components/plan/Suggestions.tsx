import type { FinalPlan } from "@/lib/schema";
import { formatINR } from "@/lib/budget";
import { suggestions } from "@/lib/suggestions";

/** Instant, code-based next steps that save money or stress (no extra AI call). */
export function Suggestions({ plan }: { plan: FinalPlan }) {
  const list = suggestions(plan);
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="tips-title" className="tips">
      <h3 id="tips-title">Smart suggestions</h3>
      <ul>
        {list.map((tip) => (
          <li key={tip.title}>
            <strong>{tip.title}</strong>
            {tip.saving ? <span className="saving"> Save about {formatINR(tip.saving)}</span> : null}
            <br />
            {tip.detail}
          </li>
        ))}
      </ul>
    </section>
  );
}
