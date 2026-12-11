import { useState } from 'react';
import { DEFAULT_CHOICE, OPTIONS, type Choice } from './choices';
import { SessionScreen } from './SessionScreen';

const STORAGE_KEY = 'prototype:choice';

function loadChoice(): Choice {
  try {
    return { ...DEFAULT_CHOICE, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
  } catch {
    return DEFAULT_CHOICE;
  }
}

export default function App() {
  const [choice, setChoice] = useState<Choice>(loadChoice);
  const [inSession, setInSession] = useState(false);

  const update = (key: keyof Choice, value: string) => {
    const next = { ...choice, [key]: value };
    setChoice(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  if (inSession) return <SessionScreen choice={choice} onEnd={() => setInSession(false)} />;

  return (
    <main className="setup">
      <h1>MyTeacher <small>prototype</small></h1>
      <p className="lead">Choisis la combinaison à tester, puis parle avec ton prof.</p>

      <label className="field">
        <span>Prénom du prof</span>
        <input value={choice.teacher_name} maxLength={30} onChange={(e) => update('teacher_name', e.target.value)} />
      </label>

      {(Object.keys(OPTIONS) as (keyof typeof OPTIONS)[]).map((key) => (
        <fieldset key={key} className="field">
          <legend>{OPTIONS[key].label}</legend>
          <div className="chips">
            {OPTIONS[key].options.map((o) => (
              <button
                key={o.value}
                type="button"
                className={choice[key] === o.value ? 'chip selected' : 'chip'}
                onClick={() => update(key, o.value)}
                aria-pressed={choice[key] === o.value}
              >
                {o.label}
                {o.hint && <small>{o.hint}</small>}
              </button>
            ))}
          </div>
        </fieldset>
      ))}

      <button className="start" onClick={() => setInSession(true)}>Commencer le cours</button>
    </main>
  );
}
