"use client";

import { useState } from "react";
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

export function Planner() {
  const [busy, setBusy] = useState(false);
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function plan(values: FormValues) {
    setBusy(true);
    setEvents([]);
    setResult(null);
    setError(null);
    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: values.eventType,
          customEventType: values.eventType === "other" ? values.customEventType : "",
          date: values.date,
          budget: values.budget,
          guests: values.guests,
          preferences: {
            priority: values.priority,
            venue: values.venue,
            food: values.food,
            timeOfDay: values.timeOfDay,
          },
        }),
      });
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "The planner is not available right now.");
      }
      await readNdjson(response.body, (raw) => {
        const message = raw as StreamMessage;
        if (message.type === "trace") setEvents((list) => [...list, message.event]);
        else if (message.type === "result") setResult(message);
        else if (message.type === "error") setError(message.message);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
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
