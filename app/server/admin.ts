// Administration des « skills » : consignes que l'administrateur ajoute au prompt des profs.
//
//   GET  /api/admin/me      → { admin: boolean }
//   POST /api/admin/skills  { action: 'list' | 'create' | 'update' | 'delete', ... }
//   POST /api/admin/students { action: 'list' } | { action: 'detail', user_id } | { action: 'extend', user_id, days, minutes }
//                             | { action: 'create', email, password, first_name, last_name } | { action: 'release', user_id, lang }
//                             | { action: 'reset', user_id } | { action: 'password', user_id, password }
//                             | { action: 'email', user_id, email } | { action: 'delete', user_id }
//   POST /api/admin/settings { action: 'get' } | { action: 'set', llm }
//   POST /api/admin/memory  { action: 'delete', user_id, teacher }
//
// Les administrateurs sont listés dans la table app_admins (voir 005_memoire_skills.sql).
// Les skills sont lues et écrites avec la clé service_role, jamais depuis le navigateur.

import catalog from '../../shared/teachers.json' with { type: 'json' };
import { type AccessEnv, fetchUsage, hasSecondTeacher, verifyUser } from './access.ts';
import { type BillingEnv, cancelSubscriptions } from './billing.ts';
import { BRAINS } from './token.ts';

const TEACHER_IDS = catalog.teachers.map((t) => t.id);
const LANG_IDS = Object.keys(catalog.accents);

export type AdminResult = { status: number; body: unknown };

