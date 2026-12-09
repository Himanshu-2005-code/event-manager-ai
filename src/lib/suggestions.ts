import { formatINR } from "./budget";
import { LIMITS } from "./checks";
import type { FinalPlan } from "./schema";

export interface Suggestion {
  title: string;
  detail: string;
  /** Rough saving in rupees, when one can be estimated from the plan. */
  saving?: number;
}

type Rule = (plan: FinalPlan) => Suggestion | null;

const MAX_SUGGESTIONS = 5;

const biggestCost: Rule = ({ budget }) => {
  const biggest = [...budget].sort((a, b) => b.amount - a.amount)[0];
  if (!biggest || biggest.percent < 30) return null;
  const saving = Math.round(biggest.amount * 0.1);
  return {
    title: `Get three quotes for ${biggest.category.toLowerCase()}`,
    detail: `It is your biggest cost (${biggest.percent}%). A deal just 10% better saves about ${formatINR(saving)}.`,
    saving,
  };
};

const tightBudget: Rule = ({ context }) =>
  context.budgetPerGuest < LIMITS.tightBudgetPerGuest * 2
    ? {
        title: "The budget per guest is tight",
        detail: `You have about ${formatINR(context.budgetPerGuest)} per guest. A buffet, fewer courses or a shorter guest list will stretch it.`,
      }
    : null;

const weekdayDate: Rule = ({ context, budget }) => {
  const day = new Date(`${context.date}T00:00:00Z`).getUTCDay();
  if ((day !== 0 && day !== 6) || context.preferences.priority === "guest experience") return null;
  const venue = budget.find((line) => /venue|hall|space/i.test(line.category));
  return {
    title: "Think about a weekday date",
    detail: "Your date is a weekend. Many venues and vendors charge less from Monday to Thursday.",
    saving: venue ? Math.round(venue.amount * 0.15) : undefined,
  };
};

const timing: Rule = ({ context }) => {
  if (context.daysUntilEvent < 21) {
    return {
      title: "Book the venue and caterer this week",
      detail: `Only ${context.daysUntilEvent} days are left. Choose vendors with ready-made packages to avoid rush charges.`,
    };
  }
  return context.daysUntilEvent > 90
    ? {
        title: "Lock in early-booking rates",
        detail: "You have time. Paying a small advance now often fixes a lower price before the season fills up.",
      }
    : null;
};

const outdoorBackup: Rule = ({ context }) =>
  context.preferences.venue === "outdoor"
    ? {
        title: "Keep a rain backup",
        detail: "Hold a tent or an indoor space, and use the contingency money for it if the weather turns.",
      }
    : null;

const bigCrowd: Rule = ({ context }) =>
  context.guests >= 200
    ? {
        title: "Use QR code check-in",
        detail: "A free Google Form with a QR code at the gate makes entry fast for a big crowd.",
      }
    : null;

const PRIORITY_TIPS: Partial<Record<FinalPlan["context"]["preferences"]["priority"], Suggestion>> = {
  "save money": {
    title: "Let volunteers handle small jobs",
    detail: "Friends or club members can manage decor, photos and music, which frees money for food and the venue.",
  },
  "guest experience": {
    title: "Spend where guests notice",
    detail: "Food, seating comfort and good sound matter most. Keep the contingency for last-minute upgrades.",
  },
};

const priorityTip: Rule = ({ context }) => PRIORITY_TIPS[context.preferences.priority] ?? null;

const RULES: Rule[] = [biggestCost, tightBudget, weekdayDate, timing, outdoorBackup, bigCrowd, priorityTip];

/**
 * Practical next steps worked out in code from the finished plan and the user's
 * preferences. No extra model call, so suggestions are instant and free.
 */
export function suggestions(plan: FinalPlan): Suggestion[] {
  return RULES.map((rule) => rule(plan))
    .filter((tip): tip is Suggestion => tip !== null)
    .slice(0, MAX_SUGGESTIONS);
}
