"use client";

import { useEffect, useRef, useState } from "react";
import { todayIST } from "@/lib/context";
import { readNdjson } from "@/lib/ndjson";
import type { FinalPlan, TraceEvent } from "@/lib/schema";
import type { StreamMessage } from "@/lib/service";
import { AgentBoard } from "./AgentBoard";
import { EventForm, type FormValues } from "./EventForm";
import { PlanResult } from "./PlanResult";

interface Result {
  plan: FinalPlan;
  warnings: string[];
  cached: boolean;
}

const MAX_ATTEMPTS = 2;

const RECONNECTING: TraceEvent = {
  agent: "System",
  status: "warning",
  message: "The connection dropped, so the planner is reconnecting automatically…",
};

const requestBody = (values: FormValues) =>
  JSON.stringify({
    eventType: values.eventType,
    customEventType: values.eventType === "other" ? values.customEventType : "",
    date: values.date,
    budget: values.budget,
    guests: values.guests,
    preferences: { priority: values.priority, venue: values.venue, food: values.food, timeOfDay: values.timeOfDay },
  });

interface Handlers {
  onTrace: (event: TraceEvent) => void;
  onResult: (result: Result) => void;
  onError: (message: string) => void;
}

/**
 * Sends one planning request and reads the stream. Returns "dropped" when the
 * network cut the stream before a final answer, so the caller can retry once.
 * Server errors (bad input, rate limit) are thrown and never retried.
 */
export async function streamPlan(
  values: FormValues,
  handlers: Handlers,
  signal?: AbortSignal,
): Promise<"finished" | "dropped"> {
  let finished = false;
  let response: Response;
  try {
    response = await fetch("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: requestBody(values),
      signal,
    });
  } catch {
    return "dropped";
  }
  if (!response.ok || !response.body) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? "The planner is not available right now.");
  }
  try {
    await readNdjson(response.body, (raw) => {
      const message = raw as StreamMessage;
      if (message.type === "trace") handlers.onTrace(message.event);
      else if (message.type === "result") {
        finished = true;
        handlers.onResult(message);
      } else if (message.type === "error") {
        finished = true;
        handlers.onError(message.message);
      }
    });
  } catch {
    // A network cut mid-stream; handled below.
  }
  return finished ? "finished" : "dropped";
}

export function Planner() {
  const [busy, setBusy] = useState(false);
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inFlight = useRef<AbortController | null>(null);
  // Cancel a running request if the page is closed, so no work continues for nobody.
  useEffect(() => () => inFlight.current?.abort(), []);

  async function plan(values: FormValues) {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true);
    setEvents([]);
    setResult(null);
    setError(null);
    try {
      for (let attempt = 1; ; attempt += 1) {
        const outcome = await streamPlan(
          values,
          { onTrace: (event) => setEvents((list) => [...list, event]), onResult: setResult, onError: setError },
          controller.signal,
        );
        if (outcome !== "dropped" || controller.signal.aborted) break;
        if (attempt >= MAX_ATTEMPTS) throw new Error("The connection dropped. Please check your internet and try again.");
        setEvents([RECONNECTING]); // Start the log fresh so the retry does not duplicate steps.
      }
    } catch (e) {
      if (inFlight.current === controller && !controller.signal.aborted) {
        setError(e instanceof Error ? e.message : "Something went wrong.");
      }
    } finally {
      if (inFlight.current === controller) setBusy(false);
    }
  }

  return (
    <div className="layout">
      <EventForm disabled={busy} minDate={todayIST()} onSubmit={plan} />
      <div className="output">
        {error && (
          <p className="card error" role="alert">
            {error}
          </p>
        )}
        <AgentBoard events={events} busy={busy} />
        {result && <PlanResult {...result} />}
      </div>
    </div>
  );
}