function rest(cfg: AccessEnv, path: string, init: RequestInit = {}) {
  return fetch(`${cfg.supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: cfg.serviceKey,
      Authorization: `Bearer ${cfg.serviceKey}`,
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  });
}

async function adminId(cfg: AccessEnv, authHeader: string | undefined): Promise<string | null> {
  const userId = await verifyUser(cfg, authHeader);
  if (!userId) return null;
  const res = await rest(cfg, `app_admins?user_id=eq.${encodeURIComponent(userId)}&select=user_id`);
  if (!res.ok) return null; // table absente : personne n'est administrateur
  const rows = (await res.json()) as unknown[];
  return rows.length ? userId : null;
}

/** Cet élève est-il administrateur ? Dans le doute, non. */
export async function isAdmin(cfg: AccessEnv, userId: string): Promise<boolean> {
  try {
    const res = await rest(cfg, `app_admins?user_id=eq.${encodeURIComponent(userId)}&select=user_id`);
    return res.ok && ((await res.json()) as unknown[]).length > 0;
  } catch {
    return false;
  }
}

export async function adminMe(cfg: AccessEnv, authHeader: string | undefined): Promise<AdminResult> {
  return { status: 200, body: { admin: Boolean(await adminId(cfg, authHeader)) } };
}

/** Cerveau des profs choisi par l'administrateur (table absente ou illisible : celui par défaut). */
export async function teacherBrain(cfg: AccessEnv): Promise<string> {
  try {
    const res = await rest(cfg, 'app_settings?key=eq.llm&select=value');
    const value = res.ok ? ((await res.json()) as { value: string }[])[0]?.value : undefined;
    return value && BRAINS.includes(value) ? value : BRAINS[0];
  } catch {
    return BRAINS[0];
  }
}

export async function adminSettings(cfg: AccessEnv, authHeader: string | undefined, body: Record<string, unknown>): Promise<AdminResult> {
  if (!(await adminId(cfg, authHeader))) return { status: 403, body: { error: 'Réservé à l’administrateur.' } };
  if (body.action === 'set') {
    if (typeof body.llm !== 'string' || !BRAINS.includes(body.llm)) return { status: 400, body: { error: 'Cerveau inconnu.' } };
    const res = await rest(cfg, 'app_settings?on_conflict=key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ key: 'llm', value: body.llm, updated_at: new Date().toISOString() }),
    });
    if (!res.ok) {
      console.error('réglages', res.status, (await res.text()).slice(0, 300));
      return { status: 502, body: { error: 'Supabase a refusé la demande (le script 011 a-t-il été exécuté ?).' } };
    }
  }
  return { status: 200, body: { llm: await teacherBrain(cfg) } };
}

type SkillInput = { title: string; instructions: string; teacher: string | null; lang: string | null; active: boolean };

function readSkill(body: Record<string, unknown>): SkillInput | string {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const instructions = typeof body.instructions === 'string' ? body.instructions.trim() : '';
  if (!title || title.length > 120) return 'Donne un titre (120 caractères au plus).';
  if (!instructions || instructions.length > 4000) return 'Écris la consigne (4 000 caractères au plus).';
  const teacher = typeof body.teacher === 'string' && TEACHER_IDS.includes(body.teacher) ? body.teacher : null;
  const lang = typeof body.lang === 'string' && LANG_IDS.includes(body.lang) ? body.lang : null;
  return { title, instructions, teacher, lang, active: body.active !== false };
}

export async function adminSkills(cfg: AccessEnv, authHeader: string | undefined, body: Record<string, unknown>): Promise<AdminResult> {
  if (!(await adminId(cfg, authHeader))) return { status: 403, body: { error: 'Réservé à l’administrateur.' } };
  const id = typeof body.id === 'number' && Number.isInteger(body.id) ? body.id : null;
  const now = new Date().toISOString();
  let res: Response;
  switch (body.action) {
    case 'list':
      res = await rest(cfg, 'teacher_skills?select=*&order=id');
      break;
    case 'create': {
      const skill = readSkill(body);
      if (typeof skill === 'string') return { status: 400, body: { error: skill } };
      res = await rest(cfg, 'teacher_skills', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(skill) });
      break;
    }
    case 'update': {
      const skill = readSkill(body);
      if (id === null) return { status: 400, body: { error: 'Skill inconnue.' } };
      if (typeof skill === 'string') return { status: 400, body: { error: skill } };
      res = await rest(cfg, `teacher_skills?id=eq.${id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ ...skill, updated_at: now }),
      });
      break;
    }
    case 'delete':
      if (id === null) return { status: 400, body: { error: 'Skill inconnue.' } };
      res = await rest(cfg, `teacher_skills?id=eq.${id}`, { method: 'DELETE' });
      break;
    default:
      return { status: 400, body: { error: 'Action inconnue.' } };
  }
  if (!res.ok) {
    console.error('skills', res.status, (await res.text()).slice(0, 300));
    return { status: 502, body: { error: 'Supabase a refusé la demande (le script 005 a-t-il été exécuté ?).' } };
  }
  const text = await res.text();
  return { status: 200, body: { skills: text ? JSON.parse(text) : [] } };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Work = { user_id: string; seconds: number };

