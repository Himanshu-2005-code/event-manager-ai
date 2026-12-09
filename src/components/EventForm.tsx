"use client";

import { useState } from "react";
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
