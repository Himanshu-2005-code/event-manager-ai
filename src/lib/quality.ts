import { sumAmounts } from "./budget";
import { checkBudget, checkChecklist, checkSchedule, LIMITS } from "./checks";
import type { FinalPlan } from "./schema";

export interface QualityCheck {
  label: string;
  passed: boolean;
  detail: string;
}

/**
 * Re-checks the finished plan with the same hard rules Devil's Advocate uses,
 * so the user can see the proof instead of trusting the AI.
 */
export function qualityChecks(plan: FinalPlan): QualityCheck[] {
  const { context } = plan;
  const total = sumAmounts(plan.budget);
  const contingency = plan.budget.find((line) => /contingency|buffer|emergency/i.test(line.category));
  const budgetIssues = checkBudget({ lines: plan.budget }, context);
  const scheduleIssues = checkSchedule({ items: plan.schedule });
  const checklistIssues = checkChecklist({ tasks: plan.checklist }, context);
  return [
    {
      label: "Budget adds up to the exact rupee",
      passed: total === context.budget,
      detail: `₹${total.toLocaleString("en-IN")} of ₹${context.budget.toLocaleString("en-IN")} allocated`,
    },
    {
      label: "Safe budget shares",
      passed: budgetIssues.length === 0,
      detail:
        budgetIssues[0]?.problem ??
        `No item above ${LIMITS.maxLineShare}%; contingency ${contingency?.percent ?? 0}% (target ${LIMITS.contingencyMin}–${LIMITS.contingencyMax}%)`,
    },
    {
      label: "Schedule is in order",
      passed: scheduleIssues.length === 0,
      detail: scheduleIssues[0]?.problem ?? `${plan.schedule.length} slots, no overlaps, under ${LIMITS.maxScheduleHours} hours`,
    },
    {
      label: "Every deadline is possible",
      passed: checklistIssues.length === 0,
      detail:
        checklistIssues[0]?.problem ??
        `${plan.checklist.length} tasks, all due between today and the event day (${context.daysUntilEvent} days left)`,
    },
  ];
}