/** Lit toutes les lignes, par pages de 1 000 (limite de Supabase). Table absente : liste vide. */
async function readAll<T>(cfg: AccessEnv, path: string, max = 20_000): Promise<T[]> {
  const rows: T[] = [];
  while (rows.length < max) {
    const res = await rest(cfg, `${path}&limit=1000&offset=${rows.length}`);
    if (!res.ok) {
      console.warn('supervision', path.split('?')[0], res.status);
      break;
    }
    const page = (await res.json()) as T[];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

/** Dossier complet d'un élève. */
async function studentDetail(cfg: AccessEnv, userId: string): Promise<AdminResult> {
  const mine = `user_id=eq.${userId}`;
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  type Lesson = { started_at: string; seconds: number; cost_usd: number | null; config: { teacher?: string; lang?: string; interview?: boolean } | null };
  type Skill = { id: number; title: string; instructions: string; teacher: string | null; lang: string | null };
  const [details, lessons, study, notebooks, skills, exercises, readings, results, words, errors, levels, plans, appointments, profiles, second] = await Promise.all([
    readAll(cfg, `student_details?${mine}&select=*&order=user_id`),
    readAll<Lesson>(cfg, `lesson_sessions?${mine}&select=started_at,seconds,cost_usd,config&order=started_at.desc`),
    readAll(cfg, `study_time?${mine}&select=ended_at,seconds,activity&order=ended_at.desc`),
    readAll<{ teacher: string }>(cfg, `teacher_memory?${mine}&select=*&order=last_lesson_at.desc`),
    readAll<Skill>(cfg, 'teacher_skills?active=eq.true&select=id,title,instructions,teacher,lang&order=id'),
    readAll(cfg, `exercise_sessions?${mine}&select=lang,score,total,created_at&order=created_at.desc`, 1000),
    readAll(cfg, `reading_history?${mine}&select=lang,title,read_at&order=read_at.desc`, 1000),
    readAll<{ score: number; total: number; created_at: string; vocab_sets: { title: string } | null }>(
      cfg, `vocab_results?${mine}&select=score,total,created_at,vocab_sets(title)&order=created_at.desc`, 1000),
    readAll<{ used_count: number }>(cfg, `vocab_progress?${mine}&select=used_count&order=item_id`),
    readAll<{ category: string }>(cfg, `user_errors?${mine}&created_at=gte.${since}&select=category&order=id`),
    readAll(cfg, `level_assessments?${mine}&select=lang,comprehension,speaking,level,summary,strengths,to_work_on,about,created_at&order=created_at.desc`, 1000),
    readAll(cfg, `study_plans?${mine}&select=days,at_time,minutes,timezone,reminder,teacher&order=user_id`),
    readAll(cfg, `appointments?${mine}&status=neq.cancelled&select=starts_at,status,reminder&order=starts_at.desc`, 1000),
    readAll<{ settings: Record<string, unknown> }>(cfg, `profiles?id=eq.${userId}&select=settings&order=id`, 1),
    hasSecondTeacher(cfg, userId),
  ]);
  // Skills qui s'appliquent : celles des profs et des langues que l'élève a déjà choisis.
  const teachers = new Set([...lessons.map((l) => l.config?.teacher), ...notebooks.map((n) => n.teacher)]);
  const langs = new Set(lessons.map((l) => l.config?.lang));
  const counts = new Map<string, number>();
  for (const e of errors) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  return {
    status: 200,
    body: {
      details: details[0] ?? null,
      courses: coursesOf(profiles[0]?.settings),
      second_teacher: second,
      lessons: lessons.map(({ config, ...l }) => ({ ...l, teacher: config?.teacher ?? null, lang: config?.lang ?? null, interview: config?.interview === true })),
      levels,
      plan: plans[0] ?? null,
      appointments,
      study,
      notebooks,
      skills: skills.filter((s) => (!s.teacher || teachers.has(s.teacher)) && (!s.lang || langs.has(s.lang))),
      exercises,
      readings,
      vocabulary: results.map(({ vocab_sets, ...r }) => ({ ...r, title: vocab_sets?.title ?? 'Série' })),
      words: { learned: words.length, used: words.filter((w) => w.used_count > 0).length },
      errors: [...counts].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
    },
  };
}

type AuthUser = { id: string; email?: string; user_metadata?: { first_name?: string; last_name?: string } };

async function listUsers(cfg: AccessEnv): Promise<AuthUser[]> {
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users?per_page=1000`, {
    headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` },
  });
  return res.ok ? ((await res.json()) as { users: AuthUser[] }).users : [];
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Ouvre le compte d'un élève avec le mot de passe choisi par l'administrateur. Profil et essai gratuit : créés par la base. */
async function createStudent(cfg: AccessEnv, body: Record<string, unknown>): Promise<AdminResult> {
  const email = text(body.email, 200).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const first = text(body.first_name, 80);
  const last = text(body.last_name, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 400, body: { error: 'Vérifie l’adresse e-mail.' } };
  if (!first) return { status: 400, body: { error: 'Indique le prénom.' } };
  if (password.length < 8 || password.length > 72) return { status: 400, body: { error: 'Choisis un mot de passe de 8 à 72 caractères.' } };
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { first_name: first, last_name: last } }),
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; error_code?: string };
  if (!res.ok || !data.id) {
    if (data.error_code === 'email_exists' || data.error_code === 'user_already_exists') return { status: 409, body: { error: 'Un compte existe déjà avec cette adresse.' } };
    if (data.error_code === 'weak_password') return { status: 400, body: { error: 'Ce mot de passe est trop simple. Choisis-en un plus long.' } };
    if (data.error_code === 'validation_failed' || data.error_code === 'email_address_invalid') return { status: 400, body: { error: 'Cette adresse e-mail n’est pas acceptée.' } };
    console.error('nouvel élève', res.status, data.error_code); // ni adresse ni mot de passe dans les journaux
    return { status: 502, body: { error: 'Le compte n’a pas pu être créé. Réessaie dans un instant.' } };
  }
  // Le compte existe déjà ici : des droits illisibles ne doivent pas faire perdre le mot de passe à l'administrateur.
  const usage = await fetchUsage(cfg, data.id).catch(() => null);
  return { status: 200, body: { student: { user_id: data.id, email, name: `${first} ${last}`.trim(), usage, week_seconds: 0, month_seconds: 0, last_active: null } } };
}

