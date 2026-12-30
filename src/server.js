import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { convertirEnWebp, ImageRefusee } from './convert.js';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TAILLE_MAX_MO = 10;

export async function creerServeur({ stockage, logger = false }) {
  const app = Fastify({ logger });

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
    if (erreur.statusCode >= 400 && erreur.statusCode < 500) {
      return reponse.code(erreur.statusCode).send({ erreur: 'Requête invalide.' });
    }
    requete.log.error({ err: erreur });
    return reponse.code(500).send({ erreur: "L'image n'a pas pu être enregistrée. Réessayez." });
  });

  app.get('/', (_requete, reponse) =>
    reponse.sendFile('index.html', RACINE, { immutable: false, maxAge: 0 }),
  );

  app.post('/images', async (requete, reponse) => {
    const fichier = await requete.file();
    const original = await fichier?.toBuffer();
    if (!original?.length) throw new ImageRefusee(400, 'Choisissez une image à envoyer.');

    const { webp, largeur, hauteur, format } = await convertirEnWebp(original);
    const { id, nom } = await stockage.enregistrer({ original, format, webp });

    const url = `/images/${nom}`;
    return reponse
      .code(201)
      .header('Location', url)
      .send({ id, url, largeur, hauteur, octets: webp.length, octetsOriginal: original.length });
  });

  return app;
}
