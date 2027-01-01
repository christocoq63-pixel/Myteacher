# MyTeacher — prototype du prof vocal

Nouvelle base de l'appli d'apprentissage des langues (successeur de
[MonProf](https://github.com/christocoq63-pixel/monprof)).

Ce prototype sert à **choisir les briques** sur pièce, avant de construire
l'appli complète. Il permet de parler avec un prof virtuel en comparant :

| Brique | Options testables |
|---|---|
| Cerveau | Claude Haiku 4.5 · Mistral Small · Mistral Medium |
| Voix | Azure Neural · ElevenLabs Flash |
| Avatar | vignette animée ou personnage 3D sur l’appareil (0 €/min) · vidéo réaliste Simli |
| Transcription | Deepgram Nova-3 |

Pendant le cours, un panneau affiche la **latence de réponse** et le **coût
estimé** (par minute et projeté pour 30 min/jour pendant un mois).

## Cible produit (décisions du 11/12/2026)

- Abonnement ≈ 50 €/mois via l'App Store et le Play Store, ≈ 30 min de pratique par jour.
- Une seule base de code web (React + TypeScript), emballée avec Capacitor pour iOS/Android.
- Backend Supabase (comptes, données, fonctions serveur) ; abonnements via RevenueCat.
- Créole mauricien : conservé tel quel (référence AKM 2011 reprise de MonProf), à améliorer plus tard.

## Architecture

```
app/    Appli React + TypeScript (Vite). En dev, Vite fournit POST /api/token.
agent/  Agent « prof » en Python (LiveKit Agents) : transcription → cerveau → voix → avatar.
```

L'appli demande un jeton à `/api/token` avec la combinaison choisie. Le jeton
demande à LiveKit d'envoyer l'agent `prof` dans la salle avec cette
configuration. L'agent parle en premier, puis la conversation est libre.

## Mise en route

### 1. Comptes et clés

| Service | Pour quoi | Où |
|---|---|---|
| LiveKit Cloud | transport temps réel + agents | cloud.livekit.io → Settings → Keys |
| Deepgram | transcription | console.deepgram.com |
| Anthropic et/ou Mistral | cerveau | console.anthropic.com · console.mistral.ai |
| Azure Speech et/ou ElevenLabs | voix | portal.azure.com (ressource Speech) · elevenlabs.io |
| Simli (facultatif) | avatar vidéo | simli.com |

Copiez `agent/.env.example` en `agent/.env.local` et remplissez les clés.
**Ne commitez jamais `.env.local`** : ce dépôt est public.

### 2. Lancer l'agent

```powershell
cd agent
uv sync
uv run main.py download-files
uv run main.py dev
```

Pour tester l'agent seul, sans l'appli, au micro de l'ordinateur :

```powershell
uv run main.py console
```

### 3. Lancer l'appli

```powershell
cd app
npm install
npm run dev
```

Ouvrez http://localhost:5173, choisissez une combinaison, puis « Commencer le cours ».

> Sur téléphone, le micro exige une connexion HTTPS : pour tester sur mobile,
> utilisez un tunnel (par exemple `cloudflared tunnel --url http://localhost:5173`).

### 4. Comptes élèves (Supabase)

1. Créez un projet sur https://supabase.com (région Europe, par exemple Frankfurt).
2. **SQL Editor** → collez le contenu de `supabase/migrations/001_comptes.sql` → **Run**,
   puis faites de même avec `002_privileges.sql` (droits d'accès aux tables)
   et `003_corrections_exercices.sql` (fautes relevées pendant les cours, exercices).
   Cela crée les profils, les droits (essai gratuit à l'inscription : 15 jours / 225 min depuis `016_essai_abonnement.sql`)
   et le journal des séances, protégés par Row Level Security.
3. **Authentication → URL Configuration** : Site URL = `http://localhost:5173`
   (ajoutez aussi cette adresse dans *Redirect URLs*).
4. **Project Settings → API** : copiez dans `agent\.env.local`
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (clé publique) et
   `SUPABASE_SERVICE_ROLE_KEY` (clé secrète, serveur uniquement).
5. Relancez l'agent et `npm run dev`.

### Paiement (Stripe)

1. Remplir `shared/legal.json` (vendeur et médiateur) : sans ces mentions, la vente reste fermée.
2. Exécuter `supabase/migrations/016_essai_abonnement.sql`.
3. Mettre `STRIPE_SECRET_KEY` dans `deploy/.env` (clé de test d'abord), puis dans `deploy/` :
   `docker compose run --rm -T web node server/stripe-setup.ts >> .env && docker compose up -d`.

Les prix sont dans `app/server/stripe-setup.ts`. Stripe prévient l'appli à chaque changement
(`/api/billing/webhook`) ; `server/billing.ts` recopie alors l'abonnement dans `entitlements`.

Activer un abonnement à la main (sans paiement), dans le SQL Editor :

```sql
select public.activate_subscription('eleve@exemple.com');        -- 900 min / 1 mois
select public.activate_subscription('eleve@exemple.com', 1200);  -- quota différent
```

Chaque cours est limité aux minutes restantes (60 min maximum) : le prof prévient
une minute avant la fin, puis clôt le cours ; la durée est enregistrée dans
`lesson_sessions` et décomptée du quota.

## Limites connues du prototype

- Pas de comptes : `/api/token` n'existe qu'en développement et n'a pas
  d'authentification. En production il deviendra une fonction Supabase qui
  vérifie la session et l'abonnement.
- Les prix utilisés pour l'estimation (`agent/config.py`, `PRICES`) sont des
  ordres de grandeur à remplacer par vos tarifs réels.
- L'avatar local est un visage SVG dont la bouche suit le volume ; la version
  finale passera en 3D avec des visèmes.
