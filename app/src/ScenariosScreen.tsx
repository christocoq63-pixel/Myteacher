// Mises en situation (reprises de MonProf) : le prof joue un rôle
// — serveur, médecin, recruteur… — et l'élève s'entraîne en conditions réelles.
import { useState } from 'react';
import { LEVEL_LABELS, SCENARIOS, type Scenario } from './scenarios';

type Props = {
  langLabel: string;
  level: string;
  disabled: boolean;
  onStart: (scenario: Scenario) => void;
  onBack: () => void;
};

export function ScenariosScreen({ langLabel, level, disabled, onStart, onBack }: Props) {
  // Par défaut, les situations du niveau de l'élève ; on peut voir les autres.
  const [shown, setShown] = useState<string>(level);
  const list = SCENARIOS.filter((s) => shown === 'all' || s.level === shown);

  return (
    <main className="setup scenarios">
      <header className="account">
        <button className="ghost" onClick={onBack}>← Retour</button>
      </header>
      <h1>Mises en situation <small>{langLabel}</small></h1>
      <p className="lead">Ton prof joue un rôle, tu joues le tien. Dis « stop » à tout moment pour avoir son retour.</p>

      <div className="topics" role="tablist">
        {[...Object.entries(LEVEL_LABELS), ['all', 'Toutes']].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={shown === id} className={shown === id ? 'chip on' : 'chip'} onClick={() => setShown(id)}>
            {label}
          </button>
        ))}
      </div>

      <ul className="scenario-list">
        {list.map((s) => (
          <li key={s.id}>
            <button className="scenario-card" disabled={disabled} onClick={() => onStart(s)}>
              <span className="scenario-emoji" aria-hidden>{s.emoji}</span>
              <span>
                <b>{s.title}</b>
                <small>{s.description}</small>
                <small className="scenario-role">Tu es {s.user_role_fr}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
