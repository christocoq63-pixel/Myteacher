// Connexion des élèves (Supabase Auth, lien magique par e-mail).
import { createClient, type Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';

// Tolère une URL copiée avec /rest/v1/ à la fin.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/(rest|auth)\/v1\/?$/, '').replace(/\/$/, '');
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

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

export async function sendMagicLink(email: string): Promise<void> {
  if (!supabase) throw new Error('Supabase non configuré');
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin },
  });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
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
};

export async function fetchUsage(): Promise<{ usage: Usage | null; blocked?: string }> {
  const res = await fetch('/api/usage', { headers: await authHeaders() });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

/** Réglages du cours mémorisés dans le profil de l'élève. */
export async function loadSettings(userId: string): Promise<Record<string, string> | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('profiles').select('settings').eq('id', userId).maybeSingle();
  return (data?.settings as Record<string, string> | undefined) ?? null;
}

export async function saveSettings(userId: string, settings: Record<string, string>): Promise<void> {
  if (!supabase) return;
  await supabase.from('profiles').update({ settings }).eq('id', userId);
}
