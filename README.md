# test-claude-code

Page de recettes, avec des photos téléversées et converties en WebP.

## Démarrer

Node.js 20.9 ou plus est requis.

```sh
npm ci
npm start   # http://127.0.0.1:3000
npm test
```

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `3000` | Port d'écoute |
| `HOST` | `127.0.0.1` | Adresse d'écoute |
| `DATA_DIR` | `data` | Dossier de stockage |

## Téléversement

`PUT /recettes/{id}/image` reçoit un fichier JPEG, PNG ou WebP (10 Mo et 60 millions de pixels au maximum). L'image est réorientée, réduite à 1600 px et convertie en WebP, puis rattachée à la recette. `GET /recettes/images` renvoie la photo de chaque recette.

- `data/recettes.json` : la photo actuelle de chaque recette. Une photo remplacée reste sur le disque, mais n'est plus affichée.
- `data/images/` : les WebP, publics sous `/images/`.
- `data/originaux/` : les fichiers d'origine, jamais diffusés, car ils gardent leurs métadonnées (position GPS comprise).

**Ajouter une recette :** copiez un bloc `<li class="recette">` dans `index.html` et donnez-lui un `id` unique, en gardant `id` juste après `class`. Ne changez plus cet `id` ensuite : c'est lui qui relie la recette à sa photo.

**Avant toute mise en ligne :** l'envoi n'est pas protégé. Ajoutez une authentification avant de changer `HOST`, sinon n'importe qui pourra téléverser des fichiers.
