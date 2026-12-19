// Mises en situation (reprises de MonProf) : le prof joue un rôle
// — serveur, médecin, recruteur… — et l'élève s'entraîne en conditions réelles.
import { useState } from 'react';
import { LEVEL_LABELS, SCENARIOS, type Scenario } from './scenarios';
import { t } from './i18n';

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
        <button className="ghost" onClick={onBack}>{t('← Retour')}</button>
      </header>
      <h1>{t('Mises en situation')} <small>{langLabel}</small></h1>
      <p className="lead">{t('Ton prof joue un rôle, tu joues le tien. Dis « stop » à tout moment pour avoir son retour.')}</p>

      <div className="topics" role="tablist">
        {[...Object.entries(LEVEL_LABELS), ['all', t('Toutes')]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={shown === id} className={shown === id ? 'chip on' : 'chip'} onClick={() => setShown(id)}>
            {t(label)}
          </button>
        ))}
      </div>

      <ul className="scenario-list">
        {list.map((s) => (
          <li key={s.id}>
            <button className="scenario-card" disabled={disabled} onClick={() => onStart(s)}>
              <span className="scenario-emoji" aria-hidden>{s.emoji}</span>
              <span>
                <b>{t(s.title)}</b>
                <small>{t(s.description)}</small>
                <small className="scenario-role">{t('Tu es {role}', { role: t(s.user_role_fr) })}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
