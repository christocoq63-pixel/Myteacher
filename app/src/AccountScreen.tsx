// « Mon compte » : adresse e-mail, mot de passe, déconnexion.
// Sert aussi à choisir un nouveau mot de passe après « Mot de passe oublié » (recovery).
import { useState, type FormEvent } from 'react';
import { authError, MIN_PASSWORD, setNewPassword, signOut } from './auth';
import { PasswordField } from './PasswordField';
import type { StudentDetails } from './studentDetails';
import { StudentDetailsForm } from './StudentDetailsForm';

type Props = {
  email: string;
  recovery?: boolean;
  /** Fiche de l'élève ; absente pendant « mot de passe oublié ». */
  profile?: { userId: string; details: StudentDetails | null; onSaved: (d: StudentDetails) => void };
  onDone: () => void;
};

export function AccountScreen({ email, recovery = false, profile, onDone }: Props) {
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
      <p className="lead">{email}</p>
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
