// Verifica #3181, giro 1, rilievo 2: un link in una pagina di Filo che porta a un'altra pagina di Filo deve lasciare il
// suo clic e l'apertura della pagina d'arrivo, come le altre strade.

import { test, expect } from '../../fixtures/electron.mjs';

const tempi = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = { gesti: {}, attese: {} };
  for (const ora of Object.values(s.ore || {})) {
    if (!ora || !ora.tempi) continue;
    for (const c of ['gesti', 'attese']) for (const [k, n] of Object.entries(ora.tempi[c] || {})) out[c][k] = (out[c][k] || 0) + n;
  }
  return out;
});
const quante = (mappa, prefisso) => Object.entries(mappa).filter(([k]) => k.startsWith(prefisso)).reduce((a, [, n]) => a + n, 0);

test('r2 il link «Cosa esce, nel dettaglio» delle Preferenze lascia il suo clic e l’apertura della Trasparenza', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForSelector('#contatoriPrivacy', { state: 'attached' });
  await new Promise((r) => setTimeout(r, 2000));
  await pref.evaluate(() => document.getElementById('contatoriPrivacy').scrollIntoView());
  const prima = await tempi(app);
  await pref.locator('#contatoriPrivacy').click({ force: true });
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith('filo://transparency/'); } catch (_) { return false; } }), { timeout: 10_000 }).toBe(true);
  await new Promise((r) => setTimeout(r, 4000));
  const dopo = await tempi(app);
  expect(quante(dopo.gesti, 'preferences.') - quante(prima.gesti, 'preferences.'), 'il clic sul link').toBeGreaterThanOrEqual(1);
  expect(quante(dopo.attese, 'pagina:transparency:'), 'l’apertura della pagina d’arrivo, primo disegno e uso').toBe(2);
});
