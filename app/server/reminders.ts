// Rappels : un SMS (ou un e-mail) 15 minutes avant chaque rendez-vous, signé du prof.
//
// La base décide qui prévenir et réserve chaque rappel avant l'envoi (plan_due_reminders,
// script 012) : jamais deux fois le même. Envoi par Brevo, avec une seule clé pour les
// SMS et les e-mails. Sans BREVO_API_KEY, rien n'est réservé ni envoyé.

import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import catalog from '../../shared/teachers.json' with { type: 'json' };
import type { AccessEnv } from './access.ts';

export type ReminderEnv = { apiKey: string; smsSender: string; emailSender?: string; appUrl: string };

export function reminderEnvFrom(env: Record<string, string | undefined>): ReminderEnv | null {
  if (!env.BREVO_API_KEY) return null;
  return {
    apiKey: env.BREVO_API_KEY,
    // Expéditeur affiché sur le téléphone : 11 lettres ou chiffres au plus.
    smsSender: (env.BREVO_SMS_SENDER || 'MyTeacher').replace(/[^A-Za-z0-9]/g, '').slice(0, 11) || 'MyTeacher',
    emailSender: env.BREVO_SENDER_EMAIL || undefined,
    appUrl: env.APP_URL || (env.DOMAIN ? `https://${env.DOMAIN}` : 'https://myteacher.coquille.pro'),
  };
}

type Due = {
  appointment: string;
  channel: 'sms' | 'email';
  first_name: string | null;
  phone: string | null;
  country: string | null;
  email: string | null;
  teacher: string;
  lang: string;
  native: string;
  minutes: number;
  local_time: string; // HH:MM, heure de l'élève
  missed_before: boolean;
};

// Textes courts et sans lettre hors alphabet SMS (ê, ç, ã… doublent le prix du message).
const TEXTS: Record<string, { hello: (n: string, t: string) => string; missed: string; meet: (h: string, m: number) => string; subject: (t: string, h: string) => string }> = {
  fr: {
    hello: (n, t) => `Bonjour${n}, c'est ${t} !`,
    missed: 'Tu m\'as manqué la dernière fois. ',
    meet: (h, m) => `On se retrouve à ${h} pour ton cours (${m} min).`,
    subject: (t, h) => `${t} t’attend à ${h}`,
  },
  en: {
    hello: (n, t) => `Hello${n}, it's ${t}!`,
    missed: 'I missed you last time. ',
    meet: (h, m) => `See you at ${h} for your lesson (${m} min).`,
    subject: (t, h) => `${t} is waiting for you at ${h}`,
  },
  es: {
    hello: (n, t) => `Hola${n}, soy ${t}.`,
    missed: 'Te eché de menos la otra vez. ',
    meet: (h, m) => `Nos vemos a las ${h} para tu clase (${m} min).`,
    subject: (t, h) => `${t} te espera a las ${h}`,
  },
  pt: {
    hello: (n, t) => `Bom dia${n}, é ${t}!`,
    missed: 'Senti a tua falta da outra vez. ',
    meet: (h, m) => `A tua aula é às ${h} (${m} min).`,
    subject: (t, h) => `${t} espera por ti às ${h}`,
  },
  de: {
    hello: (n, t) => `Hallo${n}, hier ist ${t}!`,
    missed: 'Letztes Mal habe ich dich vermisst. ',
    meet: (h, m) => `Wir sehen uns um ${h} Uhr zum Unterricht (${m} Min.).`,
    subject: (t, h) => `${t} wartet um ${h} Uhr auf dich`,
  },
};

const teacherName = (id: string) => catalog.teachers.find((t) => t.id === id)?.name ?? 'MyTeacher';

