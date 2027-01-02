// Giro 9 di #2825: a database cancellato l'elenco delle versioni ritirate si legge come «nessuna», e il ritiro non vale.
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';

const require = createRequire(import.meta.url);
const risposta = (testo) => async () => ({ status: 404, ok: false, json: async () => JSON.parse(testo), text: async () => testo });
const errore = (message) => JSON.stringify({ error: { code: 404, status: 'NOT_FOUND', message } });

test('r2 senza database le versioni ritirate non si sanno, non sono «nessuna»', async () => {
  const { leggiRitirate } = require('../../../src/main/ancoraRilascio.js');
  expect(await leggiRitirate(2000, risposta(errore('Document "x/config/versioniRitirate" not found.')))).toEqual([]);
  expect(await leggiRitirate(2000, risposta(errore('The database (default) does not exist for project filo-8b9cb')))).toBeNull();
});