/** Essaie vraiment la connexion, puis ferme la session ouverte. null = essai impossible (réseau, trop d'essais). */
async function canSignIn(cfg: AccessEnv, email: string, password: string): Promise<boolean | null> {
  try {
    const res = await fetch(`${cfg.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
    });
    const data = (await res.json()) as { access_token?: string; error_code?: string };
    if (!data.access_token) return data.error_code === 'invalid_credentials' ? false : null;
    await fetch(`${cfg.supabaseUrl}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: cfg.anonKey, Authorization: `Bearer ${data.access_token}` } }).catch(() => null);
    return true;
  } catch {
    return null;
  }
}

/** Impose un nouveau mot de passe (élève bloqué). Il n'est ni gardé ni écrit dans les journaux. */
async function forcePassword(cfg: AccessEnv, me: string, userId: string, value: unknown): Promise<AdminResult> {
  const password = typeof value === 'string' ? value : '';
  // Pour son propre compte : « Mon compte », sans risque de se déconnecter ici.
  if (userId.toLowerCase() === me.toLowerCase()) return { status: 400, body: { error: 'Pour ton propre mot de passe, passe par « Mon compte ».' } };
  if (password.length < 8 || password.length > 72) return { status: 400, body: { error: 'Choisis un mot de passe de 8 à 72 caractères.' } };
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users/${userId}`, {
    method: 'PUT',
    headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, email_confirm: true }), // adresse jamais confirmée : il pourra entrer quand même
  });
  if (!res.ok) {
    const { error_code: code } = (await res.json().catch(() => ({}))) as { error_code?: string };
    if (res.status === 404) return { status: 404, body: { error: 'Élève introuvable.' } };
    if (code === 'weak_password') return { status: 400, body: { error: 'Ce mot de passe est trop simple. Choisis-en un plus long.' } };
    console.error('mot de passe imposé', res.status, code);
    return { status: 502, body: { error: 'Le mot de passe n’a pas pu être changé. Réessaie dans un instant.' } };
  }
  const { email } = (await res.json().catch(() => ({}))) as { email?: string };
  console.info('mot de passe imposé', userId, 'par', me);
  const checked = email ? await canSignIn(cfg, email, password) : null;
  if (checked === false) {
    console.error('mot de passe imposé mais refusé à la connexion', userId);
    return { status: 502, body: { error: 'Le mot de passe a été enregistré, mais la connexion d’essai a été refusée. Recommence avec un autre mot de passe.' } };
  }
  return { status: 200, body: { email, checked: checked === true } };
}

/** Corrige l'adresse de connexion (faute de frappe à la création). Mot de passe et historique gardés. */
async function changeEmail(cfg: AccessEnv, me: string, userId: string, value: unknown): Promise<AdminResult> {
  const email = text(value, 200).toLowerCase();
  if (userId.toLowerCase() === me.toLowerCase()) return { status: 400, body: { error: 'Tu ne peux pas changer ta propre adresse ici : une faute te bloquerait dehors.' } };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 400, body: { error: 'Vérifie l’adresse e-mail.' } };
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users/${userId}`, {
    method: 'PUT',
    headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, email_confirm: true }),
  });
  const data = (await res.json().catch(() => ({}))) as { email?: string; error_code?: string };
  if (!res.ok) {
    if (res.status === 404) return { status: 404, body: { error: 'Élève introuvable.' } };
    if (data.error_code === 'email_exists' || data.error_code === 'user_already_exists') return { status: 409, body: { error: 'Un autre compte utilise déjà cette adresse.' } };
    if (data.error_code === 'validation_failed' || data.error_code === 'email_address_invalid') return { status: 400, body: { error: 'Cette adresse e-mail n’est pas acceptée.' } };
    console.error('adresse de connexion', res.status, data.error_code);
    return { status: 502, body: { error: 'L’adresse n’a pas pu être changée. Réessaie dans un instant.' } };
  }
  console.info('adresse de connexion changée', userId, 'par', me);
  return { status: 200, body: { email: data.email ?? email } };
}

