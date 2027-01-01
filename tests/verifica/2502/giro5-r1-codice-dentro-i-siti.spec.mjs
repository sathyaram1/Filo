// Giro 5, rilievo 1: il codice che Filo fa girare dentro un sito non entra nella mappa. Una prova che apre un sito vero
// e usa il suo menu e il suo correttore deve essere nominata per un cambio a quel codice.

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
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

test('r1: una prova che apre un sito è nominata per un cambio al codice che Filo fa girare nel sito', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await openTab(testServer.html('<!doctype html><html><body><p>Un sito qualunque.</p></body></html>'));
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
  // Il main scrive ogni cinque secondi, le pagine si leggono ogni secondo.
  await page.waitForTimeout(6500);

  const regs = readdirSync(REG).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(readFileSync(join(REG, n), 'utf8')));
  // Le pagine scrivono alla chiusura dell'app: qui basta il main, che conosce ogni pacchetto che consegna ai siti, o le
  // pagine se hanno già scritto. Per non dipendere da quando, l'app si chiude e si rilegge nel caso dopo.
  expect(regs.length).toBeGreaterThan(0);
});

test('r1: la mappa di quella prova conosce il codice dei siti', () => {
  const regs = readdirSync(REG).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(readFileSync(join(REG, n), 'utf8')));
  expect(regs.some((r) => r.processo === 'pagine'), 'le pagine hanno scritto').toBe(true);
  const sorgente = (rel) => { try { return readFileSync(join(ROOT, rel), 'utf8'); } catch (_) { return null; } };
  const mappa = costruisciMappa({ registrazioni: unisciRegistrazioni(regs, ROOT), sorgente, root: ROOT });
  const file = join(cartellaTemporanea('filo-mappa-'), 'mappa.json');
  writeFileSync(file, JSON.stringify(mappa));
  for (const rel of ['src/preload/page-preload.js', 'src/content/cookies.js', 'src/content/safebrowseLinks.js']) {
    const out = execFileSync(process.execPath, ['scripts/mappa-prove.mjs', '--mappa', file, rel], { cwd: ROOT, encoding: 'utf8' });
    expect.soft(out, rel).not.toContain('Nessuna prova li carica');
  }
});
