// Giro 7, rilievo 1: nelle pagine di Filo i moduli che il preload chiede con require girano dentro l'involucro di
// Electron, e le funzioni registrate risultano 155 caratteri più avanti: nella mappa stanno su righe non loro.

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

test('r1: il tasto destro su una pagina di Filo si registra', async ({ openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab('filo://newtab/');
  await page.locator('body').click({ button: 'right', position: { x: 20, y: 20 } });
  // Le pagine si leggono ogni secondo, e scrivono alla chiusura: la mappa la guarda il caso dopo.
  await page.waitForTimeout(3000);
});

test('r1: nella mappa quella funzione sta sulle sue righe', () => {
  const regs = readdirSync(REG).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(readFileSync(join(REG, n), 'utf8')));
  expect(regs.some((r) => r.processo === 'pagine'), 'le pagine hanno scritto').toBe(true);
  const sorgente = (rel) => { try { return readFileSync(join(ROOT, rel), 'utf8'); } catch (_) { return null; } };
  const mappa = costruisciMappa({ registrazioni: unisciRegistrazioni(regs, ROOT), sorgente, root: ROOT });
  const rel = 'src/content/content.js';
  // La funzione che apre il menu sulle sole pagine di Filo.
  const inizio = sorgente(rel).split('\n').findIndex((l) => l.includes('const alMenuDiFilo = (e) => {')) + 1;
  expect(inizio, 'la funzione del menu c\'è ancora').toBeGreaterThan(0);
  expect(mappa.file[rel].funzioni.map(([da]) => da)).toContain(inizio);
});
