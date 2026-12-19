// « Mon compte » : adresse e-mail, mot de passe, déconnexion.
// Sert aussi à choisir un nouveau mot de passe après « Mot de passe oublié » (recovery).
import { useState, type FormEvent } from 'react';
import { authError, MIN_PASSWORD, setNewPassword, signOut } from './auth';
import { Chips } from './Chips';
import { Icon } from './Icon';
import { type Choice, OPTIONS } from './choices';
import { type Assessment, canInterview, INTERVIEW_MINUTES } from './levels';
import { PasswordField } from './PasswordField';
import type { StudentDetails } from './studentDetails';
import { StudentDetailsForm } from './StudentDetailsForm';
import { LookPicker } from './LookPicker';

type Props = {
  email: string;
  recovery?: boolean;
  /** Fiche de l'élève ; absente pendant « mot de passe oublié ». */
  profile?: { userId: string; details: StudentDetails | null; onSaved: (d: StudentDetails) => void };
  learning?: {
    choice: Choice;
    assessment: Assessment | undefined;
    canStart: boolean;
    onChange: (changes: Partial<Choice>) => void;
    onInterview: () => void;
  };
  /** Look et couleur de l'appli. */
  looks?: { extras: Record<string, string>; onChange: (changes: Record<string, string>) => void };
  /** Présent pour les administrateurs seulement. */
  onAdmin?: () => void;
  onDone: () => void;
};

export function AccountScreen({ email, recovery = false, profile, learning, looks, onAdmin, onDone }: Props) {
  const langLabel = OPTIONS.lang.options.find((o) => o.value === learning?.choice.lang)?.label.toLowerCase();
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
          <button className="ghost" onClick={onDone}>← Retour</button>
        </header>
      )}
      <h1>{recovery ? 'Nouveau mot de passe' : 'Mon compte'}</h1>
      <p className="lead">{email}{onAdmin && ' · administrateur'}</p>
      {onAdmin && <button className="secondary" onClick={onAdmin}><Icon name="gear" />Ouvrir l’administration</button>}
      {learning && (
        <section className="my-learning">
          <Chips label={`Mon niveau en ${langLabel}`} options={OPTIONS.level.options} value={learning.choice.level} onChange={(level) => learning.onChange({ level })} />
          {learning.assessment && (
            <p>
              Entretien du {new Date(learning.assessment.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} : tu comprends au
              niveau <b>{learning.assessment.comprehension}</b> et tu parles au niveau <b>{learning.assessment.speaking}</b>.
            </p>
          )}
          {canInterview(learning.choice.lang) && (
            <button className="secondary" disabled={!learning.canStart} onClick={learning.onInterview}>
              {learning.assessment ? 'Refaire mon entretien de niveau' : `Trouver mon niveau en ${INTERVIEW_MINUTES} minutes`}
            </button>
          )}
          <Chips label="Ma langue" options={OPTIONS.native.options} value={learning.choice.native} onChange={(native) => learning.onChange({ native })} />
        </section>
      )}
      {looks && <LookPicker {...looks} />}
      {profile && (
        <>
          <h2 className="account-title">Ma fiche</h2>
          <StudentDetailsForm userId={profile.userId} email={email} initial={profile.details} submitLabel="Enregistrer ma fiche"
            onSaved={(d) => { profile.onSaved(d); setDetailsSaved(true); }} />
          {detailsSaved && <p className="student-ok" role="status">✓ Fiche enregistrée</p>}
          <h2 className="account-title">Mot de passe</h2>
        </>
      )}
      <form className="card login-form" onSubmit={submit}>
        <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
        <PasswordField label="Nouveau mot de passe" value={password} onChange={setPassword} isNew />
        <small>{MIN_PASSWORD} caractères au moins. Tu l’utiliseras pour te connecter sur tous tes appareils.</small>
        {error && <p className="form-error" role="alert">{error}</p>}
        {saved && <p className="student-ok" role="status">✓ Mot de passe enregistré</p>}
        <button className="start" type="submit" disabled={busy}>{busy ? 'Un instant…' : 'Enregistrer le mot de passe'}</button>
      </form>
      <button className="secondary" onClick={() => void signOut()}>Se déconnecter de cet appareil</button>
    </main>
  );
}
