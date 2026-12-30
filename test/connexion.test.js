import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import sharp from 'sharp';
import { creerServeur } from '../src/server.js';
import { creerStockageDisque } from '../src/storage.js';

const MOT_DE_PASSE = 'motdepasse-de-test';
let racine, stockage, app, photo;

beforeEach(async () => {
  racine = await mkdtemp(path.join(tmpdir(), 'connexion-'));
  stockage = await creerStockageDisque(racine);
  app = await creerServeur({ stockage, motDePasse: MOT_DE_PASSE });
  photo = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#888' } }).png().toBuffer();
});
afterEach(async () => {
  await app.close();
  await rm(racine, { recursive: true, force: true });
});

const connecter = (motDePasse = MOT_DE_PASSE, options = {}) =>
  app.inject({ method: 'POST', url: '/connexion', payload: { motDePasse }, ...options });

function envoyer(session, serveur = app) {
  const formulaire = new FormData();
  formulaire.append('image', new Blob([photo]), 'photo.png');
  return serveur.inject({
    method: 'PUT',
    url: '/recettes/ratatouille/image',
    payload: formulaire,
    cookies: session ? { session } : {},
  });
}

async function verifierRefus(session, status = 401, serveur = app) {
  const reponse = await envoyer(session, serveur);
  assert.equal(reponse.statusCode, status);
  assert.deepEqual(await readdir(path.join(racine, 'originaux')), []);
}

test("refuse l'envoi sans session ou avec une session inventée", async () => {
  await verifierRefus();
  await verifierRefus('invente');
});

test('le bon mot de passe ouvre une session, la déconnexion la ferme', async () => {
  const reponse = await connecter();
  assert.equal(reponse.statusCode, 204);
  const [cookie] = reponse.cookies;
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, 'Strict');

  const cookies = { session: cookie.value };
  assert.deepEqual((await app.inject({ url: '/connexion', cookies })).json(), { active: true, connecte: true });
  assert.equal((await envoyer(cookie.value)).statusCode, 201);

  await app.inject({ method: 'DELETE', url: '/connexion', cookies });
  assert.equal((await envoyer(cookie.value)).statusCode, 401);
});

test('la session expire au bout de 30 jours', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const session = (await connecter()).cookies[0].value;
  t.mock.timers.tick(30 * 24 * 60 * 60 * 1000);
  await verifierRefus(session);
});

test('refuse un mauvais mot de passe, sans ouvrir de session', async () => {
  for (const essai of ['', 'faux', `${MOT_DE_PASSE} `]) {
    const reponse = await connecter(essai);
    assert.equal(reponse.statusCode, 401);
    assert.deepEqual(reponse.cookies, []);
  }
  assert.equal((await app.inject({ method: 'POST', url: '/connexion', payload: {} })).statusCode, 400);
});

test("bloque après 10 essais, même avec le bon mot de passe, sans gêner les autres adresses", async () => {
  for (let i = 0; i < 10; i++) assert.equal((await connecter('faux')).statusCode, 401);
  const reponse = await connecter();
  assert.equal(reponse.statusCode, 429);
  assert.match(reponse.json().erreur, /Trop d'essais/);
  assert.equal((await connecter(MOT_DE_PASSE, { remoteAddress: '192.0.2.1' })).statusCode, 204);
});

test("un visiteur distant ne contourne pas la limite en inventant son adresse", async () => {
  const essai = (i) => connecter('faux', { remoteAddress: '192.0.2.1', headers: { 'x-forwarded-for': `198.51.100.${i}` } });
  for (let i = 0; i < 10; i++) assert.equal((await essai(i)).statusCode, 401);
  assert.equal((await essai(10)).statusCode, 429);
});

test('le cookie est réservé à HTTPS derrière un proxy HTTPS local', async () => {
  assert.equal((await connecter(MOT_DE_PASSE, { headers: { 'x-forwarded-proto': 'https' } })).cookies[0].secure, true);
});

test("sans mot de passe configuré, l'envoi est désactivé mais les recettes restent lisibles", async () => {
  const ferme = await creerServeur({ stockage });
  try {
    await verifierRefus('invente', 503, ferme);
    assert.equal((await ferme.inject({ method: 'POST', url: '/connexion', payload: { motDePasse: '' } })).statusCode, 503);
    assert.deepEqual((await ferme.inject('/connexion')).json(), { active: false, connecte: false });
    assert.equal((await ferme.inject('/')).statusCode, 200);
    assert.equal((await ferme.inject('/recettes/images')).statusCode, 200);
  } finally {
    await ferme.close();
  }
});

test('refuse de démarrer avec un mot de passe trop court', () =>
  assert.rejects(creerServeur({ stockage, motDePasse: 'court' }), /12 caractères/));
