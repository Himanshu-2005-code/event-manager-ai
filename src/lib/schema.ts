import { z } from "zod";

/** Event types offered in the form. "other" lets the user describe their own. */
export const EVENT_TYPES = [
  "wedding",
  "birthday party",
  "corporate conference",
  "college fest",
  "product launch",
  "workshop",
  "baby shower",
  "anniversary",
  "farewell party",
  "other",
] as const;

export const MIN_BUDGET = 1_000;
export const MAX_BUDGET = 100_000_000;
export const MIN_GUESTS = 1;
export const MAX_GUESTS = 10_000;
/** How far ahead an event can be planned, in days. */
export const MAX_DAYS_AHEAD = 730;

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

/** Letters, numbers, spaces and a few safe punctuation marks only. */
const safeText = /^[\p{L}\p{N} ,.&'()-]+$/u;

/** Optional choices. Each has a safe default, so the 4 required inputs stay the only must-haves. */
export const PREFERENCE_OPTIONS = {
  priority: ["balanced", "save money", "guest experience"],
  venue: ["any", "indoor", "outdoor"],
  food: ["mixed", "veg only", "non-veg"],
  timeOfDay: ["any", "morning", "afternoon", "evening"],
} as const;

export const preferencesSchema = z
  .object({
    priority: z.enum(PREFERENCE_OPTIONS.priority).default("balanced"),
    venue: z.enum(PREFERENCE_OPTIONS.venue).default("any"),
    food: z.enum(PREFERENCE_OPTIONS.food).default("mixed"),
    timeOfDay: z.enum(PREFERENCE_OPTIONS.timeOfDay).default("any"),
  })
  .strict();

export type Preferences = z.infer<typeof preferencesSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
  priority: "balanced",
  venue: "any",
  food: "mixed",
  timeOfDay: "any",
};

/**
 * `Number(true)`, `Number("")` and `Number(null)` give 1 or 0, which would hide the real problem.
 * Turn booleans, empty text and null into NaN so they fail with "must be a number".
 */
const rejectBoolean = (value: unknown) =>
  typeof value === "boolean" || value === null || (typeof value === "string" && value.trim() === "") ? Number.NaN : value;

export const planRequestSchema = z
  .object({
    eventType: z.enum(EVENT_TYPES),
    customEventType: z
      .string()
      .trim()
      .max(40, "Keep the event name under 40 characters.")
      .refine((text) => text === "" || safeText.test(text), "Use only letters, numbers and simple punctuation.")
      .optional(),
    date: z.string().regex(isoDate, "Use the date picker (YYYY-MM-DD)."),
    preferences: preferencesSchema.default(DEFAULT_PREFERENCES),
    budget: z.preprocess(rejectBoolean, z.coerce
      .number({ error: "Budget must be a number." })
      .int("Budget must be a whole number of rupees.")
      .min(MIN_BUDGET, `Budget must be at least ₹${MIN_BUDGET.toLocaleString("en-IN")}.`)
      .max(MAX_BUDGET, "Budget is too large.")),
    guests: z.preprocess(rejectBoolean, z.coerce
      .number({ error: "Guests must be a number." })
      .int("Guests must be a whole number.")
      .min(MIN_GUESTS, "At least 1 guest.")
      .max(MAX_GUESTS, `At most ${MAX_GUESTS.toLocaleString("en-IN")} guests.`)),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.eventType === "other" && !value.customEventType) {
      ctx.addIssue({ code: "custom", path: ["customEventType"], message: "Describe your event type." });
    }
  });

export type PlanRequest = z.infer<typeof planRequestSchema>;

/** The validated request plus derived facts every agent shares. */
export interface EventContext {
  eventName: string;
  date: string;
  budget: number;
  guests: number;
  daysUntilEvent: number;
  budgetPerGuest: number;
  preferences: Preferences;
}

// ---------- Agent output shapes (validated with zod, never trusted raw) ----------