/** Supprime le compte pour toujours. La base efface tout ce qui lui appartient (« on delete cascade » sur chaque table). */
async function deleteStudent(cfg: AccessEnv, billing: BillingEnv | null, me: string, userId: string): Promise<AdminResult> {
  if (userId.toLowerCase() === me.toLowerCase()) return { status: 400, body: { error: 'Tu ne peux pas supprimer ton propre compte.' } };
  try {
    await cancelSubscriptions(cfg, billing, userId);
  } catch (e) {
    console.error('arrêt de l’abonnement', e);
    return { status: 502, body: { error: 'L’abonnement Stripe n’a pas pu être arrêté : le compte n’est pas supprimé. Réessaie dans un instant.' } };
  }
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users/${userId}`, {
    method: 'DELETE', headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` },
  });
  // 404 : déjà supprimé (double clic, autre onglet).
  if (!res.ok && res.status !== 404) {
    console.error('suppression de compte', res.status);
    return { status: 502, body: { error: 'Le compte n’a pas pu être supprimé. Réessaie dans un instant.' } };
  }
  console.info('compte supprimé', userId, 'par', me);
  return { status: 200, body: { ok: true } };
}

type Course = { lang: string; teacher: string };

/** Langues choisies par l'élève (2 au plus) et leurs profs. */
function coursesOf(settings: Record<string, unknown> | undefined): Course[] {
  try {
    const list: unknown = JSON.parse(String(settings?.courses ?? '[]'));
    return Array.isArray(list) ? list.filter((c) => LANG_IDS.includes(c?.lang) && TEACHER_IDS.includes(c?.teacher)) : [];
  } catch {
    return [];
  }
}

/** Retire une langue à l'élève (choisie par erreur) : il pourra en choisir une autre. Son historique est gardé. */
async function releaseLanguage(cfg: AccessEnv, userId: string, lang: unknown): Promise<AdminResult> {
  const res = await rest(cfg, `profiles?id=eq.${userId}&select=settings`);
  const settings = res.ok ? ((await res.json()) as { settings: Record<string, unknown> }[])[0]?.settings : undefined;
  if (!settings) return { status: 404, body: { error: 'Élève introuvable.' } };
  const courses = coursesOf(settings).filter((c) => c.lang !== lang);
  const done = await rest(cfg, `profiles?id=eq.${userId}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ settings: { ...settings, courses: JSON.stringify(courses) } }),
  });
  return done.ok ? { status: 200, body: { courses } } : { status: 502, body: { error: 'Modification impossible pour le moment.' } };
}

/** Option « 2e prof » : oui ou non. À « non », une 2e langue déjà choisie est mise en pause, pas effacée. */
async function setSecondTeacher(cfg: AccessEnv, userId: string, on: unknown): Promise<AdminResult> {
  if (typeof on !== 'boolean') return { status: 400, body: { error: 'Choisis oui ou non.' } };
  const res = await rest(cfg, `entitlements?user_id=eq.${userId}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ second_teacher: on }),
  });
  if (!res.ok) {
    console.error('2e prof', res.status);
    return { status: 502, body: { error: 'Modification impossible (le script 015 a-t-il été exécuté ?).' } };
  }
  return ((await res.json()) as unknown[]).length ? { status: 200, body: { second_teacher: on } } : { status: 404, body: { error: 'Élève introuvable.' } };
}

