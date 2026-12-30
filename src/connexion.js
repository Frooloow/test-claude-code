import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import fastifyCookie from '@fastify/cookie';
import fastifyRateLimit from '@fastify/rate-limit';

export const LONGUEUR_MIN = 12;
const COOKIE = 'session';
const DUREE_S = 30 * 24 * 60 * 60;
const ESSAIS_MAX = 10;

const empreinte = (texte) => createHash('sha256').update(texte).digest();

/**
 * Ajoute les routes `/connexion` et renvoie le contrôle à placer sur les routes protégées.
 * Sans mot de passe configuré, ce contrôle refuse tout.
 */
export async function ajouterConnexion(app, motDePasse) {
  if (motDePasse && motDePasse.length < LONGUEUR_MIN) {
    throw new Error(`MOT_DE_PASSE doit contenir au moins ${LONGUEUR_MIN} caractères.`);
  }
  const attendu = motDePasse ? empreinte(motDePasse) : null;
  /** Jeton de session → date d'expiration. En mémoire : un redémarrage déconnecte tout le monde. */
  const sessions = new Map();

  await app.register(fastifyCookie);
  await app.register(fastifyRateLimit, { global: false });

  const estConnecte = (requete) => sessions.get(requete.cookies[COOKIE]) > Date.now();
  const optionsCookie = { path: '/', httpOnly: true, sameSite: 'strict', secure: 'auto' };
  const erreurNonConfiguree = {
    erreur: "L'envoi de photos est désactivé : aucun mot de passe n'est configuré sur le serveur.",
  };

  app.get('/connexion', (requete, reponse) =>
    reponse.header('Cache-Control', 'no-store').send({ active: attendu !== null, connecte: estConnecte(requete) }),
  );

  app.post(
    '/connexion',
    {
      bodyLimit: 4096,
      config: { rateLimit: { max: ESSAIS_MAX, timeWindow: '15 minutes' } },
      schema: {
        body: { type: 'object', required: ['motDePasse'], properties: { motDePasse: { type: 'string' } } },
      },
    },
    (requete, reponse) => {
      if (!attendu) return reponse.code(503).send(erreurNonConfiguree);
      // Comparer des empreintes, de même longueur, en temps constant.
      if (!timingSafeEqual(empreinte(requete.body.motDePasse), attendu)) {
        requete.log.warn('mot de passe refusé');
        return reponse.code(401).send({ erreur: 'Mot de passe incorrect.' });
      }
      const maintenant = Date.now();
      for (const [jeton, expiration] of sessions) if (expiration <= maintenant) sessions.delete(jeton);
      const jeton = randomBytes(32).toString('base64url');
      sessions.set(jeton, maintenant + DUREE_S * 1000);
      return reponse.setCookie(COOKIE, jeton, { ...optionsCookie, maxAge: DUREE_S }).code(204).send();
    },
  );

  app.delete('/connexion', (requete, reponse) => {
    sessions.delete(requete.cookies[COOKIE]);
    return reponse.clearCookie(COOKIE, optionsCookie).code(204).send();
  });

  return async function exigerConnexion(requete, reponse) {
    if (!attendu) return reponse.code(503).send(erreurNonConfiguree);
    if (!estConnecte(requete)) return reponse.code(401).send({ erreur: 'Connectez-vous pour envoyer une photo.' });
  };
}
