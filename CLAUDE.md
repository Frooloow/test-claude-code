# Page de recettes

Une page statique de recettes (filtre végétarien, thème clair/sombre) et un petit serveur Fastify qui reçoit les photos et les convertit en WebP. API, stockage et variables d'environnement : voir `README.md`.

Tout est en français : interface, messages d'erreur, noms dans le code, commentaires, commits.

## Commandes

- `npm ci` puis `npm start` : http://127.0.0.1:3000
- `npm test` : tests `node:test`. Il n'y a pas de CI : les lancer avant chaque commit.

## Où se trouve quoi

- `index.html` : toute la page, CSS et JS intégrés, sans framework ni étape de build.
- `src/convert.js` : contrôle et conversion des images (`sharp`). Lève `ImageRefusee(statusCode, message)`.
- `src/storage.js` : écriture sur disque. Seul fichier à remplacer pour changer de stockage.
- `src/connexion.js` : mot de passe unique, sessions en mémoire, limite d'essais.
- `src/server.js` : routes et traduction des erreurs. `src/index.js` : démarrage.

## À respecter

- Les recettes ne sont définies que dans `index.html`. `recetteExiste()` les y retrouve avec une expression régulière : garder exactement `<li class="recette" id="…"`.
- Ne jamais changer l'`id` d'une recette : il la relie à sa photo dans `data/recettes.json`.
- Couleurs : passer par les variables CSS, définies pour les deux thèmes. Vérifier le contraste en clair et en sombre (4,5:1 minimum pour le texte).
- La page doit rester lisible ouverte directement en `file://`, sans serveur ; seules les photos manquent alors.
- Ne jamais diffuser `data/originaux/` : ces fichiers gardent leurs métadonnées, position GPS comprise.
- Toute route qui modifie des données doit avoir `onRequest: exigerConnexion`.
- Le mot de passe vient de `MOT_DE_PASSE` (`.env`, non versionné). Ne jamais l'écrire dans le code ni dans les journaux.
- Seuls JPEG, PNG et WebP sont acceptés ; les autres décodeurs de `sharp` sont bloqués volontairement.
- `data/` n'est pas versionné.

## Limites connues

- Un seul mot de passe, sans comptes. Le serveur ne gère pas HTTPS : placer un proxy devant avant de l'exposer (`HOST`).
- Une seule photo par recette ; les photos remplacées restent sur le disque.
- Le stockage exige un disque persistant : Vercel et Netlify ne conviennent pas.
