import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { createApiHandler } from './server/api.ts';

// En développement, le serveur Vite sert aussi l'API (/api/token, /api/usage) :
// même code qu'en production (server/api.ts). Les clés sont lues dans
// agent/.env.local et restent côté serveur.
function devApi(env: Record<string, string>): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      const handle = createApiHandler(env);
      server.middlewares.use(async (req, res, next) => {
        if (!(await handle(req, res))) next();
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
    plugins: [react(), devApi(env)],
    // TalkingHead charge ses modules (worklet) par URL relative : ne pas le pré-empaqueter.
    optimizeDeps: { exclude: ['@met4citizen/talkinghead'] },
    // Le catalogue des profs est partagé avec l'agent (../shared).
    server: { fs: { allow: ['.', '../shared'] } },
  };
});
