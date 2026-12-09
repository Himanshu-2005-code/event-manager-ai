

export interface NumberFieldProps {
  id: string;
  label: string;
  min: number;
  max?: number;
  value: string;
  placeholder: string;
  hint?: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

/** Labelled number input with a linked hint for screen readers. */
export function NumberField({ id, label, min, max, value, placeholder, hint, onChange }: NumberFieldProps) {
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

/** Capitalises the first letter, e.g. "wedding" -> "Wedding". */
export const label = (type: string) => type.charAt(0).toUpperCase() + type.slice(1);
