// API de l'appli, partagée entre le serveur de dev (vite.config.ts) et la
// production (server/prod.ts) :
//   POST /api/token : vérifie l'élève (Supabase) puis crée le jeton LiveKit ;
//   GET  /api/usage : minutes restantes de l'élève connecté.
// Les clés restent côté serveur ; le navigateur ne reçoit que le jeton.

import type { IncomingMessage, ServerResponse } from 'node:http';
import { accessEnvFrom, canStudy, checkAccess, hasSecondTeacher } from './access.ts';
import { adminMe, adminMemory, adminSettings, adminSkills, adminStudents, isAdmin, teacherBrain } from './admin.ts';
import { billingAction, billingEnvFrom, billingInfo, billingWebhook } from './billing.ts';
import { company } from './company.ts';
import { checkAnswer, generateExercises } from './exercises.ts';
import { explainWord, getArticle, simplify } from './reader.ts';
import { speak } from './speak.ts';
import { sanitizeTimezone, studyPlan } from './plan.ts';
import { reminderEnvFrom } from './reminders.ts';
import { createSessionToken, sanitizeChoice } from './token.ts';
import { transcribe, translate } from './translate.ts';

type Send = (status: number, body: unknown) => void;

function sender(res: ServerResponse): Send {
  return (status, body) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };
}

