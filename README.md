# test-claude-code

Page de recettes, avec des photos téléversées et converties en WebP.

## Démarrer

Node.js 20.12 ou plus est requis.

```sh
npm ci
cp .env.example .env   # puis y choisir votre mot de passe
npm start   # http://127.0.0.1:3000
npm test
```

| Variable | Défaut | Rôle |
|---|---|---|
| `MOT_DE_PASSE` | aucun | Mot de passe demandé pour envoyer des photos, 12 caractères minimum. Sans lui, l'envoi est désactivé |
| `PORT` | `3000` | Port d'écoute |
| `HOST` | `127.0.0.1` | Adresse d'écoute |
| `DATA_DIR` | `data` | Dossier de stockage |

Ces variables se définissent dans `.env` (jamais versionné) ou dans l'environnement.

## Connexion

Tout le monde peut consulter les recettes ; seul l'envoi de photos demande le mot de passe. `POST /connexion` (`{"motDePasse": "…"}`) ouvre une session de 30 jours par cookie, `DELETE /connexion` la ferme et `GET /connexion` donne son état. Au-delà de 10 essais en 15 minutes depuis la même adresse, la connexion est refusée.

Les sessions sont gardées en mémoire : redémarrer le serveur, par exemple après un changement de mot de passe, déconnecte tout le monde.

## Téléversement

`PUT /recettes/{id}/image`, une fois connecté, reçoit un fichier JPEG, PNG ou WebP (10 Mo et 60 millions de pixels au maximum). L'image est réorientée, réduite à 1600 px et convertie en WebP, puis rattachée à la recette. `GET /recettes/images` renvoie la photo de chaque recette.

- `data/recettes.json` : la photo actuelle de chaque recette. Une photo remplacée reste sur le disque, mais n'est plus affichée.
- `data/images/` : les WebP, publics sous `/images/`.
- `data/originaux/` : les fichiers d'origine, jamais diffusés, car ils gardent leurs métadonnées (position GPS comprise).

**Ajouter une recette :** copiez un bloc `<li class="recette">` dans `index.html` et donnez-lui un `id` unique, en gardant `id` juste après `class`. Ne changez plus cet `id` ensuite : c'est lui qui relie la recette à sa photo.

**Avant toute mise en ligne :** servez l'application en HTTPS, sinon le mot de passe circule en clair. Un proxy HTTPS installé sur la même machine doit transmettre `X-Forwarded-For` et `X-Forwarded-Proto`.
