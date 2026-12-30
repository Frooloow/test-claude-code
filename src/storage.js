import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Stockage sur disque. Pour passer à S3 ou R2, fournir un objet avec la même
 * méthode `enregistrer` et adapter la diffusion de `/images/` dans server.js.
 */
export async function creerStockageDisque(racine) {
  const dossierImages = path.resolve(racine, 'images'); // Public
  const dossierOriginaux = path.resolve(racine, 'originaux'); // Privé : garde l'EXIF, dont le GPS
  await mkdir(dossierImages, { recursive: true });
  await mkdir(dossierOriginaux, { recursive: true });

  return {
    dossierImages,

    async enregistrer({ original, format, webp }) {
      const id = randomUUID();
      const cheminOriginal = path.join(dossierOriginaux, `${id}.${format}`);
      const cheminWebp = path.join(dossierImages, `${id}.webp`);
      try {
        await writeFile(cheminOriginal, original, { flag: 'wx', mode: 0o600 });
        await writeFile(cheminWebp, webp, { flag: 'wx' });
      } catch (erreur) {
        // Ne pas laisser une image à moitié enregistrée.
        await Promise.allSettled([rm(cheminOriginal, { force: true }), rm(cheminWebp, { force: true })]);
        throw erreur;
      }
      return { id, nom: `${id}.webp` };
    },
  };
}
