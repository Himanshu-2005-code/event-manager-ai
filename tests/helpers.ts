import { DEFAULT_PREFERENCES, type EventContext } from "@/lib/schema";

export const context = (overrides: Partial<EventContext> = {}): EventContext => ({
  eventName: "birthday party",
  date: "2027-01-20",
  budget: 100_000,
  guests: 50,
  daysUntilEvent: 40,
  budgetPerGuest: 2_000,
  preferences: DEFAULT_PREFERENCES,
  ...overrides,
});
