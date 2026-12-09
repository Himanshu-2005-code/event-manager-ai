import { DEFAULT_PREFERENCES, MAX_DAYS_AHEAD, type EventContext, type PlanRequest, type Preferences } from "./schema";

const MS_PER_DAY = 86_400_000;

/** Parses YYYY-MM-DD as a UTC calendar day, so time zones never shift the date. */
export function parseDay(isoDay: string): number {
  const [y, m, d] = isoDay.split("-").map(Number);
  if (!y || !m || !d) return Number.NaN;
  const time = Date.UTC(y, m - 1, d);
  const check = new Date(time);
  // Rejects impossible dates such as 2026-02-31.
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return Number.NaN;
  }
  return time;
}

export function formatDay(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/** Today's date in India (IST), as YYYY-MM-DD. */
export function todayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((parseDay(toDay) - parseDay(fromDay)) / MS_PER_DAY);
}

export function subtractDays(isoDay: string, days: number): string {
  return formatDay(parseDay(isoDay) - days * MS_PER_DAY);
}

export class InputError extends Error {}

/** Turns a validated request into the shared context. Throws InputError on impossible dates. */
export function buildContext(
  request: Omit<PlanRequest, "preferences"> & { preferences?: Preferences },
  today: string = todayIST()): EventContext {
  if (Number.isNaN(parseDay(request.date))) {
    throw new InputError("That date does not exist.");
  }
  const daysUntilEvent = daysBetween(today, request.date);
  if (daysUntilEvent < 0) {
    throw new InputError("The event date is in the past. Pick today or a future date.");
  }
  if (daysUntilEvent > MAX_DAYS_AHEAD) {
    throw new InputError("Pick a date within the next 2 years.");
  }
  const eventName =
    request.eventType === "other" && request.customEventType ? request.customEventType : request.eventType;
  return {
    eventName,
    date: request.date,
    budget: request.budget,
    guests: request.guests,
    daysUntilEvent,
    budgetPerGuest: Math.floor(request.budget / request.guests),
    preferences: request.preferences ?? DEFAULT_PREFERENCES,
  };
}

/** Stable key for caching identical requests. */
export function cacheKey(context: EventContext): string {
  const { priority, venue, food, timeOfDay } = context.preferences;
  return [context.eventName.toLowerCase(), context.date, context.budget, context.guests, priority, venue, food, timeOfDay].join(
    "|",
  );
}
