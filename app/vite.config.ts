import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { accessEnvFrom, checkAccess } from './server/access.ts';
import { createSessionToken, sanitizeChoice } from './server/token.ts';

// En développement, le serveur Vite fournit lui-même :
//   POST /api/token : vérifie l'élève (Supabase) puis crée le jeton LiveKit ;
//   GET  /api/usage : minutes restantes de l'élève connecté.
// Toutes les clés sont lues dans agent/.env.local et restent côté serveur ;
// seules les variables VITE_* (URL et clé publique Supabase) vont au navigateur.
function sender(res: import('node:http').ServerResponse) {
  return (status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(body));
  };
}

function devTokenEndpoint(env: Record<string, string>): Plugin {
  return {
    name: 'dev-token-endpoint',
    configureServer(server) {
      const access = accessEnvFrom(env);
      const missingSupabase = {
        error: 'Supabase non configuré : VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY manquants (voir agent/.env.example).',
      };

      server.middlewares.use('/api/usage', async (req, res) => {
        const send = sender(res);
        if (req.method !== 'GET') return send(405, { error: 'Method not allowed' });
        if (!access) return send(500, missingSupabase);
        try {
          const result = await checkAccess(access, req.headers.authorization);
          if (result.ok) return send(200, { usage: result.usage });
          if (result.status === 401) return send(401, { error: result.error });
          return send(200, { usage: result.usage ?? null, blocked: result.error });
        } catch (e) {
          return send(502, { error: `Supabase injoignable : ${e instanceof Error ? e.message : e}` });
        }
      });

      server.middlewares.use('/api/token', async (req, res) => {
        const send = sender(res);
        if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
        if (!access) return send(500, missingSupabase);
        const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = env;
        if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
          return send(500, { error: 'LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET manquants (voir agent/.env.example).' });
        }
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 10_000) return send(413, { error: 'Requête trop grande' });
        }
        let parsed: unknown = {};
        try { parsed = JSON.parse(body || '{}'); } catch { return send(400, { error: 'JSON invalide' }); }
        let result;
        try {
          result = await checkAccess(access, req.headers.authorization);
        } catch (e) {
          return send(502, { error: `Supabase injoignable : ${e instanceof Error ? e.message : e}` });
        }
        if (!result.ok) return send(result.status, { error: result.error, usage: result.usage });
        const choice = sanitizeChoice(parsed);
        const identity = `eleve-${result.userId.slice(0, 8)}-${crypto.randomUUID().slice(0, 4)}`;
        const token = await createSessionToken(
          choice,
          { apiKey: LIVEKIT_API_KEY, apiSecret: LIVEKIT_API_SECRET },
          identity,
          { userId: result.userId, maxSeconds: result.maxSeconds },
        );
        send(200, { serverUrl: LIVEKIT_URL, token, choice, maxSeconds: result.maxSeconds });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, '../agent', ''), ...loadEnv(mode, process.cwd(), '') };
  return {
    // Une seule source de configuration pour le dev : agent/.env.local.
    // Vite n'expose au navigateur que les variables préfixées VITE_.
    envDir: '../agent',
    plugins: [react(), devTokenEndpoint(env)],
    // TalkingHead charge ses modules (worklet) par URL relative : ne pas le pré-empaqueter.
    optimizeDeps: { exclude: ['@met4citizen/talkinghead'] },
    // Le catalogue des profs est partagé avec l'agent (../shared).
    server: { fs: { allow: ['.', '../shared'] } },
  };
});
