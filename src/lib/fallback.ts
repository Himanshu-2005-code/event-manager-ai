import { toMinutes } from "./checks";
import type { BudgetDraft, Checklist, EventContext, MastermindPlan, Preferences, Schedule } from "./schema";

/**
 * Rule-based planner used when the AI is unavailable (no API key, timeout or
 * bad output). It follows the same rules as the agents, so the Devil's
 * Advocate checks pass and the user always gets a usable plan.
 */

type Kind = "celebration" | "professional" | "campus";

export function eventKind(eventName: string): Kind {
  if (/(conference|launch|workshop|corporate|seminar|meeting|summit)/i.test(eventName)) return "professional";
  if (/(college|fest|hackathon|campus)/i.test(eventName)) return "campus";
  return "celebration";
}

export function scaleFor(guests: number): MastermindPlan["eventProfile"]["scale"] {
  if (guests <= 15) return "intimate";
  if (guests <= 50) return "small";
  if (guests <= 200) return "medium";
  if (guests <= 1000) return "large";
  return "massive";
}

const BUDGETS: Record<Kind, BudgetDraft["lines"]> = {
  celebration: [
    { category: "Venue", percent: 25, reason: "Space and seating for all guests." },
    { category: "Food & beverages", percent: 38, reason: "Largest cost; scales with guest count." },
    { category: "Decor & lighting", percent: 14, reason: "Sets the mood for a celebration." },
    { category: "Entertainment", percent: 8, reason: "Music or DJ to keep guests engaged." },
    { category: "Photography", percent: 7, reason: "Memories of the day." },
    { category: "Contingency", percent: 8, reason: "Buffer for last-minute surprises." },
  ],
  professional: [
    { category: "Venue & AV", percent: 35, reason: "Hall, projector, sound and stage." },
    { category: "Food & beverages", percent: 30, reason: "Meals and tea breaks for attendees." },
    { category: "Speakers & content", percent: 12, reason: "Honorariums and printed material." },
    { category: "Marketing & registration", percent: 8, reason: "Invites, badges and sign-up." },
    { category: "Staff & logistics", percent: 7, reason: "Volunteers, transport and help desk." },
    { category: "Contingency", percent: 8, reason: "Buffer for last-minute surprises." },
  ],
  campus: [
    { category: "Venue & stage", percent: 22, reason: "Stage, sound and seating." },
    { category: "Food & beverages", percent: 28, reason: "Food stalls and refreshments for participants." },
    { category: "Prizes & certificates", percent: 18, reason: "Rewards that drive participation." },
    { category: "Marketing", percent: 10, reason: "Posters and social media." },
    { category: "Logistics & security", percent: 14, reason: "Volunteers, security and cleaning." },
    { category: "Contingency", percent: 8, reason: "Buffer for last-minute surprises." },
  ],
};

const SCHEDULES: Record<Kind, Schedule["items"]> = {
  celebration: [
    { start: "15:00", end: "17:00", activity: "Venue setup and decor", owner: "Decorator" },
    { start: "17:00", end: "17:30", activity: "Final walkthrough", owner: "Event coordinator" },
    { start: "17:30", end: "18:30", activity: "Guest arrival and welcome drinks", owner: "Host" },
    { start: "18:30", end: "19:30", activity: "Main ceremony and speeches", owner: "Host" },
    { start: "19:30", end: "21:00", activity: "Dinner", owner: "Caterer" },
    { start: "21:00", end: "22:00", activity: "Music and dance", owner: "DJ" },
    { start: "22:00", end: "22:30", activity: "Thank-you and send-off", owner: "Host" },
  ],
  professional: [
    { start: "08:00", end: "09:00", activity: "Setup, AV and registration desk", owner: "Event coordinator" },
    { start: "09:00", end: "09:30", activity: "Registration and breakfast", owner: "Help desk" },
    { start: "09:30", end: "10:00", activity: "Opening address", owner: "Host" },
    { start: "10:00", end: "12:30", activity: "Keynote and sessions", owner: "Speakers" },
    { start: "12:30", end: "13:30", activity: "Lunch and networking", owner: "Caterer" },
    { start: "13:30", end: "16:30", activity: "Workshops and panel", owner: "Speakers" },
    { start: "16:30", end: "17:00", activity: "Closing and feedback", owner: "Host" },
  ],
  campus: [
    { start: "08:00", end: "09:30", activity: "Stage and stall setup", owner: "Volunteers" },
    { start: "09:30", end: "10:00", activity: "Participant check-in", owner: "Help desk" },
    { start: "10:00", end: "10:30", activity: "Inauguration", owner: "Organising committee" },
    { start: "10:30", end: "13:00", activity: "Competitions round 1", owner: "Event leads" },
    { start: "13:00", end: "14:00", activity: "Lunch", owner: "Caterer" },
    { start: "14:00", end: "17:00", activity: "Finals and cultural events", owner: "Event leads" },
    { start: "17:00", end: "18:00", activity: "Prize distribution and closing", owner: "Organising committee" },
  ],
};

