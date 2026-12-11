import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { createSessionToken, sanitizeChoice } from './server/token.ts';

// En développement, le serveur Vite fournit lui-même POST /api/token.
// Les clés LiveKit sont lues dans app/.env.local ou, à défaut, agent/.env.local.
// Elles restent côté serveur : rien n'est envoyé au navigateur hormis le jeton.
function devTokenEndpoint(env: Record<string, string>): Plugin {
  return {
    name: 'dev-token-endpoint',
    configureServer(server) {
      server.middlewares.use('/api/token', async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(body));
        };
        if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });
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
        const choice = sanitizeChoice(parsed);
        const identity = `eleve-${crypto.randomUUID().slice(0, 8)}`;
        const token = await createSessionToken(choice, { apiKey: LIVEKIT_API_KEY, apiSecret: LIVEKIT_API_SECRET }, identity);
        send(200, { serverUrl: LIVEKIT_URL, token, choice });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, '../agent', ''), ...loadEnv(mode, process.cwd(), '') };
  return {
    plugins: [react(), devTokenEndpoint(env)],
    // TalkingHead charge ses modules (worklet) par URL relative : ne pas le pré-empaqueter.
    optimizeDeps: { exclude: ['@met4citizen/talkinghead'] },
    // Le catalogue des profs est partagé avec l'agent (../shared).
    server: { fs: { allow: ['.', '../shared'] } },
  };
});
