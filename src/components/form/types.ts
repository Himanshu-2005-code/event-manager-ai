import type React from "react";

export interface FormValues {
  eventType: string;
  customEventType: string;
  date: string;
  budget: string;
  guests: string;
  priority: string;
  venue: string;
  food: string;
  timeOfDay: string;
}

export type ChangeHandler = (
  field: keyof FormValues,
) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
