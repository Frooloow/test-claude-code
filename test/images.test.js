import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import sharp from 'sharp';
import { creerServeur } from '../src/server.js';
import { creerStockageDisque } from '../src/storage.js';

const MOT_DE_PASSE = 'motdepasse-de-test';
let racine, app, base, cookie;

before(async () => {
  racine = await mkdtemp(path.join(tmpdir(), 'images-'));
  app = await creerServeur({ stockage: await creerStockageDisque(racine), motDePasse: MOT_DE_PASSE });
  base = await app.listen({ port: 0, host: '127.0.0.1' });
  const connexion = await fetch(`${base}/connexion`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ motDePasse: MOT_DE_PASSE }),
  });
  cookie = connexion.headers.get('set-cookie').split(';')[0];
});
after(async () => {
  await app.close();
  await rm(racine, { recursive: true, force: true });
});
beforeEach(async () => {
  for (const dossier of ['images', 'originaux'])
    for (const nom of await readdir(path.join(racine, dossier))) await rm(path.join(racine, dossier, nom));
});

const image = (width, height, channels = 3) =>
  sharp({ create: { width, height, channels, background: { r: 200, g: 80, b: 40, alpha: 0.5 } } });

async function envoyer(contenu, nom = 'photo.jpg', recette = 'ratatouille') {
  const formulaire = new FormData();
  if (contenu) formulaire.append('image', new Blob([contenu]), nom);
  else formulaire.append('autre', 'texte');
  const reponse = await fetch(`${base}/recettes/${recette}/image`, {
    method: 'PUT',
    headers: { cookie },
    body: formulaire,
  });
  return { status: reponse.status, corps: await reponse.json() };
}

async function verifierRefus(contenu, status, message) {
  const reponse = await envoyer(contenu);
  assert.equal(reponse.status, status, JSON.stringify(reponse.corps));
  assert.match(reponse.corps.erreur, message);
  assert.deepEqual(await readdir(path.join(racine, 'images')), []);
  assert.deepEqual(await readdir(path.join(racine, 'originaux')), []);
}

test('convertit un JPEG : orientation appliquée, taille réduite, EXIF retiré', async () => {
  const original = await image(3000, 2000).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const { status, corps } = await envoyer(original);
  assert.equal(status, 201);
  assert.deepEqual([corps.largeur, corps.hauteur], [1067, 1600]);

  const reponse = await fetch(base + corps.url);
  assert.equal(reponse.headers.get('content-type'), 'image/webp');
  assert.equal(reponse.headers.get('x-content-type-options'), 'nosniff');
  assert.match(reponse.headers.get('cache-control'), /immutable/);
  const infos = await sharp(Buffer.from(await reponse.arrayBuffer())).metadata();
  assert.equal(infos.format, 'webp');
  assert.equal(infos.exif, undefined);

  assert.deepEqual(await readFile(path.join(racine, 'originaux', `${corps.id}.jpeg`)), original);
});

test("n'agrandit pas une petite image et garde la transparence", async () => {
  const { status, corps } = await envoyer(await image(100, 50, 4).png().toBuffer(), 'logo.png');
  assert.equal(status, 201);
  assert.deepEqual([corps.largeur, corps.hauteur], [100, 50]);
  const infos = await sharp(await readFile(path.join(racine, 'images', `${corps.id}.webp`))).metadata();
  assert.equal(infos.hasAlpha, true);
});

test('accepte un WebP et ignore le nom fourni', async () => {
  const { status, corps } = await envoyer(await image(10, 10).webp().toBuffer(), '../../pirate.html');
  assert.equal(status, 201);
  assert.match(corps.url, /^\/images\/[0-9a-f-]{36}\.webp$/);
});

test("ne diffuse pas l'original", async () => {
  const { corps } = await envoyer(await image(10, 10).jpeg().toBuffer());
  for (const chemin of [`/originaux/${corps.id}.jpeg`, `/images/..%2foriginaux%2f${corps.id}.jpeg`, `/images/${corps.id}.jpeg`]) {
    const reponse = await fetch(base + chemin);
    assert.ok(reponse.status >= 400, `${chemin} : ${reponse.status}`);
  }
});

