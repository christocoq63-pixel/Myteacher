import { useState, type FormEvent } from 'react';
import { sendMagicLink, supabase } from './auth';

export function LoginScreen() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!supabase) {
    return (
      <main className="setup">
        <h1>MyTeacher</h1>
        <div className="card error">
          Comptes non configurés : ajoutez VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY dans
          agent\.env.local, puis relancez <code>npm run dev</code>.
        </div>
      </main>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await sendMagicLink(email.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="setup login">
      <h1>MyTeacher</h1>
      <p className="lead">Ton prof de langue particulier, disponible à toute heure.</p>
      {sent ? (
        <div className="card">
          <p>
            📧 Un lien de connexion a été envoyé à <b>{email}</b>.
          </p>
          <p>Ouvre-le sur cet appareil pour te connecter. Pense à regarder dans les spams.</p>
          <button className="ghost" onClick={() => setSent(false)}>
            Changer d’adresse
          </button>
        </div>
      ) : (
        <form className="card login-form" onSubmit={submit}>
          <label className="field">
            <span>Ton e-mail</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="prenom@exemple.com"
            />
          </label>
          <button className="start" type="submit" disabled={busy}>
            {busy ? 'Envoi…' : 'Recevoir mon lien de connexion'}
          </button>
          <small>Pas de mot de passe : tu reçois un lien par e-mail. Nouveau ? Ton essai gratuit démarre tout de suite.</small>
          {error && <p className="form-error">{error}</p>}
        </form>
      )}
    </main>
  );
}
