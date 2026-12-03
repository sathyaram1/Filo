// #2781.2 giro 1 — un'app che l'utente ha messo in fondo alla griglia, dopo dei posti vuoti, non si sposta perché
// il computer non dice il Bluetooth o la batteria: a sparire senza buco è la voce, non il resto della griglia.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

const FISSO = { batteria: null, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: null, volume: { livello: 40, muto: false } };
// Ieri: Impostazioni portata nell'ultimo posto prima del «+».
const SALVATA_IERI = {
  versione: 2, destra: ['editor', 'mazzi', 'suggerimenti', 'rapide'], tolte: [], riposti: [], sinistra: [], nascoste: [],
  griglia: ['cerca', 'perDopo', 'scaricamenti', 'cronologia', 'bacheca', null, 'profilo', 'ora',
    'rete', 'bluetooth', 'volume', 'batteria', null, null, null, null, null, null, null, 'impostazioni'],
};
const cella = (page, id) => page.locator(`#altro .dash-altro-griglia.vista > .dash-altro-cella:has(> [data-id="${id}"])`);
const posti = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella]')]
  .map((c) => { const a = c.querySelector(':scope > [data-id]'); return a ? a.dataset.id : null; }));

test('r1 su un computer fisso l\'app messa nell\'ultimo posto resta nell\'ultimo posto, e fra rete e volume non c\'è un buco', async ({ app }) => {
  test.setTimeout(90_000);
  await app.evaluate(async (_, { l, salvata }) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
    await chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]: salvata });
  }, { l: FISSO, salvata: SALVATA_IERI });
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(cella(page, 'volume')).toHaveCount(1, { timeout: 15_000 });
  await expect.poll(async () => (await posti(page)).slice(7, 10), { timeout: 10_000 }).toEqual(['ora', 'rete', 'volume']);
  await page.screenshot({ path: join(SHOTS, '2781-2-giro1-app-in-fondo.png') });
  const p = await posti(page);
  expect(p.indexOf('impostazioni')).toBe(19);
});
