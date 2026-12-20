// Types et mise en forme partagés par les écrans de supervision.
import type { Usage } from './auth';
import { OPTIONS } from './choices';

export type StudentRow = {
  user_id: string;
  email: string;
  name: string | null;
  admin?: boolean;
  me?: boolean; // le compte de l'administrateur connecté
  usage: Usage | null;
  week_seconds: number;
  month_seconds: number;
  last_active: string | null;
};

/** Pourquoi l'élève ne peut plus faire de cours (null s'il le peut). */
export function endedReason(u: Usage | null): string | null {
  if (!u) return 'aucun droit';
  if (u.status !== 'active') return 'période terminée';
  return u.minutes_left < 1 ? 'plus de minutes' : null;
}

export function duration(seconds: number): string {
  if (seconds <= 0) return '0 min';
  const m = Math.max(1, Math.round(seconds / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

export const shortDay = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
export const langLabel = (lang: string | null | undefined) => OPTIONS.lang.options.find((l) => l.value === lang)?.label ?? lang ?? '';

/** Mot de passe facile à recopier : sans 0/O ni 1/l/i. */
export function newPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  return [...bytes].map((n) => letters[n % letters.length]).join('').replace(/(.{4})(?=.)/g, '$1-');
}
