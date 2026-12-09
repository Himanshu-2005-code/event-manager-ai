import { allocateBudget } from "../budget";
import { checkBudget, checkChecklist, checkSchedule } from "../checks";
import { subtractDays } from "../context";
import { fallbackBudget, fallbackChecklist, fallbackMastermind, fallbackSchedule } from "../fallback";
import {
  mastermindSchema,
  reviewSchema,
  workhorseSchema,
  type Area,
  type BudgetDraft,
  type Checklist,
  type EventContext,
  type FinalPlan,
  type Issue,
  type MastermindPlan,
  type Schedule,
  type TraceEvent,
  type WorkhorseOutput,
} from "../schema";
import type { LlmClient } from "./llm";
import {
  DEVILS_ADVOCATE_SYSTEM,
  MASTERMIND_SYSTEM,
  WORKHORSE_SYSTEM,
  devilsAdvocateUser,
  mastermindUser,
  workhorseUser,
} from "./prompts";

/** How many times Devil's Advocate may send work back before we stop. */
export const MAX_REVISIONS = 2;

interface Drafts {
  schedule: Schedule;
  budget: BudgetDraft;
  checklist: Checklist;
}

type Emit = (event: TraceEvent) => void;

/** A whole plan gets this long for AI work; after that the rule-based planner finishes instantly. */
export const AI_TIME_BUDGET_MS = 45_000;

/** Deterministic rule checks for every area. */
export function ruleCheck(drafts: Drafts, context: EventContext): Issue[] {
  return [
    ...checkSchedule(drafts.schedule),
    ...checkBudget(drafts.budget, context),
    ...checkChecklist(drafts.checklist, context),
  ];
}

/** The reviewer's last word, worded to match exactly what the user will see. */
export function finalMessage(rounds: number, approved: boolean, remaining: Issue[]): string {
  if (approved) return `Approved after ${rounds} revision round(s). Budget adds up exactly and every date is valid.`;
  if (remaining.length === 0) {
    return `Stopped after ${MAX_REVISIONS} revision rounds. The rule-based planner repaired the last problems, so every hard rule passes.`;
  }
  return `Stopped after ${MAX_REVISIONS} revision rounds. Hard rules are enforced; ${remaining.length} minor note(s) are shown to you.`;
}

export class Orchestrator {
  /** Parts of the final plan written by the rule-based planner instead of the AI. */
  private readonly fallbackParts = new Set<"plan" | Area>();
  /** Set after an AI failure so the rest of this request does not wait on a struggling model. */
  private aiDown = false;
  private warned = false;

  private readonly deadline: number;

  constructor(
    private readonly llm: LlmClient | null,
    private readonly emit: Emit = () => {},
    budgetMs: number = AI_TIME_BUDGET_MS,
    private readonly signal?: AbortSignal,
  ) {
    this.deadline = Date.now() + budgetMs;
  }

  /** Shows one System note per plan, so the user is not told the same thing twice. */
  private warnOnce(message: string): void {
    if (this.warned) return;
    this.warned = true;
    this.emit({ agent: "System", status: "warning", message });
  }

  private timeLeft(): number {
    return this.deadline - Date.now();
  }

  async run(context: EventContext): Promise<FinalPlan> {
    const plan = await this.mastermind(context);
    let drafts = await this.workAll(context, plan, ["schedule", "budget", "checklist"], []);
    let rounds = 0;
    let issues = await this.review(context, drafts);
    const caught: FinalPlan["caught"] = [];

    while (issues.length > 0 && rounds < MAX_REVISIONS) {
      rounds += 1;
      caught.push(...issues.map((issue) => ({ ...issue, round: rounds })));
      const areas = [...new Set(issues.map((issue) => issue.area))];
      this.emit({
        agent: "Devil's Advocate",
        status: "sent-back",
        issues: issues.length,
        message: `Sent back ${areas.join(", ")} with ${issues.length} problem(s): ${issues.map((i) => i.problem).join(" ")}`,
      });
      drafts = await this.workAll(context, plan, areas, issues, drafts);
      issues = await this.review(context, drafts);
    }

    // Hard rules must hold even if the model never fixed them: repair with the rule-based planner.
    const repaired = new Set<Area>();
    drafts = this.enforceRules(context, drafts, repaired);
    const approved = issues.length === 0;
    const remaining = approved ? [] : issues.filter((issue) => !repaired.has(issue.area)).slice(0, 5);
    this.emit({ agent: "Devil's Advocate", status: approved ? "approved" : "warning", message: finalMessage(rounds, approved, remaining) });

    return this.finalise(context, plan, drafts, {
      rounds,
      approved,
      remaining,
      caught: caught.slice(0, 12),
    });
  }

  private async mastermind(context: EventContext): Promise<MastermindPlan> {
    this.emit({ agent: "Mastermind", status: "working", message: "Breaking the event into tasks…" });
    const plan = await this.ask(
      "planning",
      (llm) =>
        llm.generateJson({
          system: MASTERMIND_SYSTEM,
          user: mastermindUser(context),
          schema: mastermindSchema,
          timeoutMs: this.timeLeft(),
        }),
      () => {
        this.fallbackParts.add("plan");
        return fallbackMastermind(context);
      },
    );
    const areasCovered = new Set(plan.tasks.map((task) => task.area));
    const safePlan = areasCovered.size === 3 ? plan : fallbackMastermind(context);
    if (safePlan !== plan) this.fallbackParts.add("plan");
    this.emit({
      agent: "Mastermind",
      status: "done",
      message: `Planned a ${safePlan.eventProfile.scale} ${safePlan.eventProfile.style}. Assigned 3 tasks to Workhorse: schedule, budget, checklist.`,
    });
    return safePlan;
  }

