// Planning de l'élève : lecture et modification depuis l'appli.
//   GET  /api/plan
//   POST /api/plan { action: 'save', days, time, minutes, reminder, timezone, teacher, lang, native }
//                  { action: 'book', date, time }   déplace le prochain cours seulement
import { type AccessEnv, verifyUser } from './access.ts';
import { sanitizeChoice } from './token.ts';

type Result = { status: number; body: unknown };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Fuseau horaire connu, sinon vide (la base prend alors celui de Paris). */
export function sanitizeTimezone(value: unknown): string {
  if (typeof value !== 'string' || value.length > 60) return '';
  try {
    new Intl.DateTimeFormat('fr', { timeZone: value });
    return value;
  } catch {
    return '';
  }
}

export async function studyPlan(cfg: AccessEnv, authHeader: string | undefined, body: Record<string, unknown> | null, remindersOn: boolean): Promise<Result> {
  const userId = await verifyUser(cfg, authHeader);
  if (!userId) return { status: 401, body: { error: 'Connecte-toi pour voir ton planning.' } };
  const call = async (fn: string, args: Record<string, unknown>): Promise<Result> => {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_user: userId, ...args }),
    });
    if (!res.ok) {
      console.error(fn, res.status, (await res.text()).slice(0, 200));
      return { status: 502, body: { error: 'Planning indisponible pour le moment.' } };
    }
    const view = await res.json();
    return view ? { status: 200, body: { ...view, reminders: remindersOn } } : { status: 400, body: { error: 'Choisis une date à venir, dans les deux prochains mois.' } };
  };

  if (!body) return call('plan_view', {});
  const { time } = body;
  if (typeof time !== 'string' || !TIME.test(time)) return { status: 400, body: { error: 'Heure invalide.' } };
  if (body.action === 'book') {
    if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return { status: 400, body: { error: 'Date invalide.' } };
    return call('plan_book', { p_local: `${body.date} ${time}` });
  }
  if (body.action !== 'save') return { status: 400, body: { error: 'Action inconnue.' } };
  const days = Array.isArray(body.days) ? [...new Set(body.days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort() : [];
  const minutes = Number(body.minutes);
  if (!days.length) return { status: 400, body: { error: 'Choisis au moins un jour.' } };
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 60) return { status: 400, body: { error: 'Durée invalide.' } };
  const { teacher, lang, native } = sanitizeChoice(body);
  return call('plan_save', {
    p_days: days, p_time: time, p_minutes: minutes, p_reminder: ['sms', 'email', 'none'].includes(String(body.reminder)) ? body.reminder : 'sms',
    p_tz: sanitizeTimezone(body.timezone), p_teacher: teacher, p_lang: lang, p_native: native,
  });
}
