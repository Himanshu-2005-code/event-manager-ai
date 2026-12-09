/** Google Calendar links and an .ics export, so the plan goes straight into the user's calendar. */

const compactDay = (isoDay: string) => isoDay.replaceAll("-", "");
const compactTime = (hhmm: string) => `${hhmm.replace(":", "")}00`;

/** "Add to Google Calendar" link for one schedule item (times are IST). */
export function googleCalendarUrl(params: {
  title: string;
  date: string;
  start: string;
  end: string;
  details?: string;
}): string {
  const day = compactDay(params.date);
  const query = new URLSearchParams({
    action: "TEMPLATE",
    text: params.title,
    dates: `${day}T${compactTime(params.start)}/${day}T${compactTime(params.end)}`,
    ctz: "Asia/Kolkata",
    details: params.details ?? "Planned with Event Manager AI",
  });
  return `https://calendar.google.com/calendar/render?${query.toString()}`;
}

/** Escapes text for the iCalendar format (RFC 5545). */
export function icsEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Builds an .ics file with every schedule item and every checklist deadline. */
export function buildIcs(params: {
  eventName: string;
  date: string;
  schedule: { start: string; end: string; activity: string }[];
  checklist: { task: string; dueDate: string }[];
  stamp?: string;
}): string {
  const stamp = params.stamp ?? `${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
  const day = compactDay(params.date);
  const events = [
    ...params.schedule.map((item, i) => [
      "BEGIN:VEVENT",
      `UID:schedule-${i}-${day}@event-manager-ai`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Asia/Kolkata:${day}T${compactTime(item.start)}`,
      `DTEND;TZID=Asia/Kolkata:${day}T${compactTime(item.end)}`,
      `SUMMARY:${icsEscape(`${params.eventName}: ${item.activity}`)}`,
      "END:VEVENT",
    ]),
    ...params.checklist.map((task, i) => [
      "BEGIN:VEVENT",
      `UID:task-${i}-${day}@event-manager-ai`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compactDay(task.dueDate)}`,
      `SUMMARY:${icsEscape(`To do: ${task.task}`)}`,
      "END:VEVENT",
    ]),
  ];
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Event Manager AI//EN", ...events.flat(), "END:VCALENDAR"].join(
    "\r\n",
  );
}
