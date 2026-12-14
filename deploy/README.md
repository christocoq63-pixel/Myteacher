# Mettre MyTeacher en ligne sur un VPS

Ce dossier fait tourner, sur un seul serveur :

| Service | Rôle |
|---|---|
| `web` | l'appli (fichiers) + l'API `/api/token` et `/api/usage` |
| `agent` | le prof vocal (il se connecte lui-même à LiveKit Cloud) |
| `caddy` | le HTTPS automatique (certificat Let's Encrypt) |

Besoins : un VPS Linux (Ubuntu 22.04/24.04 ou Debian 12) avec **2 cœurs / 4 Go
au minimum** (4 cœurs / 8 Go recommandés : chaque cours en cours utilise un
peu de processeur pour la détection de voix), les ports **80 et 443** libres.

## 1. Le nom de domaine

Chez le gestionnaire DNS de `coquille.pro`, ajoutez un enregistrement :

| Type | Nom | Valeur |
|---|---|---|
| A | `myteacher` | l'adresse IPv4 du VPS |

Vérification (depuis le PC) : `nslookup myteacher.coquille.pro` doit renvoyer l'IP du VPS.

## 2. Docker sur le VPS

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # puis se déconnecter / reconnecter
```

## 3. Le code et la configuration

```bash
git clone -b prototype-prof-vocal https://github.com/christocoq63-pixel/Myteacher.git
cd Myteacher/deploy
cp .env.example .env
nano .env        # remplir les clés (les mêmes que agent/.env.local sur le PC)
chmod 600 .env
```

`.env` contient vos clés secrètes : il ne doit jamais être commité ni partagé.

## 4. Supabase

**Authentication → URL Configuration** :
- *Site URL* : `https://myteacher.coquille.pro`
- *Redirect URLs* : ajoutez `https://myteacher.coquille.pro` (gardez `http://localhost:5173` pour le PC).

## 5. Démarrer

```bash
docker compose up -d --build
docker compose logs -f agent   # doit afficher « registered worker »
```

Ouvrez `https://myteacher.coquille.pro`. Le premier démarrage prend quelques
minutes (construction des images, certificat HTTPS).

**Important** : arrêtez le prof qui tourne sur votre PC (`uv run main.py dev`),
sinon LiveKit peut envoyer les élèves vers l'un ou l'autre.

## Mettre à jour

```bash
cd Myteacher && git pull && cd deploy && docker compose up -d --build
```

Les cours en cours ont 2 minutes pour se terminer avant le redémarrage du prof.

## Pare-feu (conseillé)

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw allow 443/udp && sudo ufw enable
```

Le prof n'a besoin d'aucun port entrant : il se connecte vers LiveKit.
