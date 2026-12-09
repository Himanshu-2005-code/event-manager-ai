import type { FinalPlan } from "@/lib/schema";
import { googleCalendarUrl } from "@/lib/calendar";
import { prettyDate } from "./format";

/** Event-day schedule with an "Add to Google Calendar" link for every slot. */
export function ScheduleTable({ plan }: { plan: FinalPlan }) {
  return (
    <section aria-labelledby="schedule-title">
      <h3 id="schedule-title">Event-day schedule</h3>
      <table>
        <caption className="visually-hidden">Schedule for {prettyDate(plan.context.date)}</caption>
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col">Activity</th>
            <th scope="col">Owner</th>
            <th scope="col">Calendar</th>
          </tr>
        </thead>
        <tbody>
          {plan.schedule.map((item) => (
            <tr key={`${item.start}-${item.activity}`}>
              <td>
                {item.start}–{item.end}
              </td>
              <td>{item.activity}</td>
              <td>{item.owner}</td>
              <td>
                <a
                  href={googleCalendarUrl({
                    title: `${plan.context.eventName}: ${item.activity}`,
                    date: plan.context.date,
                    start: item.start,
                    end: item.end,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Add<span className="visually-hidden"> {item.activity}</span> to Google Calendar
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
