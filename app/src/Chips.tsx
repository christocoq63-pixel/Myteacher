import type { Option } from './choices';

/** Choix unique présenté en boutons. */
export function Chips({ label, options, value, onChange }: { label: string; options: Option[]; value: string; onChange: (value: string) => void }) {
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="chips">
        {options.map((o) => (
          <button key={o.value} type="button" className={value === o.value ? 'chip selected' : 'chip'} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
            {o.label}
            {o.hint && <small>{o.hint}</small>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
