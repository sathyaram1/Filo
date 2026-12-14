// Verifica #3181, giro 1, rilievo 1: un tasto scritto in un campo di Filo non deve far uscire quanto è lungo quello
// che si scrive (una chiave, una ricerca della home): le promesse dei contatori lo escludono.

import { test, expect } from '../../fixtures/electron.mjs';

const gesti = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = {};
  for (const ora of Object.values(s.ore || {})) {
    if (!ora || !ora.tempi) continue;
    for (const [k, n] of Object.entries(ora.tempi.gesti || {})) out[k] = (out[k] || 0) + n;
  }
  return out;
});
const tasti = (mappa, pagina) => Object.entries(mappa).filter(([k]) => k.startsWith(`${pagina}.`) && k.includes(':tasto:')).reduce((a, [, n]) => a + n, 0);

test('r1 una chiave scritta nel campo a pallini delle Impostazioni non lascia tasti contati', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const pag = await openTab('filo://options/options.html');
  await pag.waitForSelector('#apiKey', { state: 'attached' });
  await pag.evaluate(() => { const c = document.getElementById('apiKey'); c.scrollIntoView(); c.focus(); });
  await new Promise((r) => setTimeout(r, 2500));
  const prima = tasti(await gesti(app), 'options');
  await pag.keyboard.type('sk-or-v1-abcdef123456');
  await new Promise((r) => setTimeout(r, 4000));
  expect(tasti(await gesti(app), 'options') - prima, 'la lunghezza della chiave non si legge dai tasti contati').toBe(0);
});

test('r1 trenta lettere scritte di fila nel campo della home non diventano trenta tasti contati', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await openTab('filo://newtab/');
  await home.locator('#input').click();
  await new Promise((r) => setTimeout(r, 2500));
  const prima = tasti(await gesti(app), 'newtab');
  await home.keyboard.type('trenta lettere scritte di fila');
  await new Promise((r) => setTimeout(r, 4000));
  expect(tasti(await gesti(app), 'newtab') - prima, 'il conto dei tasti non dice quanto è lungo il testo').toBeLessThanOrEqual(5);
});
