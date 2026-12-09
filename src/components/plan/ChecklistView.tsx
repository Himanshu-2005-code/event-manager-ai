import type { FinalPlan } from "@/lib/schema";
import { prettyDate } from "./format";
import { useState } from "react";

/** Tickable to-do list, sorted by deadline, with a live done counter. */
export function ChecklistView({ plan }: { plan: FinalPlan }) {
  const [done, setDone] = useState<Set<number>>(new Set());
  const toggle = (i: number) =>
    setDone((current) => {
      const next = new Set(current);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <section aria-labelledby="checklist-title">
      <h3 id="checklist-title">
        Checklist <span className="count">({done.size} of {plan.checklist.length} done)</span>
      </h3>
      <ul className="checklist">
        {plan.checklist.map((task, i) => (
          <li key={`${task.task}-${i}`} className={`priority-${task.priority}`}>
            <input id={`task-${i}`} type="checkbox" checked={done.has(i)} onChange={() => toggle(i)} />
            <label htmlFor={`task-${i}`}>
              <span className="task">{task.task}</span>
              <span className="meta">
                Due {prettyDate(task.dueDate)} · {task.owner} · {task.priority} priority
              </span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
