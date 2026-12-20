import { useState } from 'react';
import { MIN_PASSWORD } from './auth';
import { t } from './i18n';

/** Champ mot de passe avec bouton « Afficher » (utile sur téléphone). */
export function PasswordField({ label, value, onChange, isNew = false }: { label: string; value: string; onChange: (v: string) => void; isNew?: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field password-field">
      <label>
        <span>{label}</span>
        <input type={visible ? 'text' : 'password'} name={isNew ? 'new-password' : 'password'} required minLength={isNew ? MIN_PASSWORD : undefined} maxLength={72}
          autoComplete={isNew ? 'new-password' : 'current-password'} autoCapitalize="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      <button type="button" className="ghost" aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? t('Masquer') : t('Afficher')}</button>
    </div>
  );
}
