// Contrôle d'accès avant chaque cours : qui est l'élève, a-t-il droit à un cours,
// combien de minutes lui reste-t-il ?
//
// Prototype : appelé par le serveur de dev Vite (vite.config.ts).
// Production : même code dans le petit serveur de jetons (VPS) ou une fonction
// Supabase. La clé service_role ne quitte jamais le serveur.

export type AccessEnv = {
  supabaseUrl: string;
  anonKey: string;
  serviceKey: string;
};

export type Usage = {
  plan: 'trial' | 'monthly';
  status: 'active' | 'inactive';
  period_end: string;
  minutes_quota: number;
  minutes_used: number;
  minutes_left: number;
  billing?: 'month' | 'year' | null; // payé par Stripe
  minutes_until?: string; // renouvellement des minutes (chaque mois, même à l'année)
};

export type AccessResult =
  | { ok: true; userId: string; usage: Usage; maxSeconds: number }
  | { ok: false; status: number; error: string; usage?: Usage };

/** Durée maximale d'un cours, même s'il reste plus de minutes. */
const MAX_LESSON_SECONDS = 60 * 60;

export function accessEnvFrom(env: Record<string, string>): AccessEnv | null {
  const supabaseUrl = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
  const anonKey = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey || !serviceKey) return null;
  // Tolère une URL copiée avec /rest/v1/ à la fin.
  return { supabaseUrl: supabaseUrl.replace(/\/(rest|auth)\/v1\/?$/, '').replace(/\/$/, ''), anonKey, serviceKey };
}

/** Vérifie le jeton de connexion Supabase envoyé par l'appli (fail closed). */
export async function verifyUser(cfg: AccessEnv, authHeader: string | undefined): Promise<string | null> {
  const token = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: cfg.anonKey, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = (await res.json()) as { id?: string };
  return typeof user.id === 'string' ? user.id : null;
}

export async function fetchUsage(cfg: AccessEnv, userId: string): Promise<Usage | null> {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/usage_summary`, {
    method: 'POST',
    headers: {
      apikey: cfg.serviceKey,
      Authorization: `Bearer ${cfg.serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_user: userId }),
  });
  if (!res.ok) throw new Error(`usage_summary HTTP ${res.status}`);
  const rows = (await res.json()) as Usage[];
  return rows[0] ?? null;
}

/** Option « 2e prof » (deuxième langue), accordée par l'administrateur. Illisible : pas accordée. */
export async function hasSecondTeacher(cfg: AccessEnv, userId: string): Promise<boolean> {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/entitlements?user_id=eq.${userId}&select=second_teacher`, {
    headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` },
  });
  return res.ok && ((await res.json()) as { second_teacher: boolean }[])[0]?.second_teacher === true;
}

/** Sans l'option « 2e prof », les cours se font dans la première langue choisie. */
export async function canStudy(cfg: AccessEnv, userId: string, lang: string): Promise<boolean> {
  if (await hasSecondTeacher(cfg, userId)) return true;
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/profiles?id=eq.${userId}&select=settings`, {
    headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` },
  });
  if (!res.ok) throw new Error(`profiles HTTP ${res.status}`);
  const settings = ((await res.json()) as { settings: Record<string, unknown> | null }[])[0]?.settings;
  try {
    const first = JSON.parse(String(settings?.courses ?? '[]'))?.[0]?.lang;
    return typeof first !== 'string' || first === lang; // pas encore de langue validée : libre
  } catch {
    return true;
  }
}

export async function checkAccess(cfg: AccessEnv, authHeader: string | undefined): Promise<AccessResult> {
  const userId = await verifyUser(cfg, authHeader);
  if (!userId) return { ok: false, status: 401, error: 'Connecte-toi pour commencer un cours.' };

  const usage = await fetchUsage(cfg, userId);
  if (!usage) return { ok: false, status: 403, error: 'Compte incomplet : aucun droit trouvé.' };
  if (usage.status !== 'active') {
    const what = usage.plan === 'trial' ? 'Ton essai gratuit est terminé' : 'Ton abonnement n’est plus actif';
    return { ok: false, status: 402, error: `${what}.`, usage };
  }
  if (usage.minutes_left < 1) {
    return { ok: false, status: 402, error: 'Tu as utilisé toutes tes minutes de cours pour cette période.', usage };
  }
  const maxSeconds = Math.min(MAX_LESSON_SECONDS, Math.floor(usage.minutes_left * 60));
  return { ok: true, userId, usage, maxSeconds };
}