export const AREAS = ["schedule", "budget", "checklist"] as const;
export type Area = (typeof AREAS)[number];

export const mastermindSchema = z.object({
  eventProfile: z.object({
    scale: z.enum(["intimate", "small", "medium", "large", "massive"]),
    style: z.string().max(80),
    keyPriorities: z.array(z.string().max(80)).min(1).max(5),
  }),
  tasks: z
    .array(
      z.object({
        area: z.enum(AREAS),
        instruction: z.string().min(10).max(400),
        constraints: z.array(z.string().max(160)).max(6),
      }),
    )
    .length(3)
    .refine((tasks) => new Set(tasks.map((task) => task.area)).size === 3, "Assign each area exactly once."),
  assumptions: z.array(z.string().max(160)).max(6),
});
export type MastermindPlan = z.infer<typeof mastermindSchema>;

const time = /^([01]\d|2[0-3]):[0-5]\d$/;

export const scheduleSchema = z.object({
  items: z
    .array(
      z.object({
        start: z.string().regex(time),
        end: z.string().regex(time),
        activity: z.string().min(2).max(100),
        owner: z.string().min(2).max(40),
      }),
    )
    .min(3)
    .max(14),
});
export type Schedule = z.infer<typeof scheduleSchema>;

export const budgetDraftSchema = z.object({
  lines: z
    .array(
      z.object({
        category: z.string().min(2).max(40),
        percent: z.number().min(0).max(100),
        reason: z.string().min(5).max(160),
      }),
    )
    .min(3)
    .max(10),
});
export type BudgetDraft = z.infer<typeof budgetDraftSchema>;

export const checklistSchema = z.object({
  tasks: z
    .array(
      z.object({
        task: z.string().min(3).max(120),
        daysBefore: z.number().int().min(0).max(MAX_DAYS_AHEAD),
        owner: z.string().min(2).max(40),
        priority: z.enum(["high", "medium", "low"]),
      }),
    )
    .min(5)
    .max(20),
});
export type Checklist = z.infer<typeof checklistSchema>;

/** Workhorse answers every requested area in one call (fewer requests, kinder to rate limits). */
export const workhorseSchema = z
  .object({
    schedule: scheduleSchema.optional(),
    budget: budgetDraftSchema.optional(),
    checklist: checklistSchema.optional(),
  })
  .refine((out) => Boolean(out.schedule ?? out.budget ?? out.checklist), "Return at least one requested area.");
export type WorkhorseOutput = z.infer<typeof workhorseSchema>;

export const reviewSchema = z.object({
  approved: z.boolean(),
  issues: z
    .array(
      z.object({
        area: z.enum(AREAS),
        problem: z.string().min(5).max(200),
        fix: z.string().min(5).max(200),
      }),
    )
    .max(8),
});
export type Review = z.infer<typeof reviewSchema>;
export type Issue = Review["issues"][number];

/** Budget line after the code has turned percentages into exact rupee amounts. */
export interface BudgetLine {
  category: string;
  percent: number;
  amount: number;
  reason: string;
}

export interface ChecklistTask {
  task: string;
  dueDate: string;
  daysBefore: number;
  owner: string;
  priority: "high" | "medium" | "low";
}

export interface FinalPlan {
  context: EventContext;
  profile: MastermindPlan["eventProfile"];
  assumptions: string[];
  schedule: Schedule["items"];
  budget: BudgetLine[];
  checklist: ChecklistTask[];
  approved: boolean;
  remainingIssues: Issue[];
  rounds: number;
  /** Every problem Devil's Advocate sent back, with the round it was caught in. */
  caught: (Issue & { round: number })[];
  source: "ai" | "fallback";
}

/** One line in the agent timeline the user watches. */
export interface TraceEvent {
  agent: "Mastermind" | "Workhorse" | "Devil's Advocate" | "System";
  status: "working" | "done" | "sent-back" | "approved" | "warning";
  message: string;
  /** Number of problems found, on "sent-back" events. */
  issues?: number;
}
