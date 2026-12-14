// Esplorazione del giro 1 di #3181: il gesto che porta via la pagina.

import { test } from '../../fixtures/electron.mjs';

const tempi = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = { gesti: {}, attese: {} };
  for (const ora of Object.values(s.ore || {})) {
    if (!ora || !ora.tempi) continue;
    for (const c of ['gesti', 'attese']) for (const [k, n] of Object.entries(ora.tempi[c] || {})) out[c][k] = (out[c][k] || 0) + n;
  }
  return out;
});

test('invio di /editor dalla home', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const home = await openTab('filo://newtab/');
  await home.locator('#input').click();
  await new Promise((r) => setTimeout(r, 3000));
  const prima = await tempi(app);
  await home.keyboard.type('/editor');
  await new Promise((r) => setTimeout(r, 3000));
  const mezzo = await tempi(app);
  await home.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 5000));
  const dopo = await tempi(app);
  const urls = app.windows().map((w) => { try { return w.url(); } catch (_) { return ''; } }).filter((u) => u.startsWith('filo://') && !u.startsWith('filo://shell'));
  console.log('INVIO URLS', JSON.stringify(urls));
  console.log('INVIO prima', JSON.stringify(prima.gesti));
  console.log('INVIO mezzo', JSON.stringify(mezzo.gesti));
  console.log('INVIO dopo', JSON.stringify(dopo.gesti), JSON.stringify(dopo.attese));
});
