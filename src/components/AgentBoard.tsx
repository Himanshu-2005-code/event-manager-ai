import type { TraceEvent } from "@/lib/schema";

type Agent = Exclude<TraceEvent["agent"], "System">;

const AGENTS: { name: Agent; role: string; icon: string }[] = [
  { name: "Mastermind", role: "Breaks down and assigns the tasks", icon: "🧠" },
  { name: "Workhorse", role: "Builds the schedule, budget and checklist", icon: "🛠️" },
  { name: "Devil's Advocate", role: "Checks for mistakes and sends work back", icon: "😈" },
];

const STATUS_TEXT: Record<TraceEvent["status"], string> = {
  working: "Working",
  done: "Done",
  "sent-back": "Sent work back",
  approved: "Approved",
  warning: "Note",
};

/** Summary numbers for the run, read from the trace. */
export function runStats(events: TraceEvent[]) {
  const sentBack = events.filter((e) => e.status === "sent-back");
  const issues = sentBack.reduce((sum, e) => sum + Number(/with (\d+) problem/.exec(e.message)?.[1] ?? 0), 0);
  return { rounds: sentBack.length, issues, steps: events.filter((e) => e.status === "working").length };
}

/** Three live agent cards plus the full step-by-step log (announced to screen readers). */
export function AgentBoard({ events, busy }: { events: TraceEvent[]; busy: boolean }) {
  if (events.length === 0) return null;
  const stats = runStats(events);
  return (
    <section className="card" aria-labelledby="board-title">
      <h2 id="board-title">Agents at work</h2>
      <ul className="agents">
        {AGENTS.map((agent) => {
          const last = events.filter((e) => e.agent === agent.name).at(-1);
          const state = last ? last.status : "idle";
          return (
            <li key={agent.name} className={`agent agent-${state}${busy && state === "working" ? " pulse" : ""}`}>
              <span className="agent-icon" aria-hidden="true">
                {agent.icon}
              </span>
              <strong>{agent.name}</strong>
              <span className="agent-role">{agent.role}</span>
              <span className="agent-state">{last ? STATUS_TEXT[last.status] : "Waiting"}</span>
            </li>
          );
        })}
      </ul>
      <dl className="stats">
        <div>
          <dt>Agent steps</dt>
          <dd>{stats.steps}</dd>
        </div>
        <div>
          <dt>Mistakes caught</dt>
          <dd>{stats.issues}</dd>
        </div>
        <div>
          <dt>Send-backs</dt>
          <dd>{stats.rounds}</dd>
        </div>
      </dl>
      <details className="log" open={busy}>
        <summary>Step-by-step log</summary>
        <ol className="timeline" aria-live="polite" aria-busy={busy}>
          {events.map((event, i) => (
            <li key={i} className={`step step-${event.status}`}>
              <strong>{event.agent}</strong> <span className="visually-hidden">({STATUS_TEXT[event.status]})</span>:{" "}
              {event.message}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
