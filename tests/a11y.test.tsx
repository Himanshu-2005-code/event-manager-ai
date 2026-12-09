// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentBoard, runStats } from "@/components/AgentBoard";
import ErrorPage from "@/app/error";
import { EventForm } from "@/components/EventForm";
import { PlanResult } from "@/components/PlanResult";
import { Orchestrator } from "@/lib/agents/orchestrator";
import type { TraceEvent } from "@/lib/schema";
import { context } from "./helpers";

afterEach(cleanup);

/** Runs axe-core (WCAG 2.1 A/AA rules) on what was rendered and returns the rule ids that failed. */
async function violations(container: HTMLElement): Promise<string[]> {
  const result = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } }, // jsdom cannot compute colours.
  });
  return result.violations.map((v) => v.id);
}

const events: TraceEvent[] = [
  { agent: "Mastermind", status: "done", message: "Assigned 3 tasks." },
  { agent: "Devil's Advocate", status: "sent-back", issues: 2, message: "Sent back budget with 2 problem(s): Too high." },
  { agent: "Workhorse", status: "working", message: "Fixing budget…" },
];

describe("accessibility (axe-core)", () => {
  it("event form has no WCAG violations and every input has a label", async () => {
    const { container } = render(<EventForm disabled={false} minDate="2027-01-01" onSubmit={() => {}} />);
    expect(await violations(container)).toEqual([]);
    expect(screen.getByLabelText(/date/i)).toBeTruthy();
  });

  it("an example button fills the whole form", () => {
    render(<EventForm disabled={false} minDate="2027-01-01" onSubmit={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /wedding/i }));
    expect((screen.getByLabelText(/date/i) as HTMLInputElement).value).toBe("2027-04-01");
  });

  it("agent board has no WCAG violations and announces progress politely", async () => {
    const { container } = render(<AgentBoard events={events} busy />);
    expect(await violations(container)).toEqual([]);
    expect(container.querySelector('[aria-live="polite"]')).not.toBeNull();
    expect(runStats(events)).toEqual({ rounds: 1, issues: 2, steps: 1 });
  });

  it("finished plan has no WCAG violations and shows the quality report", async () => {
    const plan = await new Orchestrator(null).run(context());
    const { container } = render(<PlanResult plan={plan} warnings={[]} cached={false} />);
    expect(await violations(container)).toEqual([]);
    expect(screen.getByText(/4\/4 checks passed/)).toBeTruthy();
  });

  it("error page is accessible and lets the user try again", async () => {
    const reset = vi.fn();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<ErrorPage error={new Error("boom")} reset={reset} />);
    expect(await violations(container)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(reset).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
