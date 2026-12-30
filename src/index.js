import { existsSync } from 'node:fs';
import { creerServeur } from './server.js';
import { creerStockageDisque } from './storage.js';

// Les variables déjà définies l'emportent sur le fichier.
if (existsSync('.env')) process.loadEnvFile('.env');

const { PORT = '3000', HOST = '127.0.0.1', DATA_DIR = 'data', MOT_DE_PASSE } = process.env;

const stockage = await creerStockageDisque(DATA_DIR);
const app = await creerServeur({ stockage, motDePasse: MOT_DE_PASSE, logger: true });
if (!MOT_DE_PASSE) app.log.warn("MOT_DE_PASSE n'est pas défini : l'envoi de photos est désactivé.");
await app.listen({ port: Number(PORT), host: HOST });
