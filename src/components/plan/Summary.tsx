import type { FinalPlan } from "@/lib/schema";
import { formatINR } from "@/lib/budget";
import { prettyDate } from "./format";

/** One-paragraph overview of the plan, its approval badge and any warnings. */
export function Summary({ plan, warnings, cached }: { plan: FinalPlan; warnings: string[]; cached: boolean }) {
  const { context } = plan;
  return (
    <>
      <p className="lead">
        A {plan.profile.scale} {context.eventName} for {context.guests.toLocaleString("en-IN")} guests on{" "}
        {prettyDate(context.date)} ({context.daysUntilEvent} days away), budget {formatINR(context.budget)} (about{" "}
        {formatINR(context.budgetPerGuest)} per guest).
      </p>
      <p className="prefs">
        Preferences: {context.preferences.priority} · venue {context.preferences.venue} · {context.preferences.food} food ·
        time {context.preferences.timeOfDay}
      </p>
      <p className={plan.approved ? "badge ok" : "badge warn"}>
        {plan.approved
          ? `Approved by Devil's Advocate after ${plan.rounds} revision round(s)`
          : plan.remainingIssues.length > 0
            ? "Hard rules enforced; see the reviewer's notes below"
            : "Last problems repaired by the rule-based planner; every hard rule passes"}
        {plan.source === "fallback" ? " · rule-based backup plan" : ""}
        {cached ? " · served from cache" : ""}
      </p>
      {warnings.length > 0 && (
        <ul className="notes" aria-label="Warnings about your inputs">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {plan.remainingIssues.length > 0 && (
        <ul className="notes" aria-label="Reviewer notes">
          {plan.remainingIssues.map((issue) => (
            <li key={issue.problem}>
              {issue.area}: {issue.problem} Suggested fix: {issue.fix}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
