"use client";

import { useEffect, useRef } from "react";
import type { FinalPlan } from "@/lib/schema";
import { BudgetBar } from "./plan/BudgetBar";
import { BudgetTable } from "./plan/BudgetTable";
import { ChecklistView } from "./plan/ChecklistView";
import { downloadIcs } from "./plan/format";
import { QualityReport } from "./plan/QualityReport";
import { ScheduleTable } from "./plan/ScheduleTable";
import { Suggestions } from "./plan/Suggestions";
import { Summary } from "./plan/Summary";

/** The finished plan: summary, proof of quality, suggestions, then schedule, budget and checklist. */
export function PlanResult({ plan, warnings, cached }: { plan: FinalPlan; warnings: string[]; cached: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [plan]);

  return (
    <section className="card result" aria-labelledby="result-title">
      <h2 id="result-title" ref={heading} tabIndex={-1}>
        Your event plan
      </h2>
      <Summary plan={plan} warnings={warnings} cached={cached} />
      <div className="actions">
        <button type="button" onClick={() => downloadIcs(plan)}>
          Download calendar (.ics)
        </button>
        <button type="button" onClick={() => window.print()}>
          Print plan
        </button>
      </div>
      <QualityReport plan={plan} />
      <Suggestions plan={plan} />
      <ScheduleTable plan={plan} />
      <BudgetBar plan={plan} />
      <BudgetTable plan={plan} />
      <ChecklistView plan={plan} />
      {plan.assumptions.length > 0 && (
        <details>
          <summary>Assumptions the agents made</summary>
          <ul>
            {plan.assumptions.map((a, i) => (
              <li key={`${i}-${a}`}>{a}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
