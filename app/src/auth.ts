// Comptes des élèves (Supabase Auth, e-mail et mot de passe).
import { createClient, type Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { t } from './i18n';

// Tolère une URL copiée avec /rest/v1/ à la fin.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/(rest|auth)\/v1\/?$/, '').replace(/\/$/, '');
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

// Lu avant createClient, qui efface ces informations de l'adresse.
const hash = new URLSearchParams(window.location.hash.slice(1));
/** Vrai si l'élève arrive par le lien « Mot de passe oublié ». */
export const isRecovery = hash.get('type') === 'recovery' && hash.has('access_token');
/** Message si le lien reçu par e-mail ne marche plus. */
export const linkError = hash.has('error') ? 'Ce lien a expiré ou a déjà servi. Connecte-toi, ou demande un nouveau lien.' : null;

export const MIN_PASSWORD = 8;

/** null si Supabase n'est pas encore configuré (voir agent/.env.example). */
export const supabase = url && anonKey ? createClient(url, anonKey) : null;

export function useSession(): { session: Session | null; loading: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  return { session, loading };
}

function checkPassword(password: string) {
  if (password.length < MIN_PASSWORD) throw Object.assign(new Error('trop court'), { code: 'too_short' });
}

const client = () => {
  if (!supabase) throw new Error('Supabase non configuré');
  return supabase;
};

export async function signIn(email: string, password: string): Promise<void> {
  let { error } = await client().auth.signInWithPassword({ email, password });
  // Mot de passe collé avec un espace autour.
  if (error?.code === 'invalid_credentials' && password.trim() !== password) ({ error } = await client().auth.signInWithPassword({ email, password: password.trim() }));
  if (error) throw error;
}

/** Vrai si le compte est ouvert tout de suite, faux s'il faut d'abord confirmer l'adresse. */
export async function signUp(email: string, password: string): Promise<boolean> {
  checkPassword(password);
  const { data, error } = await client().auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
  if (error) throw error;
  return data.session !== null;
}

/** Google n'est proposé que s'il est activé dans Supabase (Authentication → Providers). */
export async function googleEnabled(): Promise<boolean> {
  if (!url || !anonKey) return false;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } });
    return res.ok && Boolean((await res.json()).external?.google);
  } catch {
    return false;
  }
}

export async function signInWithGoogle(): Promise<void> {
  const { error } = await client().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
  if (error) throw error;
}

export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await client().auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
  if (error) throw error;
}

export async function setNewPassword(password: string): Promise<void> {
  checkPassword(password);
  const { error } = await client().auth.updateUser({ password });
  if (error) throw error;
}

const ERRORS: Record<string, string> = {
  invalid_credentials: 'E-mail ou mot de passe incorrect. Si ton compte date d’avant les mots de passe, choisis « Mot de passe oublié ».',
  email_not_confirmed: 'Confirme d’abord ton adresse : ouvre le lien reçu par e-mail.',
  over_email_send_rate_limit: 'Trop d’e-mails envoyés pour le moment. Réessaie dans une heure.',
  over_request_rate_limit: 'Trop d’essais. Attends quelques minutes, puis réessaie.',
  too_short: 'Choisis un mot de passe de {n} caractères au moins.',
  weak_password: 'Ce mot de passe est trop simple. Choisis-en un plus long.',
  same_password: 'C’est déjà ton mot de passe actuel.',
  user_already_exists: 'Un compte existe déjà avec cette adresse. Connecte-toi.',
  email_exists: 'Un compte existe déjà avec cette adresse. Connecte-toi.',
  email_address_invalid: 'Cette adresse e-mail n’est pas acceptée.',
  signup_disabled: 'Les inscriptions sont fermées pour le moment.',
  reauthentication_needed: 'Par sécurité, déconnecte-toi puis choisis « Mot de passe oublié ».',
  session_not_found: 'Ta session a expiré. Reconnecte-toi.',
};

/** Erreur de Supabase, dans la langue de l'interface. */
export function authError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? '';
  if (ERRORS[code]) return t(ERRORS[code], { n: MIN_PASSWORD });
  console.warn('compte', err);
  return t('Ça n’a pas marché. Vérifie ta connexion internet, puis réessaie.');
}

export async function signOut(): Promise<void> {
  // Cet appareil seulement : le téléphone reste connecté quand on se déconnecte du PC.
  await supabase?.auth.signOut({ scope: 'local' });
}

/** En-têtes pour les appels au serveur de l'appli (jeton de connexion). */
export async function authHeaders(): Promise<Record<string, string>> {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export type Usage = {
  plan: 'trial' | 'monthly';
  status: 'active' | 'inactive';
  period_end: string;
  minutes_quota: number;
  minutes_used: number;
  minutes_left: number;
  billing?: 'month' | 'year' | null;
  minutes_until?: string; // renouvellement des minutes (chaque mois, même à l'année)
};

export async function fetchUsage(): Promise<{ usage: Usage | null; blocked?: string; second_teacher?: boolean }> {
  const res = await fetch('/api/usage', { headers: await authHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(t(data.error || `HTTP ${res.status}`));
  return data;
}

/** Réglages du cours mémorisés dans le profil de l'élève. Échoue si on n'a pas pu les lire : ce n'est pas « aucun réglage ». */
export async function loadSettings(userId: string): Promise<Record<string, string> | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('profiles').select('settings').eq('id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.settings as Record<string, string> | undefined) ?? null;
}

/** N'enregistre que ce qui a changé depuis `base` : un autre appareil ou l'administrateur a pu modifier le reste. */
export async function saveSettings(userId: string, settings: Record<string, string>, base: Record<string, string>): Promise<void> {
  if (!supabase) return;
  const changed = Object.entries(settings).filter(([k, v]) => base[k] !== v);
  if (!changed.length) return;
  const current = (await loadSettings(userId)) ?? {};
  const { error } = await supabase.from('profiles').update({ settings: { ...current, ...Object.fromEntries(changed) } }).eq('id', userId);
  if (error) throw new Error(error.message);
}
