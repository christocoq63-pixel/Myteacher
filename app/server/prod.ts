// Serveur de production de l'appli : fichiers construits (dist/) + API.
// Lancement : node server/prod.ts   (Node 24 exécute le TypeScript directement)
// Variables : PORT (3000 par défaut) et les clés de agent/.env.example.
// Le HTTPS est assuré devant par Caddy (voir deploy/).

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { accessEnvFrom } from './access.ts';
import { createApiHandler } from './api.ts';
import { startReminders } from './reminders.ts';

const DIST = resolve(import.meta.dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3000);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
};

const handleApi = createApiHandler(process.env);

const server = createServer(async (req, res) => {
  try {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=()');
    if (await handleApi(req, res)) return;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      return res.end();
    }

    // Fichier statique, sans sortir de dist/ ; sinon index.html (appli monopage).
    const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
    let file = normalize(join(DIST, urlPath));
    if (!file.startsWith(DIST)) {
      res.statusCode = 400;
      return res.end();
    }
    let info = await stat(file).catch(() => null);
    if (!info || info.isDirectory()) {
      file = join(DIST, 'index.html');
      info = await stat(file);
    }
    const isAsset = file.includes(`${join(DIST, 'assets')}`);
    res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
    res.setHeader('Content-Length', info.size);
    // Les fichiers de assets/ ont un nom unique par version : cache long.
    res.setHeader('Cache-Control', isAsset ? 'public, max-age=31536000, immutable' : 'no-cache');
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.statusCode = 500;
    res.end();
  }
});

startReminders(accessEnvFrom(process.env as Record<string, string>), process.env);
server.listen(PORT, () => console.log(`MyTeacher en ligne sur le port ${PORT}`));
