// Langue de l'interface : première question posée, puis modifiable en haut de l'écran.
import { currentUi, t, type Ui, UI_LANGS } from './i18n';
import { Icon } from './Icon';

export function LanguageScreen({ onPick }: { onPick: (ui: Ui) => void }) {
  return (
    <main className="setup login">
      <h1>MyTeacher</h1>
      <p className="lead">{t('Choisis la langue de l’appli. C’est aussi celle des explications de ton prof.')}</p>
      <div className="lang-choice">
        {UI_LANGS.map((l) => (
          <button key={l.id} type="button" lang={l.id} onClick={() => onPick(l.id)}><span>{l.label}</span><Icon name="arrow" size={20} /></button>
        ))}
      </div>
    </main>
  );
}

export function UiSelect({ onPick }: { onPick: (ui: Ui) => void }) {
  return (
    <select className="ui-select" aria-label={t('Langue de l’appli')} value={currentUi()} onChange={(e) => onPick(e.target.value as Ui)}>
      {UI_LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
    </select>
  );
}