const TASKS: Checklist["tasks"] = [
  { task: "Fix the guest list and send invitations", daysBefore: 30, owner: "Host", priority: "high" },
  { task: "Book the venue and pay the advance", daysBefore: 28, owner: "Host", priority: "high" },
  { task: "Book the caterer and finalise the menu", daysBefore: 21, owner: "Event coordinator", priority: "high" },
  { task: "Book decor, sound and photography", daysBefore: 18, owner: "Event coordinator", priority: "medium" },
  { task: "Collect RSVPs and confirm the headcount", daysBefore: 10, owner: "Host", priority: "medium" },
  { task: "Share the final headcount with the caterer", daysBefore: 5, owner: "Event coordinator", priority: "high" },
  { task: "Confirm every vendor's arrival time", daysBefore: 2, owner: "Event coordinator", priority: "medium" },
  { task: "Pack the event-day kit (cash, extension cords, first aid)", daysBefore: 1, owner: "Host", priority: "low" },
  { task: "Setup check and final walkthrough", daysBefore: 0, owner: "Event coordinator", priority: "high" },
];

export function fallbackMastermind(context: EventContext): MastermindPlan {
  return {
    eventProfile: {
      scale: scaleFor(context.guests),
      style: `${eventKind(context.eventName)} event`,
      keyPriorities: ["guest experience", "staying within budget"],
    },
    tasks: [
      { area: "schedule", instruction: "Plan the event-day schedule from setup to wrap-up.", constraints: [] },
      { area: "budget", instruction: "Split the budget across the main categories.", constraints: [] },
      { area: "checklist", instruction: "List preparation tasks from today to the event day.", constraints: [] },
    ],
    assumptions: ["All amounts are in INR.", "Single-day event at one venue.", "Rule-based plan (AI unavailable)."],
  };
}

const START_MINUTES: Record<Preferences["timeOfDay"], number | null> = {
  any: null,
  morning: 8 * 60,
  afternoon: 12 * 60,
  evening: 16 * 60,
};

const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Moves a whole schedule to the chosen time of day, if it still ends before midnight. */
export function shiftSchedule(items: Schedule["items"], timeOfDay: Preferences["timeOfDay"]): Schedule["items"] {
  const target = START_MINUTES[timeOfDay];
  const first = items[0];
  const last = items.at(-1);
  if (target === null || !first || !last) return items;
  const offset = target - toMinutes(first.start);
  if (toMinutes(last.end) + offset > 23 * 60 + 59) return items;
  return items.map((item) => ({
    ...item,
    start: hhmm(toMinutes(item.start) + offset),
    end: hhmm(toMinutes(item.end) + offset),
  }));
}

export const fallbackSchedule = (context: EventContext): Schedule => ({
  items: shiftSchedule(SCHEDULES[eventKind(context.eventName)], context.preferences.timeOfDay),
});

export const fallbackBudget = (context: EventContext): BudgetDraft => ({ lines: BUDGETS[eventKind(context.eventName)] });

/** Squeezes task deadlines into the days actually left before the event. */
export function fallbackChecklist(context: EventContext): Checklist {
  const longest = Math.max(...TASKS.map((task) => task.daysBefore));
  const ratio = Math.min(1, context.daysUntilEvent / longest);
  return {
    tasks: TASKS.map((task) => ({ ...task, daysBefore: Math.floor(task.daysBefore * ratio) })),
  };
}
