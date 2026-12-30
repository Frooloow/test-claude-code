import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { ajouterConnexion } from './connexion.js';
import { convertirEnWebp, ImageRefusee } from './convert.js';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TAILLE_MAX_MO = 10;

const urlImage = (nom) => `/images/${nom}`;

/** Les recettes sont définies dans la page : leur identifiant est lu là, sans liste à tenir à jour. */
async function recetteExiste(recette) {
  const page = await readFile(path.join(RACINE, 'index.html'), 'utf8');
  return [...page.matchAll(/<li class="recette" id="([^"]+)"/g)].some(([, id]) => id === recette);
}

export async function creerServeur({ stockage, motDePasse, logger = false }) {
  // Derrière un proxy local (HTTPS), retrouver l'adresse et le protocole du visiteur.
  const app = Fastify({ logger, trustProxy: 'loopback' });

  await app.register(fastifyMultipart, {
    limits: { fileSize: TAILLE_MAX_MO * 1024 * 1024, files: 1 },
  });
  await app.register(fastifyStatic, {
    root: stockage.dossierImages,
    prefix: '/images/',
    index: false,
    // Les noms sont uniques : une image ne change jamais.
    immutable: true,
    maxAge: '1y',
  });

  app.addHook('onSend', async (_requete, reponse) => {
    reponse.header('X-Content-Type-Options', 'nosniff');
  });

  app.setErrorHandler((erreur, requete, reponse) => {
    if (erreur instanceof ImageRefusee) {
      requete.log.info({ err: erreur }, 'image refusée');
      return reponse.code(erreur.statusCode).send({ erreur: erreur.message });
    }
    if (erreur.code === 'FST_REQ_FILE_TOO_LARGE') {
      return reponse.code(413).send({ erreur: `Ce fichier dépasse ${TAILLE_MAX_MO} Mo.` });
    }
    if (erreur.statusCode === 429) {
      return reponse.code(429).send({ erreur: "Trop d'essais. Réessayez dans 15 minutes." });
    }
    if (erreur.statusCode >= 400 && erreur.statusCode < 500) {
      return reponse.code(erreur.statusCode).send({ erreur: 'Requête invalide.' });
    }
    requete.log.error({ err: erreur });
    return reponse.code(500).send({ erreur: "L'image n'a pas pu être enregistrée. Réessayez." });
  });

  const exigerConnexion = await ajouterConnexion(app, motDePasse);

  app.get('/', (_requete, reponse) =>
    reponse.sendFile('index.html', RACINE, { immutable: false, maxAge: 0 }),
  );

  app.get('/recettes/images', (_requete, reponse) => {
    const images = Object.entries(stockage.imagesDesRecettes()).map(([recette, { nom, largeur, hauteur }]) => [
      recette,
      { url: urlImage(nom), largeur, hauteur },
    ]);
    return reponse.header('Cache-Control', 'no-store').send(Object.fromEntries(images));
  });

  // Contrôle fait avant de lire le fichier envoyé.
  app.put('/recettes/:recette/image', { onRequest: exigerConnexion }, async (requete, reponse) => {
    const { recette } = requete.params;
    const fichier = await requete.file();
    const original = await fichier?.toBuffer();
    if (!original?.length) throw new ImageRefusee(400, 'Choisissez une image à envoyer.');
    if (!(await recetteExiste(recette))) throw new ImageRefusee(404, "Cette recette n'existe pas.");

    const { webp, largeur, hauteur, format } = await convertirEnWebp(original);
    const { id, nom } = await stockage.enregistrer({ recette, original, format, webp, largeur, hauteur });

    const url = urlImage(nom);
    return reponse
      .code(201)
      .header('Location', url)
      .send({ id, url, largeur, hauteur, octets: webp.length, octetsOriginal: original.length });
  });

  return app;
}
