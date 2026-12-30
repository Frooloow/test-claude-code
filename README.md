# test-claude-code

Page de recettes, avec téléversement d'images converties en WebP.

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

`POST /images` reçoit un fichier JPEG, PNG ou WebP (10 Mo et 60 millions de pixels au maximum). L'image est réorientée, réduite à 1600 px et convertie en WebP.

- `data/images/` : les WebP, publics sous `/images/`.
- `data/originaux/` : les fichiers d'origine, jamais diffusés, car ils gardent leurs métadonnées (position GPS comprise).

**Avant toute mise en ligne :** l'envoi n'est pas protégé. Ajoutez une authentification avant de changer `HOST`, sinon n'importe qui pourra téléverser des fichiers.