  private async workAll(
    context: EventContext,
    plan: MastermindPlan,
    areas: Area[],
    feedback: Issue[],
    current?: Drafts,
  ): Promise<Drafts> {
    const verb = feedback.length ? "Fixing" : "Working on";
    this.emit({ agent: "Workhorse", status: "working", message: `${verb} ${areas.join(", ")}…` });
    const output = await this.ask(
      "work",
      (llm) =>
        llm.generateJson({
          system: WORKHORSE_SYSTEM,
          user: workhorseUser(context, areas, plan.tasks, feedback),
          schema: workhorseSchema,
          timeoutMs: this.timeLeft(),
        }),
      (): WorkhorseOutput => ({}),
    );
    // Requested areas take the new answer; any the model skipped are filled by the rule-based planner.
    const pick = <T,>(area: Area, fresh: T | undefined, previous: T | undefined, make: () => T): T =>
      (areas.includes(area) ? fresh : previous) ?? make();
    const drafts: Drafts = {
      schedule: pick("schedule", output.schedule, current?.schedule, () => fallbackSchedule(context)),
      budget: pick("budget", output.budget, current?.budget, () => fallbackBudget(context)),
      checklist: pick("checklist", output.checklist, current?.checklist, () => fallbackChecklist(context)),
    };
    for (const area of areas) {
      if (output[area]) this.fallbackParts.delete(area);
      else this.fallbackParts.add(area);
    }
    this.emit({ agent: "Workhorse", status: "done", message: `Finished ${areas.join(", ")}.` });
    return drafts;
  }

  private async review(context: EventContext, drafts: Drafts): Promise<Issue[]> {
    this.emit({ agent: "Devil's Advocate", status: "working", message: "Checking maths, dates and common sense…" });
    const ruleIssues = ruleCheck(drafts, context);
    if (ruleIssues.length > 0) return ruleIssues; // Fix hard errors before spending a model call.
    const review = await this.ask(
      "review",
      (llm) =>
        llm.generateJson({
          system: DEVILS_ADVOCATE_SYSTEM,
          user: devilsAdvocateUser(context, drafts),
          schema: reviewSchema,
          temperature: 0.2,
          timeoutMs: this.timeLeft(),
        }),
      () => {
        // Never hide a skipped review: hard rules were still checked in code above.
        if (this.llm) this.warnOnce("The final AI review was skipped to save time. Every hard rule was still checked in code.");
        return { approved: true, issues: [] };
      },
    );
    return review.approved ? [] : review.issues;
  }

  private enforceRules(context: EventContext, drafts: Drafts, repaired: Set<Area>): Drafts {
    const fixed = { ...drafts };
    if (checkSchedule(fixed.schedule).length) {
      fixed.schedule = fallbackSchedule(context);
      this.fallbackParts.add("schedule");
      repaired.add("schedule");
    }
    if (checkBudget(fixed.budget, context).length) {
      fixed.budget = fallbackBudget(context);
      this.fallbackParts.add("budget");
      repaired.add("budget");
    }
    if (checkChecklist(fixed.checklist, context).length) {
      fixed.checklist = fallbackChecklist(context);
      this.fallbackParts.add("checklist");
      repaired.add("checklist");
    }
    return fixed;
  }

  private finalise(
    context: EventContext,
    plan: MastermindPlan,
    drafts: Drafts,
    outcome: { rounds: number; approved: boolean; remaining: Issue[]; caught: FinalPlan["caught"] },
  ): FinalPlan {
    const checklist = [...drafts.checklist.tasks]
      .sort((a, b) => b.daysBefore - a.daysBefore)
      .map((task) => ({ ...task, dueDate: subtractDays(context.date, task.daysBefore) }));
    return {
      context,
      profile: plan.eventProfile,
      assumptions: plan.assumptions,
      schedule: drafts.schedule.items,
      budget: allocateBudget(context.budget, drafts.budget),
      checklist,
      approved: outcome.approved,
      remainingIssues: outcome.remaining,
      rounds: outcome.rounds,
      caught: outcome.caught,
      source: !this.llm || this.fallbackParts.size > 0 ? "fallback" : "ai",
    };
  }

  /** Runs a model call, falling back to the rule-based planner on any failure. */
  private async ask<T>(step: string, call: (llm: LlmClient) => Promise<T>, fallback: () => T): Promise<T> {
    const llm = this.llm;
    // No model call if there is no key, the AI already failed, time is short, or the browser has left.
    if (!llm || this.aiDown || this.timeLeft() < 3_000 || this.signal?.aborted) {
      return fallback();
    }
    try {
      return await call(llm);
    } catch (error) {
      console.warn("Agent call failed, using rule-based fallback:", error instanceof Error ? error.message : error);
      this.aiDown = true;
      this.warnOnce(`The AI could not finish the ${step} step in time, so the rule-based planner covered it.`);
      return fallback();
    }
  }
}
