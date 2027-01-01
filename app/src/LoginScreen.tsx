// Comptes : connexion par e-mail et mot de passe, création de compte, mot de passe oublié.
import { useEffect, useState, type FormEvent } from 'react';
import { authError, googleEnabled, linkError, MIN_PASSWORD, requestPasswordReset, signIn, signInWithGoogle, signUp, supabase } from './auth';
import { PasswordField } from './PasswordField';
import { pickUi, rich, t } from './i18n';
import { UiSelect } from './UiLanguage';

type Mode = 'signin' | 'signup' | 'forgot';

const TITLES: Record<Mode, string> = { signin: 'Se connecter', signup: 'Créer mon compte', forgot: 'Mot de passe oublié' };
const BUTTONS: Record<Mode, string> = { signin: 'Me connecter', signup: 'Créer mon compte', forgot: 'Recevoir le lien' };

export function LoginScreen() {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(linkError);

  const [google, setGoogle] = useState(false);
  useEffect(() => {
    void googleEnabled().then(setGoogle);
  }, []);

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

  const go = (next: Mode) => {
    setMode(next);
    setSent(false);
    setError(null);
    setPassword('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const address = email.trim();
      if (mode === 'signin') await signIn(address, password);
      else if (mode === 'signup') setSent(!(await signUp(address, password)));
      else {
        await requestPasswordReset(address);
        setSent(true);
      }
    } catch (err) {
      setError(authError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="setup login">
      <header className="account"><UiSelect onPick={pickUi} /></header>
      <h1>MyTeacher</h1>
      <p className="lead">{t('Ton prof de langue particulier, disponible à toute heure.')}</p>
      {sent ? (
        <div className="card login-form">
          {mode === 'signup' ? (
            <>
              <p>{rich('Dernière étape : ouvre l’e-mail envoyé à **{email}** et touche le lien pour confirmer ton adresse.', { email })}</p>
              <p>{t('Rien reçu ? Regarde dans les spams. Si tu avais déjà un compte avec cette adresse, connecte-toi ou choisis « Mot de passe oublié ».')}</p>
            </>
          ) : (
            <p>{rich('Si un compte existe pour **{email}**, un lien vient d’être envoyé. Ouvre-le pour choisir un nouveau mot de passe. Regarde aussi dans les spams.', { email })}</p>
          )}
          <button className="secondary" onClick={() => go('signin')}>{t('Retour à la connexion')}</button>
        </div>
      ) : (
        <form className="card login-form" onSubmit={submit}>
          <h2>{t(TITLES[mode])}</h2>
          {google && mode !== 'forgot' && (
            <>
              <button type="button" className="google" onClick={() => signInWithGoogle().catch((e) => setError(authError(e)))}>
                <GoogleLogo /> {t('Continuer avec Google')}
              </button>
              <p className="or"><span>{t('ou')}</span></p>
            </>
          )}
          <label className="field">
            <span>{t('E-mail')}</span>
            <input type="email" name="email" required autoComplete="username" autoCapitalize="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('prenom@exemple.com')} />
          </label>
          {mode !== 'forgot' && (
            <PasswordField label={t('Mot de passe')} value={password} onChange={setPassword} isNew={mode === 'signup'} />
          )}
          {mode === 'signup' && <small>{t('{n} caractères au moins. Ton essai gratuit démarre tout de suite.', { n: MIN_PASSWORD })}</small>}
          {mode === 'forgot' && <small>{t('Tu recevras un lien pour choisir un nouveau mot de passe. Pratique aussi si ton compte date d’avant les mots de passe.')}</small>}
          {error && <p className="form-error" role="alert">{t(error)}</p>}
          <button className="start" type="submit" disabled={busy}>{busy ? t('Un instant…') : t(BUTTONS[mode])}</button>
          {mode === 'signin' ? (
            <>
              <button type="button" className="ghost" onClick={() => go('forgot')}>{t('Mot de passe oublié ?')}</button>
              <button type="button" className="secondary" onClick={() => go('signup')}>{t('Créer un compte')}</button>
            </>
          ) : (
            <button type="button" className="ghost" onClick={() => go('signin')}>{t('J’ai déjà un compte')}</button>
          )}
        </form>
      )}
      <p className="legal-link"><a href="/conditions" target="_blank" rel="noreferrer">{t('Conditions de vente et données personnelles')}</a></p>
    </main>
  );
}

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z" />
      <path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-7.9-6.2a24 24 0 0 0 0 21.6l7.9-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.4-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}