test('refuse un faux fichier image', () => verifierRefus(Buffer.from('<script>alert(1)</script>'), 415, /Format/));
test('refuse un SVG', () =>
  verifierRefus(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), 415, /Format/));
test('refuse un GIF', () =>
  verifierRefus(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'), 415, /Format/));
test('refuse un WebP animé', async () => {
  const pixels = Buffer.concat([Buffer.alloc(300, 0), Buffer.alloc(300, 255)]);
  const anime = await sharp(pixels, { raw: { width: 10, height: 20, channels: 3, pageHeight: 10 } })
    .webp({ loop: 0, delay: [100, 100] })
    .toBuffer();
  await verifierRefus(anime, 415, /animées/);
});
test('refuse une image tronquée', async () => {
  const entiere = await sharp({
    create: { width: 400, height: 400, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 30 } },
  }).jpeg().toBuffer();
  await verifierRefus(entiere.subarray(0, entiere.length / 2), 422, /endommagée/);
});
test('refuse trop de pixels', async () =>
  verifierRefus(await image(8000, 8000).png().toBuffer(), 413, /60 millions/));
test('refuse un fichier de plus de 10 Mo', () => verifierRefus(Buffer.alloc(10 * 1024 * 1024 + 1), 413, /10 Mo/));
test('refuse un envoi sans fichier ou vide', async () => {
  await verifierRefus(null, 400, /Choisissez/);
  await verifierRefus(Buffer.alloc(0), 400, /Choisissez/);
});

test('ne laisse rien sur le disque si le WebP ne peut pas être écrit', async () => {
  const racinePanne = await mkdtemp(path.join(tmpdir(), 'panne-'));
  try {
    const stockage = await creerStockageDisque(racinePanne);
    await rm(stockage.dossierImages, { recursive: true });
    await assert.rejects(stockage.enregistrer({ recette: 'ratatouille', original: Buffer.from('a'), format: 'jpeg', webp: Buffer.from('b') }));
    assert.deepEqual(await readdir(path.join(racinePanne, 'originaux')), []);
    assert.deepEqual(stockage.imagesDesRecettes(), {});
  } finally {
    await rm(racinePanne, { recursive: true, force: true });
  }
});

test('rattache la photo à sa recette, la remplace et la retrouve après un redémarrage', async () => {
  const lire = async () => (await fetch(`${base}/recettes/images`)).json();
  await envoyer(await image(10, 10).png().toBuffer(), 'a.png', 'quiche-lorraine');
  const { corps } = await envoyer(await image(30, 20).png().toBuffer(), 'b.png', 'quiche-lorraine');
  assert.deepEqual((await lire())['quiche-lorraine'], { url: corps.url, largeur: 30, hauteur: 20 });

  const relu = await creerStockageDisque(racine);
  assert.equal(relu.imagesDesRecettes()['quiche-lorraine'].nom, `${corps.id}.webp`);
});

test('garde toutes les photos envoyées en même temps', async () => {
  const recettes = ['ratatouille', 'poulet-roti-au-citron', 'curry-de-pois-chiches', 'quiche-lorraine', 'risotto-aux-champignons'];
  const contenu = await image(10, 10).png().toBuffer();
  const reponses = await Promise.all(recettes.map((recette) => envoyer(contenu, 'a.png', recette)));
  const relu = (await creerStockageDisque(racine)).imagesDesRecettes();
  reponses.forEach(({ corps }, i) => assert.equal(relu[recettes[i]].nom, `${corps.id}.webp`));
});

test('refuse une recette inconnue', async () => {
  const { status, corps } = await envoyer(await image(10, 10).png().toBuffer(), 'a.png', 'pizza');
  assert.equal(status, 404);
  assert.match(corps.erreur, /recette/);
  assert.deepEqual(await readdir(path.join(racine, 'images')), []);
});

test('sert la page, sans exposer les autres fichiers du projet', async () => {
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Mes recettes/);
  assert.doesNotMatch(page.headers.get('cache-control'), /immutable/);
  assert.equal((await fetch(`${base}/package.json`)).status, 404);
});
