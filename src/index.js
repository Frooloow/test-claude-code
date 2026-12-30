import { creerServeur } from './server.js';
import { creerStockageDisque } from './storage.js';

const { PORT = '3000', HOST = '127.0.0.1', DATA_DIR = 'data' } = process.env;

const stockage = await creerStockageDisque(DATA_DIR);
const app = await creerServeur({ stockage, logger: true });
await app.listen({ port: Number(PORT), host: HOST });