/** Texte du rappel. Le prénom est nettoyé : il est saisi par l'élève et part dans un message. */
export function reminderText(d: Pick<Due, 'first_name' | 'teacher' | 'native' | 'minutes' | 'local_time' | 'missed_before'>, appUrl: string): string {
  const t = TEXTS[d.native] ?? TEXTS.fr;
  const first = (d.first_name ?? '').replace(/[^\p{L}\p{M}' -]/gu, '').trim().slice(0, 25);
  return `${t.hello(first && ` ${first}`, teacherName(d.teacher))} ${d.missed_before ? t.missed : ''}${t.meet(d.local_time, d.minutes)} ${appUrl}`;
}

/** Numéro au format international sans « + », ou null si ce n'est pas un mobile joignable par SMS. */
export function smsNumber(phone: string | null, country: string | null): string | null {
  if (!phone) return null;
  const p = parsePhoneNumberFromString(phone, (country ?? undefined) as CountryCode | undefined);
  if (!p?.isValid()) return null;
  const type = p.getType();
  return type === 'MOBILE' || type === 'FIXED_LINE_OR_MOBILE' ? p.number.slice(1) : null;
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

async function brevo(cfg: ReminderEnv, path: string, body: unknown): Promise<void> {
  const res = await fetch(`https://api.brevo.com/v3/${path}`, {
    method: 'POST',
    headers: { 'api-key': cfg.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Brevo HTTP ${res.status} ${(await res.text()).slice(0, 150)}`);
}

/** Envoie un rappel ; renvoie ce qui a été fait, pour le suivi. */
async function send(cfg: ReminderEnv, d: Due): Promise<string> {
  const text = reminderText(d, cfg.appUrl);
  const number = d.channel === 'sms' ? smsNumber(d.phone, d.country) : null;
  if (number) {
    await brevo(cfg, 'transactionalSMS/send', { sender: cfg.smsSender, recipient: number, content: text, type: 'transactional', tag: 'rappel' });
    return 'sms';
  }
  if (!cfg.emailSender || !d.email) return d.channel === 'sms' ? 'numéro non mobile' : 'e-mail non configuré';
  const t = TEXTS[d.native] ?? TEXTS.fr;
  await brevo(cfg, 'smtp/email', {
    sender: { name: `${teacherName(d.teacher)} (MyTeacher)`, email: cfg.emailSender },
    to: [{ email: d.email }],
    subject: t.subject(teacherName(d.teacher), d.local_time),
    textContent: text,
    htmlContent: `<p>${escapeHtml(text.slice(0, -cfg.appUrl.length).trim())}</p><p><a href="${escapeHtml(cfg.appUrl)}">MyTeacher</a></p>`,
  });
  return 'e-mail';
}

/** Un passage : envoie tous les rappels du moment. */
export async function sendDueReminders(access: AccessEnv, cfg: ReminderEnv): Promise<number> {
  const headers = { apikey: access.serviceKey, Authorization: `Bearer ${access.serviceKey}`, 'Content-Type': 'application/json' };
  const res = await fetch(`${access.supabaseUrl}/rest/v1/rpc/plan_due_reminders`, { method: 'POST', headers, body: '{}', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`plan_due_reminders HTTP ${res.status}`);
  const due = (await res.json()) as Due[];
  await Promise.all(due.map(async (d) => {
    // Ni numéro ni adresse dans les journaux.
    const result = await send(cfg, d).catch((e: Error) => {
      console.error('rappel', d.appointment, e.message);
      return 'échec';
    });
    await fetch(`${access.supabaseUrl}/rest/v1/appointments?id=eq.${d.appointment}`, {
      method: 'PATCH', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ reminder: result }),
    }).catch(() => undefined);
  }));
  return due.length;
}

/** Lancé une seule fois, par le serveur de production. */
export function startReminders(access: AccessEnv | null, env: Record<string, string | undefined>): void {
  const cfg = reminderEnvFrom(env);
  if (!access || !cfg) return console.log('Rappels de cours : désactivés (BREVO_API_KEY absente)');
  console.log('Rappels de cours : activés');
  let running = false;
  setInterval(() => {
    if (running) return;
    running = true;
    sendDueReminders(access, cfg)
      .then((n) => n && console.log(`Rappels envoyés : ${n}`))
      .catch((e: Error) => console.error('rappels', e.message))
      .finally(() => { running = false; });
  }, 60_000);
}