/** Donne ou retire le statut administrateur. On ne peut pas se le retirer soi-même : il reste toujours un administrateur. */
async function setAdmin(cfg: AccessEnv, me: string, userId: string, on: unknown): Promise<AdminResult> {
  if (typeof on !== 'boolean') return { status: 400, body: { error: 'Choisis oui ou non.' } };
  if (!on && userId.toLowerCase() === me.toLowerCase()) return { status: 400, body: { error: 'Tu ne peux pas retirer ton propre statut administrateur.' } };
  const res = on
    ? await rest(cfg, 'app_admins', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify({ user_id: userId }) })
    : await rest(cfg, `app_admins?user_id=eq.${userId}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  if (!res.ok) {
    console.error('statut administrateur', res.status);
    return { status: 502, body: { error: 'Modification impossible pour le moment.' } };
  }
  console.info('statut administrateur', userId, on ? 'donné' : 'retiré', 'par', me);
  return { status: 200, body: { admin: on } };
}

/** Tout ce que l'élève a fait. Le planning d'abord : il recrée des rendez-vous. Les cours à la fin : sans eux ni niveau, l'entretien est redemandé. */
const HISTORY = [
  'study_plans', 'appointments', 'teacher_memory', 'user_errors', 'exercise_sessions', 'reading_history', 'study_time',
  'lexicon', 'vocab_progress', 'vocab_results', 'level_assessments', 'lesson_sessions',
];
const TRIAL_DAYS = 15; // comme à l'inscription (016_essai_abonnement.sql)
const TRIAL_MINUTES = 225;

/**
 * Remet un compte à zéro, comme au premier jour. Gardés : connexion, fiche, statut administrateur, option 2e prof, abonnement.
 * Chaque étape peut être refaite sans risque : après un échec, il suffit de recommencer.
 */
async function resetStudent(cfg: AccessEnv, me: string, userId: string): Promise<AdminResult> {
  const failed = (step: string, status: number): AdminResult => {
    console.error('remise à zéro', step, status);
    return { status: 502, body: { error: 'La remise à zéro n’est pas terminée. Recommence dans un instant.' } };
  };
  const found = await rest(cfg, `entitlements?user_id=eq.${userId}&select=plan`);
  if (!found.ok) return failed('entitlements', found.status);
  const plan = ((await found.json()) as { plan: string }[])[0]?.plan;
  if (!plan) return { status: 404, body: { error: 'Élève introuvable.' } };

  const quiet = { Prefer: 'return=minimal' };
  for (const table of HISTORY) {
    const res = await rest(cfg, `${table}?user_id=eq.${userId}`, { method: 'DELETE', headers: quiet });
    if (!res.ok) return failed(table, res.status);
  }
  const profile = await rest(cfg, `profiles?id=eq.${userId}`, { method: 'PATCH', headers: quiet, body: JSON.stringify({ settings: {} }) });
  if (!profile.ok) return failed('profiles', profile.status);
  if (plan === 'trial') {
    const now = Date.now();
    const trial = {
      status: 'active', minutes_quota: TRIAL_MINUTES, period_start: new Date(now).toISOString(),
      period_end: new Date(now + TRIAL_DAYS * 86_400_000).toISOString(), updated_at: new Date(now).toISOString(),
    };
    const res = await rest(cfg, `entitlements?user_id=eq.${userId}`, { method: 'PATCH', headers: quiet, body: JSON.stringify(trial) });
    if (!res.ok) return failed('essai', res.status);
  }
  console.info('remise à zéro', userId, 'par', me);
  return { status: 200, body: { usage: await fetchUsage(cfg, userId).catch(() => null) } };
}

const intIn = (v: unknown, max: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null;

/** Élèves et temps restant ; prolongation en jours et/ou en minutes. */
export async function adminStudents(cfg: AccessEnv, authHeader: string | undefined, body: Record<string, unknown>, billing: BillingEnv | null = null): Promise<AdminResult> {
  const me = await adminId(cfg, authHeader);
  if (!me) return { status: 403, body: { error: 'Réservé à l’administrateur.' } };

  if (body.action === 'list') {
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const weekAgo = Date.now() - 7 * 86_400_000;
    const [users, names, lessons, study, admins] = await Promise.all([
      listUsers(cfg),
      readAll<{ user_id: string; first_name: string; last_name: string }>(cfg, 'student_details?select=user_id,first_name,last_name&order=user_id', 100_000),
      readAll<Work & { at: string }>(cfg, `lesson_sessions?started_at=gte.${since}&select=user_id,seconds,at:started_at&order=id`, 100_000),
      readAll<Work & { at: string }>(cfg, `study_time?ended_at=gte.${since}&select=user_id,seconds,at:ended_at&order=id`, 100_000),
      readAll<{ user_id: string }>(cfg, 'app_admins?select=user_id&order=user_id'),
    ]);
    const work = new Map<string, { week_seconds: number; month_seconds: number; last_active: string }>();
    for (const w of [...lessons, ...study]) {
      const t = work.get(w.user_id) ?? { week_seconds: 0, month_seconds: 0, last_active: w.at };
      t.month_seconds += w.seconds;
      if (Date.parse(w.at) >= weekAgo) t.week_seconds += w.seconds;
      if (Date.parse(w.at) > Date.parse(t.last_active)) t.last_active = w.at;
      work.set(w.user_id, t);
    }
    const isAdmin = new Set(admins.map((a) => a.user_id));
    const nameOf = new Map(names.map((n) => [n.user_id, `${n.first_name} ${n.last_name}`]));
    const students: unknown[] = [];
    for (let i = 0; i < users.length; i += 20) {
      const part = users.slice(i, i + 20);
      students.push(
        ...(await Promise.all(
          part.map(async (u) => ({
            user_id: u.id,
            email: u.email ?? u.id,
            name: nameOf.get(u.id) ?? ([u.user_metadata?.first_name, u.user_metadata?.last_name].filter(Boolean).join(' ') || null),
            admin: isAdmin.has(u.id),
            me: u.id === me,
            usage: await fetchUsage(cfg, u.id),
            ...(work.get(u.id) ?? { week_seconds: 0, month_seconds: 0, last_active: null }),
          })),
        )),
      );
    }
    return { status: 200, body: { students } };
  }
  if (body.action === 'detail') {
    if (typeof body.user_id !== 'string' || !UUID.test(body.user_id)) return { status: 400, body: { error: 'Élève inconnu.' } };
    return studentDetail(cfg, body.user_id);
  }
  if (body.action === 'create') return createStudent(cfg, body);
  if (body.action === 'release') {
    if (typeof body.user_id !== 'string' || !UUID.test(body.user_id)) return { status: 400, body: { error: 'Élève inconnu.' } };
    return releaseLanguage(cfg, body.user_id, body.lang);
  }
  if (body.action === 'reset') {
    if (typeof body.user_id !== 'string' || !UUID.test(body.user_id)) return { status: 400, body: { error: 'Élève inconnu.' } };
    return resetStudent(cfg, me, body.user_id);
  }
  if (body.action === 'password') {
    if (typeof body.user_id !== 'string' || !UUID.test(body.user_id)) return { status: 400, body: { error: 'Élève inconnu.' } };
    return forcePassword(cfg, me, body.user_id, body.password);
  }
  if (body.action === 'email' || body.action === 'delete') {
    if (typeof body.user_id !== 'string' || !UUID.test(body.user_id)) return { status: 400, body: { error: 'Élève inconnu.' } };
    return body.action === 'email' ? changeEmail(cfg, me, body.user_id, body.email) : deleteStudent(cfg, billing, me, body.user_id);
  }
  if (body.action === 'admin') {
    if (typeof body.user_id !== 'string' || !UUID.test(body.user_id)) return { status: 400, body: { error: 'Élève inconnu.' } };
    return setAdmin(cfg, me, body.user_id, body.on);
  }
  if (body.action === 'second_teacher') {
    if (typeof body.user_id !== 'string' || !UUID.test(body.user_id)) return { status: 400, body: { error: 'Élève inconnu.' } };
    return setSecondTeacher(cfg, body.user_id, body.on);
  }
  if (body.action !== 'extend') return { status: 400, body: { error: 'Action inconnue.' } };

  const userId = typeof body.user_id === 'string' && UUID.test(body.user_id) ? body.user_id : null;
  const days = intIn(body.days, 366);
  const minutes = intIn(body.minutes, 6000);
  if (!userId || days === null || minutes === null || days + minutes === 0) {
    return { status: 400, body: { error: 'Indique des jours (366 au plus) ou des minutes (6 000 au plus) à ajouter.' } };
  }
  const usage = await fetchUsage(cfg, userId);
  const rowRes = await rest(cfg, `entitlements?user_id=eq.${userId}&select=period_end,minutes_quota,updated_at`);
  const row = rowRes.ok ? ((await rowRes.json()) as { period_end: string; minutes_quota: number; updated_at: string }[])[0] : undefined;
  if (!usage || !row) return { status: 404, body: { error: 'Élève introuvable.' } };

  // Période déjà finie : les jours comptent à partir de maintenant. Quota déjà dépassé : les minutes
  // ajoutées sont toutes disponibles. La consommation de la période n'est pas remise à zéro.
  const end = new Date(days ? Math.max(Date.now(), Date.parse(row.period_end)) + days * 86_400_000 : row.period_end);
  const patch = {
    status: 'active',
    period_end: end.toISOString(),
    minutes_quota: minutes ? Math.max(row.minutes_quota, Math.ceil(usage.minutes_used)) + minutes : row.minutes_quota,
    updated_at: new Date().toISOString(),
  };
  // Le filtre sur updated_at évite d'appliquer deux fois une prolongation (double clic, deux onglets).
  const res = await rest(cfg, `entitlements?user_id=eq.${userId}&updated_at=eq.${encodeURIComponent(row.updated_at)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) return { status: 502, body: { error: 'Prolongation impossible pour le moment.' } };
  if (((await res.json()) as unknown[]).length === 0) return { status: 409, body: { error: 'Ce compte vient d’être modifié : recharge la page.' } };
  return { status: 200, body: { usage: await fetchUsage(cfg, userId) } };
}

/** Effacement d'un carnet. La mémoire des profs n'est jamais montrée aux élèves. */
export async function adminMemory(cfg: AccessEnv, authHeader: string | undefined, body: Record<string, unknown>): Promise<AdminResult> {
  if (!(await adminId(cfg, authHeader))) return { status: 403, body: { error: 'Réservé à l’administrateur.' } };
  if (body.action !== 'delete') return { status: 400, body: { error: 'Action inconnue.' } };
  const { user_id: userId, teacher } = body;
  if (typeof userId !== 'string' || !UUID.test(userId) || typeof teacher !== 'string' || !TEACHER_IDS.includes(teacher)) {
    return { status: 400, body: { error: 'Carnet inconnu.' } };
  }
  const res = await rest(cfg, `teacher_memory?user_id=eq.${userId}&teacher=eq.${teacher}`, { method: 'DELETE' });
  return res.ok ? { status: 200, body: { ok: true } } : { status: 502, body: { error: 'Effacement impossible pour le moment.' } };
}
