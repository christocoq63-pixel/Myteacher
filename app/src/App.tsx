import { Fragment, useState } from 'react';
import { TEACHERS, accentsFor, validAccent } from './catalog';
import { DEFAULT_CHOICE, OPTIONS, type Choice } from './choices';
import { SessionScreen } from './SessionScreen';

const STORAGE_KEY = 'prototype:choice';

function loadChoice(): Choice {
  try {
    const c: Choice = { ...DEFAULT_CHOICE, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
    if (!TEACHERS.some((t) => t.id === c.teacher)) c.teacher = DEFAULT_CHOICE.teacher;
    return { ...c, accent: validAccent(c.lang, c.accent) };
  } catch {
    return DEFAULT_CHOICE;
  }
}

export default function App() {
  const [choice, setChoice] = useState<Choice>(loadChoice);
  const [inSession, setInSession] = useState(false);

  const update = (key: keyof Choice, value: string) => {
    const next = { ...choice, [key]: value };
    next.accent = validAccent(next.lang, next.accent); // nouvelle langue → accent valide
    setChoice(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  if (inSession) return <SessionScreen choice={choice} onEnd={() => setInSession(false)} />;

  return (
    <main className="setup">
      <h1>MyTeacher <small>prototype</small></h1>
      <p className="lead">Choisis la combinaison à tester, puis parle avec ton prof.</p>

      <fieldset className="field">
        <legend>Ton prof</legend>
        <div className="teachers">
          {TEACHERS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={choice.teacher === t.id ? `teacher-card ${t.gender} selected` : `teacher-card ${t.gender}`}
              onClick={() => update('teacher', t.id)}
              aria-pressed={choice.teacher === t.id}
            >
              <span className="teacher-initial" aria-hidden="true">{t.name[0]}</span>
              <span className="teacher-name">{t.name}</span>
              <small>{t.gender === 'female' ? 'voix féminine' : 'voix masculine'}</small>
            </button>
          ))}
        </div>
      </fieldset>

      {(Object.keys(OPTIONS) as (keyof typeof OPTIONS)[]).map((key) => (
        <Fragment key={key}>
        <fieldset className="field">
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
        {key === 'lang' && accentsFor(choice.lang).length > 1 && (
          <fieldset className="field">
            <legend>Accent</legend>
            <div className="chips">
              {accentsFor(choice.lang).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={choice.accent === a.id ? 'chip selected' : 'chip'}
                  onClick={() => update('accent', a.id)}
                  aria-pressed={choice.accent === a.id}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        </Fragment>
      ))}

      <button className="start" onClick={() => setInSession(true)}>Commencer le cours</button>
    </main>
  );
}
