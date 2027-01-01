# Image de l'appli web (fichiers + API /api/token, /api/usage).
# Construite depuis la racine du dépôt :
#   docker build -f app/Dockerfile --build-arg VITE_SUPABASE_URL=... --build-arg VITE_SUPABASE_ANON_KEY=... .

# ─── Construction ───────────────────────────────────────────────────────────
FROM node:24-slim AS build
WORKDIR /srv/app
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY shared/ /srv/shared/
COPY app/ ./
# Valeurs publiques intégrées au code envoyé au navigateur (pas de secret ici).
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY
RUN npm run build

# ─── Exécution ──────────────────────────────────────────────────────────────
FROM node:24-slim
ENV NODE_ENV=production PORT=3000
WORKDIR /srv/app
COPY app/package.json app/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY shared/ /srv/shared/
COPY app/server ./server
COPY --from=build /srv/app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/prod.ts"]
