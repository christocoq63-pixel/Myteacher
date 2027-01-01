// « Mon compte » : adresse e-mail, mot de passe, déconnexion.
// Sert aussi à choisir un nouveau mot de passe après « Mot de passe oublié » (recovery).
import { useState, type FormEvent } from 'react';
import { authError, MIN_PASSWORD, setNewPassword, signOut } from './auth';
import { Chips } from './Chips';
import { Icon } from './Icon';
import { type Choice, langInText, optionsFor } from './choices';
import { type Assessment, canInterview, INTERVIEW_MINUTES } from './levels';
import { PasswordField } from './PasswordField';
import type { StudentDetails } from './studentDetails';
import { StudentDetailsForm } from './StudentDetailsForm';
import { LookPicker } from './LookPicker';
import { locale, rich, t } from './i18n';

type Props = {
  email: string;
  recovery?: boolean;
  /** Fiche de l'élève ; absente pendant « mot de passe oublié ». */
  profile?: { userId: string; details: StudentDetails | null; onSaved: (d: StudentDetails) => void };
  learning?: {
    choice: Choice;
    /** Langues que l'élève apprend : l'appli ne peut pas être dans l'une d'elles. */
    taken: string[];
    assessment: Assessment | undefined;
    canStart: boolean;
    onChange: (changes: Partial<Choice>) => void;
    onInterview: () => void;
  };
  /** Look et couleur de l'appli. */
  looks?: { extras: Record<string, string>; onChange: (changes: Record<string, string>) => void };
  /** Présent quand la vente est ouverte. */
  subscription?: { active: boolean; onOpen: () => void };
  saleClosed?: boolean; // pas de vente dans le pays de la fiche
  /** Présent pour les administrateurs seulement. */
  onAdmin?: () => void;
  onDone: () => void;
};

export function AccountScreen({ email, recovery = false, profile, learning, looks, subscription, saleClosed, onAdmin, onDone }: Props) {
  const [detailsSaved, setDetailsSaved] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await setNewPassword(password);
      setPassword('');
      if (recovery) onDone();
      else setSaved(true);
    } catch (err) {
      setError(authError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="setup login">
      {!recovery && (
        <header className="account">
          <button className="ghost" onClick={onDone}>{t('← Retour')}</button>
        </header>
      )}
      <h1>{recovery ? t('Nouveau mot de passe') : t('Mon compte')}</h1>
      <p className="lead">{email}{onAdmin && t(' · administrateur')}</p>
      {onAdmin && <button className="secondary" onClick={onAdmin}><Icon name="gear" />{t('Ouvrir l’administration')}</button>}
      {subscription && (
        <button className={subscription.active ? 'secondary' : 'start'} onClick={subscription.onOpen}>{subscription.active ? t('Mon abonnement') : t('Voir les abonnements')}</button>
      )}
      {saleClosed && <p className="muted">{t('Les abonnements ne sont pas encore ouverts dans ton pays.')}</p>}
      {learning && (
        <section className="my-learning">
          <Chips label={t('Mon niveau en {langue}', { langue: langInText(learning.choice.lang) })} options={optionsFor('level')} value={learning.choice.level} onChange={(level) => learning.onChange({ level })} />
          {learning.assessment && (
            <p>
              {rich('Entretien du {date} : tu comprends au niveau **{a}** et tu parles au niveau **{b}**.', {
                date: new Date(learning.assessment.created_at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }),
                a: learning.assessment.comprehension, b: learning.assessment.speaking,
              })}
            </p>
          )}
          {canInterview(learning.choice.lang) && (
            <button className="secondary" disabled={!learning.canStart} onClick={learning.onInterview}>
              {learning.assessment ? t('Refaire mon entretien de niveau') : t('Trouver mon niveau en {n} minutes', { n: INTERVIEW_MINUTES })}
            </button>
          )}
          <Chips label={t('Langue de l’appli et des explications')} options={optionsFor('native').filter((o) => !learning.taken.includes(o.value))} value={learning.choice.native} onChange={(native) => learning.onChange({ native })} />
        </section>
      )}
      {looks && <LookPicker {...looks} />}
      {profile && (
        <>
          <h2 className="account-title">{t('Ma fiche')}</h2>
          <StudentDetailsForm userId={profile.userId} email={email} initial={profile.details} submitLabel={t('Enregistrer ma fiche')}
            onSaved={(d) => { profile.onSaved(d); setDetailsSaved(true); }} />
          {detailsSaved && <p className="student-ok" role="status">{t('✓ Fiche enregistrée')}</p>}
          <h2 className="account-title">{t('Mot de passe')}</h2>
        </>
      )}
      <form className="card login-form" onSubmit={submit}>
        <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
        <PasswordField label={t('Nouveau mot de passe')} value={password} onChange={setPassword} isNew />
        <small>{t('{n} caractères au moins. Tu l’utiliseras pour te connecter sur tous tes appareils.', { n: MIN_PASSWORD })}</small>
        {error && <p className="form-error" role="alert">{error}</p>}
        {saved && <p className="student-ok" role="status">{t('✓ Mot de passe enregistré')}</p>}
        <button className="start" type="submit" disabled={busy}>{busy ? t('Un instant…') : t('Enregistrer le mot de passe')}</button>
      </form>
      <button className="secondary" onClick={() => void signOut()}>{t('Se déconnecter de cet appareil')}</button>
      <p className="legal-link"><a href="/conditions" target="_blank" rel="noreferrer">{t('Conditions de vente et données personnelles')}</a></p>
    </main>
  );
}
