import type { TraceEvent } from "@/lib/schema";

const ICON: Record<TraceEvent["status"], string> = {
  working: "⏳",
  done: "✓",
  "sent-back": "↩",
  approved: "✅",
  warning: "⚠",
};

const STATUS_TEXT: Record<TraceEvent["status"], string> = {
  working: "working",
  done: "done",
  "sent-back": "sent work back",
  approved: "approved",
  warning: "note",
};

/** Live log of what each agent is doing. Announced politely to screen readers. */
export function AgentTimeline({ events, busy }: { events: TraceEvent[]; busy: boolean }) {
  if (events.length === 0) return null;
  return (
    <section className="card" aria-labelledby="timeline-title">
      <h2 id="timeline-title">Agent timeline</h2>
      <ol className="timeline" aria-live="polite" aria-busy={busy}>
        {events.map((event, i) => (
          <li key={i} className={`step step-${event.status}`}>
            <span className="step-icon" aria-hidden="true">
              {ICON[event.status]}
            </span>
            <span>
              <strong>{event.agent}</strong> <span className="visually-hidden">({STATUS_TEXT[event.status]})</span>:{" "}
              {event.message}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
