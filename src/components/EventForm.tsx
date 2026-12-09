"use client";

import { useState } from "react";
import { subtractDays } from "@/lib/context";
import { EVENT_TYPES, MAX_GUESTS, MIN_BUDGET } from "@/lib/schema";

export interface FormValues {
  eventType: string;
  customEventType: string;
  date: string;
  budget: string;
  guests: string;
}

interface Props {
  disabled: boolean;
  minDate: string;
  onSubmit: (values: FormValues) => void;
}

interface NumberFieldProps {
  id: string;
  label: string;
  min: number;
  max?: number;
  value: string;
  placeholder: string;
  hint?: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

function NumberField({ id, label, min, max, value, placeholder, hint, onChange }: NumberFieldProps) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={onChange}
        required
        placeholder={placeholder}
        aria-describedby={hint ? `${id}-hint` : undefined}
      />
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
    </div>
  );
}

const label = (type: string) => type.charAt(0).toUpperCase() + type.slice(1);

/** One-click examples so a first-time user (or a judge) can try the app instantly. */
const EXAMPLES = [
  { label: "Wedding · 250 guests", eventType: "wedding", budget: "1500000", guests: "250", daysAhead: 90 },
  { label: "College fest · 600", eventType: "college fest", budget: "300000", guests: "600", daysAhead: 30 },
  { label: "Birthday · 40", eventType: "birthday party", budget: "40000", guests: "40", daysAhead: 14 },
] as const;

function ExamplePicker({ disabled, onPick }: { disabled: boolean; onPick: (ex: (typeof EXAMPLES)[number]) => void }) {
  return (
    <div className="examples" role="group" aria-label="Try an example">
      <span>Try an example:</span>
      {EXAMPLES.map((ex) => (
        <button key={ex.label} type="button" className="chip" disabled={disabled} onClick={() => onPick(ex)}>
          {ex.label}
        </button>
      ))}
    </div>
  );
}

export function EventForm({ disabled, minDate, onSubmit }: Props) {
  const [values, setValues] = useState<FormValues>({
    eventType: "birthday party",
    customEventType: "",
    date: "",
    budget: "",
    guests: "",
  });
  const update = (field: keyof FormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setValues((current) => ({ ...current, [field]: e.target.value }));
  const pick = ({ eventType, budget, guests, daysAhead }: (typeof EXAMPLES)[number]) =>
    setValues({ eventType, budget, guests, customEventType: "", date: subtractDays(minDate, -daysAhead) });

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
        <input id="date" type="date" min={minDate} value={values.date} onChange={update("date")} required />
      </div>

      <NumberField
        id="budget"
        label="Total budget (₹)"
        min={MIN_BUDGET}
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

      <button type="submit" className="primary" disabled={disabled} aria-disabled={disabled}>
        {disabled ? "Agents are planning…" : "Plan my event"}
      </button>
    </form>
  );
}
