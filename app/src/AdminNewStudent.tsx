// Administration → « Ajouter un élève » : compte, mot de passe, puis le message à lui envoyer.
import { useState, type FormEvent } from 'react';
import { adminCall } from './adminApi';
import { newPassword, type StudentRow } from './adminFormat';
import { AdminSend } from './AdminSend';
import { MIN_PASSWORD } from './auth';

export function AdminNewStudent({ onBack, onCreated }: { onBack: () => void; onCreated: (s: StudentRow) => void }) {
  const [form, setForm] = useState(() => ({ first_name: '', last_name: '', email: '', password: newPassword() }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { student } = await adminCall<{ student: StudentRow }>('students', { action: 'create', ...form });
      onCreated(student);
      setCreated(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    const email = form.email.trim().toLowerCase();
    const message = `Bonjour ${form.first_name.trim()},\n\nTon compte MyTeacher est prêt. Ouvre ce lien pour commencer :\n${window.location.origin}\n\n`
      + `E-mail : ${email}\nMot de passe : ${form.password}\n\nTu pourras changer ce mot de passe dans « Mon compte ».`;
    return (
      <>
        <button className="ghost" onClick={onBack}>← Tous les élèves</button>
        <h2 className="student-name">Compte créé pour {form.first_name.trim()}</h2>
        <p className="lead">Vérifie l’adresse : <b className="login-email">{email}</b>. Si elle est fausse, corrige-la dans son dossier.</p>
        <p className="lead">Envoie-lui maintenant le lien et son mot de passe. Après cette page, le mot de passe ne sera plus affiché.</p>
        <AdminSend email={email} subject="Ton compte MyTeacher" message={message} />
      </>
    );
  }

  const field = (key: 'first_name' | 'last_name' | 'email', label: string, required: boolean) => (
    <label className="field">
      <span>{label}</span>
      <input type={key === 'email' ? 'email' : 'text'} name={`new-${key}`} required={required} autoComplete="off" autoCapitalize={key === 'email' ? 'off' : 'words'}
        maxLength={key === 'email' ? 200 : 80} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );
  return (
    <>
      <button className="ghost" onClick={onBack}>← Tous les élèves</button>
      <h2 className="student-name">Ajouter un élève</h2>
      <form className="card login-form" onSubmit={(e) => void submit(e)}>
        {field('first_name', 'Prénom', true)}
        {field('last_name', 'Nom (facultatif)', false)}
        {field('email', 'E-mail', true)}
        <label className="field">
          <span>Mot de passe</span>
          <input name="new-student-password" required minLength={MIN_PASSWORD} maxLength={72} autoComplete="off" autoCapitalize="off" spellCheck={false}
            value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </label>
        <button type="button" className="ghost" onClick={() => setForm({ ...form, password: newPassword() })}>Proposer un autre mot de passe</button>
        <small>L’essai gratuit démarre à la création du compte. Tu pourras ajouter des jours ou des minutes depuis son dossier.</small>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="start" disabled={busy}>{busy ? 'Un instant…' : 'Créer le compte'}</button>
      </form>
    </>
  );
}