/** Renvoie un gestionnaire ; il retourne false si l'URL n'est pas une route d'API. */
export function createApiHandler(env: Record<string, string | undefined>) {
  const access = accessEnvFrom(env as Record<string, string>);
  const billing = billingEnvFrom(env);
  const missingSupabase = {
    error: 'Supabase non configuré : VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY manquants.',
  };
  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, ANTHROPIC_API_KEY } = env;

  async function readJson(req: IncomingMessage): Promise<Record<string, unknown> | null> {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 20_000) return null;
    }
    try {
      const parsed = JSON.parse(body || '{}');
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  async function exercises(req: IncomingMessage, send: Send, action: 'generate' | 'check') {
    if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
    if (!access) return send(500, missingSupabase);
    if (!ANTHROPIC_API_KEY) return send(500, { error: 'ANTHROPIC_API_KEY manquante.' });
    const body = await readJson(req);
    if (!body) return send(400, { error: 'JSON invalide' });
    try {
      const r =
        action === 'generate'
          ? await generateExercises(access, ANTHROPIC_API_KEY, req.headers.authorization, body)
          : await checkAnswer(access, ANTHROPIC_API_KEY, req.headers.authorization, body);
      return send(r.status, r.body);
    } catch (e) {
      console.error('exercices', e);
      return send(502, { error: 'Exercices indisponibles pour le moment, réessaie dans un instant.' });
    }
  }

  async function reader(req: IncomingMessage, send: Send, action: 'article' | 'simplify' | 'word') {
    if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
    if (!access) return send(500, missingSupabase);
    if (action !== 'article' && !ANTHROPIC_API_KEY) return send(500, { error: 'ANTHROPIC_API_KEY manquante.' });
    const body = await readJson(req);
    if (!body) return send(400, { error: 'JSON invalide' });
    try {
      const r =
        action === 'article'
          ? await getArticle(access, req.headers.authorization, body)
          : action === 'simplify'
            ? await simplify(access, ANTHROPIC_API_KEY!, req.headers.authorization, body)
            : await explainWord(access, ANTHROPIC_API_KEY!, req.headers.authorization, body);
      return send(r.status, r.body);
    } catch (e) {
      console.error('lecture', e);
      return send(502, { error: 'Lecture indisponible pour le moment, réessaie dans un instant.' });
    }
  }

  // Lecture à voix haute : renvoie de l'audio MP3 (pas du JSON).
  async function readAloud(req: IncomingMessage, res: ServerResponse) {
    const send = sender(res);
    if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
    if (!access) return send(500, missingSupabase);
    const body = await readJson(req);
    if (!body) return send(400, { error: 'JSON invalide' });
    try {
      const r = await speak(
        access,
        { deepgram: env.DEEPGRAM_API_KEY, azureKey: env.AZURE_SPEECH_KEY, azureRegion: env.AZURE_SPEECH_REGION },
        req.headers.authorization,
        body,
      );
      if (!r.audio) return send(r.status, { error: r.error });
      res.statusCode = 200;
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      res.end(r.audio);
    } catch (e) {
      console.error('lecture audio', e);
      return send(502, { error: 'La voix du prof est indisponible pour le moment.' });
    }
  }

  async function translator(req: IncomingMessage, send: Send, action: 'translate' | 'transcribe') {
    if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
    if (!access) return send(500, missingSupabase);
    try {
      if (action === 'translate') {
        if (!ANTHROPIC_API_KEY) return send(500, { error: 'ANTHROPIC_API_KEY manquante.' });
        const body = await readJson(req);
        if (!body) return send(400, { error: 'JSON invalide' });
        const r = await translate(access, ANTHROPIC_API_KEY, req.headers.authorization, body);
        return send(r.status, r.body);
      }
      if (!env.DEEPGRAM_API_KEY) return send(500, { error: 'DEEPGRAM_API_KEY manquante.' });
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 3_000_000) return send(413, { error: 'Enregistrement trop long.' });
        chunks.push(chunk);
      }
      const query = new URL(req.url ?? '', 'http://localhost').searchParams;
      const r = await transcribe(access, env.DEEPGRAM_API_KEY, req.headers.authorization, query.get('lang'), query.get('other'), req.headers['content-type'] ?? '', Buffer.concat(chunks));
      return send(r.status, r.body);
    } catch (e) {
      console.error('traducteur', e);
      return send(502, { error: 'Traducteur indisponible pour le moment, réessaie dans un instant.' });
    }
  }

  async function admin(req: IncomingMessage, send: Send, action: 'me' | 'skills' | 'memory' | 'students' | 'settings') {
    if (!access) return send(500, missingSupabase);
    try {
      if (action === 'me') {
        if (req.method !== 'GET') return send(405, { error: 'Method not allowed' });
        const r = await adminMe(access, req.headers.authorization);
        return send(r.status, r.body);
      }
      if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
      const body = await readJson(req);
      if (!body) return send(400, { error: 'JSON invalide' });
      const run = { skills: adminSkills, memory: adminMemory, students: adminStudents, settings: adminSettings }[action];
      const r = await run(access, req.headers.authorization, body, billing);
      return send(r.status, r.body);
    } catch (e) {
      console.error('admin', e);
      return send(502, { error: 'Administration indisponible pour le moment.' });
    }
  }

  async function pay(req: IncomingMessage, send: Send, action: 'info' | 'checkout' | 'portal' | 'sync' | 'webhook') {
    if (req.method !== (action === 'info' ? 'GET' : 'POST')) return send(405, { error: 'Method not allowed' });
    if (!access) return send(500, missingSupabase);
    try {
      let r;
      if (action === 'info') r = await billingInfo(access, billing, req.headers.authorization);
      else if (action === 'webhook') {
        const chunks: Buffer[] = []; // octets exacts : la signature porte sur eux
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 1_000_000) return send(413, { error: 'Requête trop grande' });
          chunks.push(chunk);
        }
        r = await billingWebhook(access, billing, Buffer.concat(chunks), req.headers['stripe-signature'] as string | undefined);
      } else {
        const body = await readJson(req);
        if (!body) return send(400, { error: 'JSON invalide' });
        r = await billingAction(access, billing, req.headers.authorization, action, body);
      }
      return send(r.status, r.body);
    } catch (e) {
      console.error('abonnement', action, e instanceof Error ? e.message : e);
      return send(502, { error: 'Paiement indisponible pour le moment, réessaie dans un instant.' });
    }
  }

  async function findCompany(req: IncomingMessage, send: Send) {
    if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
    if (!access) return send(500, missingSupabase);
    const body = await readJson(req);
    if (!body) return send(400, { error: 'JSON invalide' });
    try {
      const r = await company(access, req.headers.authorization, body);
      return send(r.status, r.body);
    } catch (e) {
      console.error('société', e instanceof Error ? e.message : e);
      return send(502, { error: 'Recherche indisponible pour le moment. Tu peux écrire le numéro toi-même.' });
    }
  }

  async function plan(req: IncomingMessage, send: Send) {
    if (req.method !== 'GET' && req.method !== 'POST') return send(405, { error: 'Method not allowed' });
    if (!access) return send(500, missingSupabase);
    const body = req.method === 'POST' ? await readJson(req) : null;
    if (req.method === 'POST' && !body) return send(400, { error: 'JSON invalide' });
    try {
      const r = await studyPlan(access, req.headers.authorization, body, Boolean(reminderEnvFrom(env)));
      return send(r.status, r.body);
    } catch (e) {
      console.error('planning', e);
      return send(502, { error: 'Planning indisponible pour le moment.' });
    }
  }

  async function usage(req: IncomingMessage, send: Send) {
    if (req.method !== 'GET') return send(405, { error: 'Method not allowed' });
    if (!access) return send(500, missingSupabase);
    try {
      const result = await checkAccess(access, req.headers.authorization);
      if (result.ok) return send(200, { usage: result.usage, second_teacher: await hasSecondTeacher(access, result.userId) });
      if (result.status === 401) return send(401, { error: result.error });
      return send(200, { usage: result.usage ?? null, blocked: result.error });
    } catch (e) {
      return send(502, { error: `Supabase injoignable : ${e instanceof Error ? e.message : e}` });
    }
  }

  async function token(req: IncomingMessage, send: Send) {
    if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
    if (!access) return send(500, missingSupabase);
    if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
      return send(500, { error: 'LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET manquants.' });
    }
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 10_000) return send(413, { error: 'Requête trop grande' });
    }
    let parsed: unknown = {};
    try {
      parsed = JSON.parse(body || '{}');
    } catch {
      return send(400, { error: 'JSON invalide' });
    }
    let result;
    try {
      result = await checkAccess(access, req.headers.authorization);
    } catch (e) {
      return send(502, { error: `Supabase injoignable : ${e instanceof Error ? e.message : e}` });
    }
    if (!result.ok) return send(result.status, { error: result.error, usage: result.usage });
    const choice = sanitizeChoice(parsed);
    try {
      if (!(await canStudy(access, result.userId, choice.lang))) {
        return send(403, { error: 'Ton compte comprend une seule langue. L’option « 2e prof » n’est pas active.' });
      }
    } catch (e) {
      return send(502, { error: `Supabase injoignable : ${e instanceof Error ? e.message : e}` });
    }
    const identity = `eleve-${result.userId.slice(0, 8)}-${crypto.randomUUID().slice(0, 4)}`;
    const [llm, metrics] = await Promise.all([teacherBrain(access), isAdmin(access, result.userId)]);
    const jwt = await createSessionToken(
      choice,
      { apiKey: LIVEKIT_API_KEY, apiSecret: LIVEKIT_API_SECRET },
      identity,
      { userId: result.userId, maxSeconds: result.maxSeconds, llm, metrics, timezone: sanitizeTimezone((parsed as Record<string, unknown> | null)?.timezone) },
    );
    send(200, { serverUrl: LIVEKIT_URL, token: jwt, choice, maxSeconds: result.maxSeconds });
  }

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const path = (req.url ?? '').split('?')[0];
    if (path === '/api/token') await token(req, sender(res));
    else if (path === '/api/plan') await plan(req, sender(res));
    else if (path === '/api/usage') await usage(req, sender(res));
    else if (path === '/api/company') await findCompany(req, sender(res));
    else if (path === '/api/billing') await pay(req, sender(res), 'info');
    else if (path === '/api/billing/checkout') await pay(req, sender(res), 'checkout');
    else if (path === '/api/billing/portal') await pay(req, sender(res), 'portal');
    else if (path === '/api/billing/sync') await pay(req, sender(res), 'sync');
    else if (path === '/api/billing/webhook') await pay(req, sender(res), 'webhook');
    else if (path === '/api/exercises') await exercises(req, sender(res), 'generate');
    else if (path === '/api/exercises/check') await exercises(req, sender(res), 'check');
    else if (path === '/api/reader/article') await reader(req, sender(res), 'article');
    else if (path === '/api/reader/simplify') await reader(req, sender(res), 'simplify');
    else if (path === '/api/reader/word') await reader(req, sender(res), 'word');
    else if (path === '/api/reader/speak') await readAloud(req, res);
    else if (path === '/api/translate') await translator(req, sender(res), 'translate');
    else if (path === '/api/transcribe') await translator(req, sender(res), 'transcribe');
    else if (path === '/api/admin/me') await admin(req, sender(res), 'me');
    else if (path === '/api/admin/skills') await admin(req, sender(res), 'skills');
    else if (path === '/api/admin/memory') await admin(req, sender(res), 'memory');
    else if (path === '/api/admin/students') await admin(req, sender(res), 'students');
    else if (path === '/api/admin/settings') await admin(req, sender(res), 'settings');
    else if (path === '/api/health') sender(res)(200, { ok: true });
    else return false;
    return true;
  };
}
