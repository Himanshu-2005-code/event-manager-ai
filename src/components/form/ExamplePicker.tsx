

/** One-click examples so a first-time user (or a judge) can try the app instantly. */
export const EXAMPLES = [
  { label: "Wedding · 250 guests", eventType: "wedding", budget: "1500000", guests: "250", daysAhead: 90 },
  { label: "College fest · 600", eventType: "college fest", budget: "300000", guests: "600", daysAhead: 30 },
  { label: "Birthday · 40", eventType: "birthday party", budget: "40000", guests: "40", daysAhead: 14 },
] as const;

/** One-click example events that fill the whole form. */
export function ExamplePicker({ disabled, onPick }: { disabled: boolean; onPick: (ex: (typeof EXAMPLES)[number]) => void }) {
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
