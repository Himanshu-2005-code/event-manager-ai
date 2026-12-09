"use client";

import { useState } from "react";
import { subtractDays } from "@/lib/context";
import { DEFAULT_PREFERENCES, EVENT_TYPES, MAX_BUDGET, MAX_DAYS_AHEAD, MAX_GUESTS, MIN_BUDGET } from "@/lib/schema";
import { EXAMPLES, ExamplePicker } from "./form/ExamplePicker";
import { label, NumberField } from "./form/NumberField";
import { PreferenceFields } from "./form/PreferenceFields";
import type { ChangeHandler, FormValues } from "./form/types";

export type { FormValues } from "./form/types";

interface Props {
  disabled: boolean;
  minDate: string;
  onSubmit: (values: FormValues) => void;
}

export function EventForm({ disabled, minDate, onSubmit }: Props) {
  const [values, setValues] = useState<FormValues>({
    eventType: "birthday party",
    customEventType: "",
    date: "",
    budget: "",
    guests: "",
    ...DEFAULT_PREFERENCES,
  });
  const maxDate = subtractDays(minDate, -MAX_DAYS_AHEAD);
  const update: ChangeHandler = (field) => (e) =>
    setValues((current) => ({ ...current, [field]: e.target.value }));
  const pick = ({ eventType, budget, guests, daysAhead }: (typeof EXAMPLES)[number]) =>
    setValues((v) => ({ ...v, eventType, budget, guests, customEventType: "", date: subtractDays(minDate, -daysAhead) }));

  return (
    <form
      className="card form"
      aria-labelledby="form-title"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(values);
      }}
    >
      <h2 id="form-title">Tell us about your event</h2>
      <ExamplePicker disabled={disabled} onPick={pick} />

      <div className="field">
        <label htmlFor="eventType">Event type</label>
        <select id="eventType" value={values.eventType} onChange={update("eventType")} required>
          {EVENT_TYPES.map((type) => (
            <option key={type} value={type}>
              {type === "other" ? "Other (type your own)" : label(type)}
            </option>
          ))}
        </select>
      </div>

      {values.eventType === "other" && (
        <div className="field">
          <label htmlFor="customEventType">Describe your event</label>
          <input
            id="customEventType"
            value={values.customEventType}
            onChange={update("customEventType")}
            maxLength={40}
            required
            placeholder="e.g. Housewarming"
          />
        </div>
      )}

      <div className="field">
        <label htmlFor="date">Event date</label>
        <input id="date" type="date" min={minDate} max={maxDate} value={values.date} onChange={update("date")} required />
      </div>

      <NumberField
        id="budget"
        label="Total budget (₹)"
        min={MIN_BUDGET}
        max={MAX_BUDGET}
        value={values.budget}
        onChange={update("budget")}
        placeholder="e.g. 150000"
        hint={`Whole rupees, at least ₹${MIN_BUDGET.toLocaleString("en-IN")}.`}
      />
      <NumberField
        id="guests"
        label="Number of guests"
        min={1}
        max={MAX_GUESTS}
        value={values.guests}
        onChange={update("guests")}
        placeholder="e.g. 80"
      />

      <PreferenceFields values={values} update={update} />

      <button type="submit" className="primary" disabled={disabled} aria-disabled={disabled}>
        {disabled ? "Agents are planning…" : "Plan my event"}
      </button>
    </form>
  );
}
