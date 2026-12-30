import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Stockage sur disque. Pour passer à S3 ou R2, fournir un objet avec les mêmes
 * méthodes et adapter la diffusion de `/images/` dans server.js.
 */
export async function creerStockageDisque(racine) {
  const dossierImages = path.resolve(racine, 'images'); // Public
  const dossierOriginaux = path.resolve(racine, 'originaux'); // Privé : garde l'EXIF, dont le GPS
  const fichierRecettes = path.resolve(racine, 'recettes.json'); // Image actuelle de chaque recette
  await mkdir(dossierImages, { recursive: true });
  await mkdir(dossierOriginaux, { recursive: true });

  let images = await lireImages(fichierRecettes);
  let derniereEcriture = Promise.resolve();

  // Une écriture à la fois, pour que deux envois simultanés ne s'écrasent pas.
  function rattacher(recette, image) {
    const ecriture = derniereEcriture.then(async () => {
      const suivantes = new Map(images).set(recette, image);
      const temporaire = `${fichierRecettes}.tmp`;
      await writeFile(temporaire, JSON.stringify(Object.fromEntries(suivantes), null, 2));
      await rename(temporaire, fichierRecettes);
      images = suivantes;
    });
    derniereEcriture = ecriture.catch(() => {});
    return ecriture;
  }

  return {
    dossierImages,

    /** Renvoie `{ [recette]: { nom, largeur, hauteur } }`. */
    imagesDesRecettes: () => Object.fromEntries(images),

    /** Une image remplacée reste sur le disque, mais n'est plus rattachée. */
    async enregistrer({ recette, original, format, webp, largeur, hauteur }) {
      const id = randomUUID();
      const nom = `${id}.webp`;
      const cheminOriginal = path.join(dossierOriginaux, `${id}.${format}`);
      const cheminWebp = path.join(dossierImages, nom);
      try {
        await writeFile(cheminOriginal, original, { flag: 'wx', mode: 0o600 });
        await writeFile(cheminWebp, webp, { flag: 'wx' });
        await rattacher(recette, { nom, largeur, hauteur });
      } catch (erreur) {
        // Ne pas laisser une image à moitié enregistrée.
        await Promise.allSettled([rm(cheminOriginal, { force: true }), rm(cheminWebp, { force: true })]);
        throw erreur;
      }
      return { id, nom };
    },
  };
}

async function lireImages(fichier) {
  let contenu;
  try {
    contenu = await readFile(fichier, 'utf8');
  } catch (erreur) {
    if (erreur.code === 'ENOENT') return new Map();
    throw erreur;
  }
  return new Map(Object.entries(JSON.parse(contenu)));
}
