import type { FinalPlan } from "@/lib/schema";
import { buildIcs } from "@/lib/calendar";

/** Formats an ISO day such as 2027-01-20 as "Wed, 20 Jan 2027" without timezone shifts. */
export const prettyDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** Downloads every schedule slot and checklist deadline as one .ics calendar file. */
export function downloadIcs(plan: FinalPlan) {
  const ics = buildIcs({
    eventName: plan.context.eventName,
    date: plan.context.date,
    schedule: plan.schedule,
    checklist: plan.checklist,
  });
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "event-plan.ics";
  link.click();
  URL.revokeObjectURL(url);
}
