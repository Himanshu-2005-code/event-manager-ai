"use client";

import { useEffect, useRef, useState } from "react";
import { formatINR, sumAmounts } from "@/lib/budget";
import { buildIcs, googleCalendarUrl } from "@/lib/calendar";
import { qualityChecks } from "@/lib/quality";
import { suggestions } from "@/lib/suggestions";
import type { FinalPlan } from "@/lib/schema";

const prettyDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

function downloadIcs(plan: FinalPlan) {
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

function Summary({ plan, warnings, cached }: { plan: FinalPlan; warnings: string[]; cached: boolean }) {
  const { context } = plan;
  return (
    <>
      <p className="lead">
        A {plan.profile.scale} {context.eventName} for {context.guests.toLocaleString("en-IN")} guests on{" "}
        {prettyDate(context.date)} ({context.daysUntilEvent} days away), budget {formatINR(context.budget)} (about{" "}
        {formatINR(context.budgetPerGuest)} per guest).
      </p>
      <p className="prefs">
        Preferences: {context.preferences.priority} · venue {context.preferences.venue} · {context.preferences.food} food ·
        time {context.preferences.timeOfDay}
      </p>
      <p className={plan.approved ? "badge ok" : "badge warn"}>
        {plan.approved
          ? `Approved by Devil's Advocate after ${plan.rounds} revision round(s)`
          : "Hard rules enforced; see the reviewer's notes below"}
        {plan.source === "fallback" ? " · rule-based backup plan" : ""}
        {cached ? " · served from cache" : ""}
      </p>
      {warnings.length > 0 && (
        <ul className="notes" aria-label="Warnings about your inputs">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {plan.remainingIssues.length > 0 && (
        <ul className="notes" aria-label="Reviewer notes">
          {plan.remainingIssues.map((issue) => (
            <li key={issue.problem}>
              {issue.area}: {issue.problem} Suggested fix: {issue.fix}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ScheduleTable({ plan }: { plan: FinalPlan }) {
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

function BudgetTable({ plan }: { plan: FinalPlan }) {
  return (
    <section aria-labelledby="budget-title">
      <h3 id="budget-title">Budget split</h3>
      <table>
        <caption className="visually-hidden">Budget split, total {formatINR(plan.context.budget)}</caption>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">Amount</th>
            <th scope="col">Share</th>
            <th scope="col">Why</th>
          </tr>
        </thead>
        <tbody>
          {plan.budget.map((line) => (
            <tr key={line.category}>
              <td>{line.category}</td>
              <td className="num">{formatINR(line.amount)}</td>
              <td>
                <meter min={0} max={100} value={line.percent} aria-label={`${line.category} share`} />{" "}
                {line.percent}%
              </td>
              <td>{line.reason}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="num">{formatINR(sumAmounts(plan.budget))}</td>
            <td colSpan={2}>Adds up exactly to your budget.</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

function ChecklistView({ plan }: { plan: FinalPlan }) {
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

/** Instant, code-based next steps that save money or stress (no extra AI call). */
function Suggestions({ plan }: { plan: FinalPlan }) {
  const list = suggestions(plan);
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="tips-title" className="tips">
      <h3 id="tips-title">Smart suggestions</h3>
      <ul>
        {list.map((tip) => (
          <li key={tip.title}>
            <strong>{tip.title}</strong>
            {tip.saving ? <span className="saving"> Save about {formatINR(tip.saving)}</span> : null}
            <br />
            {tip.detail}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Proof that the plan is correct: rule checks plus what Devil's Advocate caught. */
function QualityReport({ plan }: { plan: FinalPlan }) {
  const checks = qualityChecks(plan);
  const passed = checks.filter((c) => c.passed).length;
  return (
    <section aria-labelledby="quality-title" className="quality">
      <h3 id="quality-title">
        Quality report{" "}
        <span className="score">
          {passed}/{checks.length} checks passed
        </span>
      </h3>
      <ul className="checks">
        {checks.map((check) => (
          <li key={check.label} className={check.passed ? "pass" : "fail"}>
            <span aria-hidden="true">{check.passed ? "✔" : "✖"}</span>
            <span className="visually-hidden">{check.passed ? "Passed:" : "Failed:"}</span>
            <strong>{check.label}</strong>
            <span className="detail">{check.detail}</span>
          </li>
        ))}
      </ul>
      {plan.caught.length > 0 && (
        <details>
          <summary>
            Devil&apos;s Advocate caught {plan.caught.length} mistake(s) before you saw them
          </summary>
          <ol className="caught">
            {plan.caught.map((issue, i) => (
              <li key={i}>
                <span className="tag">Round {issue.round}</span> <span className="tag">{issue.area}</span>{" "}
                {issue.problem} <em>Fix asked: {issue.fix}</em>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

const BAR_COLOURS = ["#1f3a5f", "#b36b00", "#1d6b3a", "#6b2fa3", "#0f7b8a", "#a3192b", "#5a6b2f", "#8a4b00"];

/** One stacked bar of the whole budget (decorative; the table below has the same data). */
function BudgetBar({ plan }: { plan: FinalPlan }) {
  return (
    <div className="budget-bar" aria-hidden="true">
      {plan.budget.map((line, i) => (
        <span
          key={line.category}
          style={{ flexGrow: line.percent, background: BAR_COLOURS[i % BAR_COLOURS.length] }}
          title={`${line.category}: ${line.percent}%`}
        >
          {line.percent >= 8 ? `${line.category} ${line.percent}%` : ""}
        </span>
      ))}
    </div>
  );
}

export function PlanResult({ plan, warnings, cached }: { plan: FinalPlan; warnings: string[]; cached: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [plan]);

  return (
    <section className="card result" aria-labelledby="result-title">
      <h2 id="result-title" ref={heading} tabIndex={-1}>
        Your event plan
      </h2>
      <Summary plan={plan} warnings={warnings} cached={cached} />
      <div className="actions">
        <button type="button" onClick={() => downloadIcs(plan)}>
          Download calendar (.ics)
        </button>
        <button type="button" onClick={() => window.print()}>
          Print plan
        </button>
      </div>
      <QualityReport plan={plan} />
      <Suggestions plan={plan} />
      <ScheduleTable plan={plan} />
      <BudgetBar plan={plan} />
      <BudgetTable plan={plan} />
      <ChecklistView plan={plan} />
      {plan.assumptions.length > 0 && (
        <details>
          <summary>Assumptions the agents made</summary>
          <ul>
            {plan.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
