import sharp from 'sharp';

const FORMATS_ACCEPTES = ['jpeg', 'png', 'webp'];
const PIXELS_MAX = 60_000_000; // Couvre les photos de téléphone de 50 Mpx.
const COTE_MAX = 1600;
const QUALITE = 80;

// Seuls les décodeurs utiles restent actifs : SVG, GIF, TIFF, etc. ne sont jamais lus.
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({
  operation: ['VipsForeignLoadJpeg', 'VipsForeignLoadPng', 'VipsForeignLoadWebp'],
});

export class ImageRefusee extends Error {
  constructor(statusCode, message, options) {
    super(message, options);
    this.statusCode = statusCode;
  }
}

/** Valide une image d'après son contenu et la convertit en WebP, sans ses métadonnées. */
export async function convertirEnWebp(original) {
  const options = { limitInputPixels: PIXELS_MAX };

  let infos;
  try {
    infos = await sharp(original, options).metadata();
  } catch (cause) {
    if (/pixel limit/.test(cause.message)) throw tropDePixels(cause);
    throw formatRefuse(cause);
  }
  if (!FORMATS_ACCEPTES.includes(infos.format)) throw formatRefuse();
  if (infos.width * infos.height > PIXELS_MAX) throw tropDePixels();
  if (infos.pages > 1) throw new ImageRefusee(415, 'Les images animées ne sont pas prises en charge.');

  try {
    const { data, info } = await sharp(original, options)
      .autoOrient()
      .resize({ width: COTE_MAX, height: COTE_MAX, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: QUALITE })
      .toBuffer({ resolveWithObject: true });
    return { webp: data, largeur: info.width, hauteur: info.height, format: infos.format };
  } catch (cause) {
    throw new ImageRefusee(422, 'Cette image est endommagée et ne peut pas être convertie.', { cause });
  }
}

function formatRefuse(cause) {
  return new ImageRefusee(415, 'Format non pris en charge. Envoyez une image JPEG, PNG ou WebP.', { cause });
}

function tropDePixels(cause) {
  return new ImageRefusee(413, `Cette image dépasse ${PIXELS_MAX / 1e6} millions de pixels.`, { cause });
}
