// Giro 7, rilievo 2: un riquadro di un altro sito gira in un processo suo, e la registrazione segue solo la pagina: le
// funzioni che girano lì dentro non entrano nella mappa.

import { createServer } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { accendiCopertura } from '../../../scripts/lib/copertura-prove.mjs';
import { costruisciMappa, unisciRegistrazioni } from '../../../scripts/lib/mappaProve.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
if (!process.env.FILO_COPERTURA) process.env.FILO_COPERTURA = cartellaTemporanea('filo-mappa-reg-');
const REG = resolve(process.env.FILO_COPERTURA);
accendiCopertura(createRequire(import.meta.url)('../../../src/main/copertura.js'));

test('r2: una pagina con dentro il riquadro di un altro sito si registra', async ({ openTab }) => {
  test.setTimeout(90_000);
  const server = createServer((req, res) => {
    const porta = server.address().port;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url === '/dentro' ? '<p>un contenuto incorporato</p>'
      : `<p>articolo</p><iframe width="420" height="300" src="http://b.localhost:${porta}/dentro"></iframe>`);
  });
  await new Promise((r) => server.listen(0, r));
  try {
    const page = await openTab(`http://a.localhost:${server.address().port}/`);
    await expect(page.frameLocator('iframe').locator('p')).toBeVisible();
    // Il riquadro si guarda dopo una pausa di due secondi e mezzo, due volte.
    await page.waitForTimeout(8000);
  } finally { server.close(); }
});

test('r2: la mappa conosce la funzione che guarda il contenuto del riquadro', () => {
  const regs = readdirSync(REG).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(readFileSync(join(REG, n), 'utf8')));
  const sorgente = (rel) => { try { return readFileSync(join(ROOT, rel), 'utf8'); } catch (_) { return null; } };
  const mappa = costruisciMappa({ registrazioni: unisciRegistrazioni(regs, ROOT), sorgente, root: ROOT });
  const rel = 'src/content/riquadroRotto.js';
  const inizio = sorgente(rel).split('\n').findIndex((l) => l.includes('function osserva() {')) + 1;
  expect(inizio, 'la funzione c\'è ancora').toBeGreaterThan(0);
  expect(mappa.file[rel].funzioni.map(([da]) => da)).toContain(inizio);
});
