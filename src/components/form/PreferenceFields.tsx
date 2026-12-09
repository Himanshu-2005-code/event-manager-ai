import type { ChangeHandler, FormValues } from "./types";
import { PREFERENCE_OPTIONS } from "@/lib/schema";
import { label } from "./NumberField";

export const PREFERENCE_LABELS: Record<keyof typeof PREFERENCE_OPTIONS, string> = {
  priority: "What matters most",
  venue: "Venue",
  food: "Food",
  timeOfDay: "Time of day",
};

/** Optional choices, folded away so the four required inputs stay simple. */
export function PreferenceFields({ values, update }: { values: FormValues; update: ChangeHandler }) {
  const keys = Object.keys(PREFERENCE_LABELS) as (keyof typeof PREFERENCE_OPTIONS)[];
  return (
    <details className="more">
      <summary>More options (optional)</summary>
      <div className="pref-grid">
        {keys.map((key) => (
          <div className="field" key={key}>
            <label htmlFor={key}>{PREFERENCE_LABELS[key]}</label>
            <select id={key} value={values[key]} onChange={update(key)}>
              {PREFERENCE_OPTIONS[key].map((option) => (
                <option key={option} value={option}>
                  {option === "any" ? "No preference" : label(option)}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </details>
  );
}
