// Planning de l'élève et prochain rendez-vous (serveur : server/plan.ts).
import { authHeaders } from './auth';
import { locale, low, t } from './i18n';

export type PlanView = {
  now_local: string;
  timezone: string;
  plan: { days: number[]; time: string; minutes: number; reminder: 'sms' | 'email' | 'none'; teacher: string; lang: string } | null;
  next: { starts_at: string; local: string; minutes: number } | null; // local : heure de l'élève, « 2026-12-21 18:00 »
  missed: string | null;
  reminders?: boolean; // l'envoi des rappels est en service
};

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
/** « Lundi » … « Dimanche », dans la langue de l'interface (le 1er janvier 2024 était un lundi). */
export const dayNames = () =>
  Array.from({ length: 7 }, (_, i) => capital(new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(locale(), { weekday: 'long', timeZone: 'UTC' })));
export const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

async function call(init?: RequestInit): Promise<PlanView> {
  const res = await fetch('/api/plan', { ...init, headers: { 'Content-Type': 'application/json', ...(await authHeaders()) } });
  const data = await res.json();
  if (!res.ok) throw new Error(t(data.error || `HTTP ${res.status}`));
  return data as PlanView;
}

/** null si le planning est indisponible : l'appli marche sans. */
export const loadPlan = () => call().catch((e: Error) => (console.warn('Planning', e.message), null));
export const savePlan = (body: Record<string, unknown>) => call({ method: 'POST', body: JSON.stringify({ action: 'save', timezone: timezone(), ...body }) });
export const bookNext = (date: string, time: string) => call({ method: 'POST', body: JSON.stringify({ action: 'book', date, time }) });

/** « tous les jours à 18:00 », « lundi et jeudi à 18:00 ». */
export function rhythm(plan: NonNullable<PlanView['plan']>): string {
  const all = dayNames();
  const names = plan.days.map((d) => low(all[d - 1]));
  const days = names.length === 7 ? t('tous les jours') : new Intl.ListFormat(locale(), { type: 'conjunction' }).format(names) || t('sans jour fixe');
  return t('{jours} à {heure}, {min} min', { jours: days, heure: plan.time, min: plan.minutes });
}

/** « aujourd’hui à 18:00 », « demain à 18:00 », « lundi 21 décembre à 18:00 » (dates locales de l'élève). */
export function whenLabel(local: string, nowLocal: string): string {
  const [day, hour] = local.split(' ');
  const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const gap = Math.round((utc(day) - utc(nowLocal.slice(0, 10))) / 86_400_000);
  const label = gap === 0 ? t('aujourd’hui') : gap === 1 ? t('demain')
    : new Date(utc(day)).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return t('{jour} à {heure}', { jour: label, heure: hour });
}
