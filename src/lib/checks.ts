import type { BudgetDraft, Checklist, EventContext, Issue, Schedule } from "./schema";

/**
 * Deterministic checks the Devil's Advocate runs before asking the model.
 * Code never gets maths or dates wrong, so these are the hard rules.
 */

export const LIMITS = {
  percentTolerance: 5,
  maxLineShare: 60,
  contingencyMin: 3,
  contingencyMax: 15,
  maxScheduleHours: 16,
  tightBudgetPerGuest: 300,
} as const;

const CONTINGENCY = /(contingenc|buffer|emergenc|miscellaneous|reserve)/i;
const FOOD = /(food|cater|meal|refreshment|dinner|lunch|snack|beverage)/i;

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

const normalise = (text: string) => text.trim().toLowerCase();

export function checkSchedule(schedule: Schedule): Issue[] {
  const issues: Issue[] = [];
  const items = schedule.items;
  items.forEach((item, i) => {
    if (toMinutes(item.end) <= toMinutes(item.start)) {
      issues.push({
        area: "schedule",
        problem: `"${item.activity}" ends (${item.end}) before or when it starts (${item.start}).`,
        fix: "Give every activity an end time after its start time, on the same day.",
      });
    }
    const next = items[i + 1];
    if (next && toMinutes(next.start) < toMinutes(item.end)) {
      issues.push({
        area: "schedule",
        problem: `"${next.activity}" starts at ${next.start}, before "${item.activity}" ends at ${item.end}.`,
        fix: "Order activities by start time with no overlaps.",
      });
    }
  });
  if (items.length > 0) {
    // Use the earliest start and latest end, so the check works even if items arrive unsorted.
    const startMin = Math.min(...items.map((item) => toMinutes(item.start)));
    const endMax = Math.max(...items.map((item) => toMinutes(item.end)));
    const hours = (endMax - startMin) / 60;
    if (hours > LIMITS.maxScheduleHours) {
      issues.push({
        area: "schedule",
        problem: `The day runs ${hours.toFixed(1)} hours, which is too long for guests.`,
        fix: `Fit the event-day schedule within ${LIMITS.maxScheduleHours} hours.`,
      });
    }
  }
  return issues;
}

function duplicateNames(names: string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const name of names.map(normalise)) {
    if (seen.has(name)) dupes.add(name);
    seen.add(name);
  }
  return [...dupes];
}

export function checkBudget(draft: BudgetDraft, context: EventContext): Issue[] {
  const issues: Issue[] = [];
  const total = draft.lines.reduce((sum, line) => sum + line.percent, 0);
  if (Math.abs(total - 100) > LIMITS.percentTolerance) {
    issues.push({
      area: "budget",
      problem: `Budget percentages add up to ${total.toFixed(1)}%, not 100%.`,
      fix: "Make the percentages add up to exactly 100.",
    });
  }
  for (const line of draft.lines) {
    if (line.percent > LIMITS.maxLineShare) {
      issues.push({
        area: "budget",
        problem: `"${line.category}" takes ${line.percent}% of the budget.`,
        fix: `Keep any single category at or below ${LIMITS.maxLineShare}%.`,
      });
    }
  }
  // Add up every buffer-style line, so two 10% "reserve" lines cannot hide a 20% buffer.
  const bufferLines = draft.lines.filter((line) => CONTINGENCY.test(line.category));
  const contingency = bufferLines.length
    ? { percent: bufferLines.reduce((sum, line) => sum + line.percent, 0) }
    : undefined;
  if (!contingency) {
    issues.push({
      area: "budget",
      problem: "There is no contingency buffer for surprises.",
      fix: `Add a "Contingency" line of ${LIMITS.contingencyMin}-${LIMITS.contingencyMax}%.`,
    });
  } else if (contingency.percent < LIMITS.contingencyMin || contingency.percent > LIMITS.contingencyMax) {
    issues.push({
      area: "budget",
      problem: `Contingency is ${contingency.percent}%.`,
      fix: `Set contingency between ${LIMITS.contingencyMin}% and ${LIMITS.contingencyMax}%.`,
    });
  }
  if (context.guests >= 2 && !draft.lines.some((line) => FOOD.test(line.category))) {
    issues.push({
      area: "budget",
      problem: `${context.guests} guests are coming but there is no food or catering line.`,
      fix: "Add a food and beverages category sized for the guest count.",
    });
  }
  for (const name of duplicateNames(draft.lines.map((line) => line.category))) {
    issues.push({ area: "budget", problem: `"${name}" appears twice.`, fix: "Merge duplicate categories." });
  }
  return issues;
}

export function checkChecklist(checklist: Checklist, context: EventContext): Issue[] {
  const issues: Issue[] = [];
  const late = checklist.tasks.filter((task) => task.daysBefore > context.daysUntilEvent);
  if (late.length > 0) {
    issues.push({
      area: "checklist",
      problem: `${late.length} task(s) are due before today (event is ${context.daysUntilEvent} day(s) away), e.g. "${late[0]?.task}".`,
      fix: `Every daysBefore must be between 0 and ${context.daysUntilEvent}.`,
    });
  }
  if (!checklist.tasks.some((task) => task.priority === "high")) {
    issues.push({
      area: "checklist",
      problem: "No task is marked high priority.",
      fix: "Mark the critical bookings (venue, food) as high priority.",
    });
  }
  if (!checklist.tasks.some((task) => task.daysBefore === 0)) {
    issues.push({
      area: "checklist",
      problem: "Nothing is planned for the event day itself.",
      fix: "Add event-day tasks such as setup and a final walkthrough (daysBefore 0).",
    });
  }
  for (const name of duplicateNames(checklist.tasks.map((task) => task.task))) {
    issues.push({ area: "checklist", problem: `"${name}" appears twice.`, fix: "Remove duplicate tasks." });
  }
  return issues;
}

/** Warnings for the user that no agent can fix (they come from the inputs themselves). */
export function contextWarnings(context: EventContext): string[] {
  const warnings: string[] = [];
  if (context.budgetPerGuest < LIMITS.tightBudgetPerGuest) {
    warnings.push(
      `Your budget is about ₹${context.budgetPerGuest} per guest, which is very tight. The plan keeps costs minimal.`,
    );
  }
  if (context.daysUntilEvent < 7) {
    warnings.push(`The event is only ${context.daysUntilEvent} day(s) away, so tasks are compressed.`);
  }
  return warnings;
}
