import type { FinalPlan } from "@/lib/schema";
import { qualityChecks } from "@/lib/quality";

/** Proof that the plan is correct: rule checks plus what Devil's Advocate caught. */
export function QualityReport({ plan }: { plan: FinalPlan }) {
  const checks = qualityChecks(plan);
  const passed = checks.filter((c) => c.passed).length;
  return (
    <section aria-labelledby="quality-title" className="quality">
      <h3 id="quality-title">
        Quality report{" "}
        <span className="score">
          {passed}/{checks.length} checks passed
        </span>
      </h3>
      <ul className="checks">
        {checks.map((check) => (
          <li key={check.label} className={check.passed ? "pass" : "fail"}>
            <span aria-hidden="true">{check.passed ? "✔" : "✖"}</span>
            <span className="visually-hidden">{check.passed ? "Passed:" : "Failed:"}</span>
            <strong>{check.label}</strong>
            <span className="detail">{check.detail}</span>
          </li>
        ))}
      </ul>
      {plan.caught.length > 0 && (
        <details>
          <summary>
            Devil&apos;s Advocate caught {plan.caught.length} mistake(s) before you saw them
          </summary>
          <ol className="caught">
            {plan.caught.map((issue, i) => (
              <li key={i}>
                <span className="tag">Round {issue.round}</span> <span className="tag">{issue.area}</span>{" "}
                {issue.problem} <em>Fix asked: {issue.fix}</em>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
