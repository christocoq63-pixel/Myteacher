// Administration des « skills » : consignes que l'administrateur ajoute au prompt des profs.
//
//   GET  /api/admin/me      → { admin: boolean }
//   POST /api/admin/skills  { action: 'list' | 'create' | 'update' | 'delete', ... }
//
// Les administrateurs sont listés dans la table app_admins (voir 005_memoire_skills.sql).
// Les skills sont lues et écrites avec la clé service_role, jamais depuis le navigateur.

import catalog from '../../shared/teachers.json' with { type: 'json' };
import { type AccessEnv, verifyUser } from './access.ts';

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

export async function adminMe(cfg: AccessEnv, authHeader: string | undefined): Promise<AdminResult> {
  return { status: 200, body: { admin: Boolean(await adminId(cfg, authHeader)) } };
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
