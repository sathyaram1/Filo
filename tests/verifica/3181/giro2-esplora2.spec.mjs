// Verifica #3181, giro 2: esplorazione dei tasti scritti in un campo dentro un riquadro di Filo (radice chiusa).

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, clicca, statoDi } from '../../helpers/riquadri.mjs';

const gesti = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = {};
  for (const ora of Object.values(s.ore || {})) {
    if (!ora || !ora.tempi) continue;
    for (const [k, n] of Object.entries(ora.tempi.gesti || {})) out[k] = (out[k] || 0) + n;
  }
  return out;
});
const tasti = (m) => Object.entries(m).filter(([k]) => k.includes(':tasto:')).reduce((a, [, n]) => a + n, 0);

test('riquadro sopra un sito: trenta lettere nel testo della segnalazione', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const sito = await openTab(testServer.html('<title>T</title><p id="p" style="height:300px">testo</p>'));
  await sito.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  await nelMondoDiFilo(app, sito, () => { globalThis.SN_FEEDBACK_UI.open({ testo: '' }); });
  await new Promise((r) => setTimeout(r, 2500));
  const dove = await clicca(app, sito, '.sn-fb-text');
  await new Promise((r) => setTimeout(r, 2500));
  const prima = await gesti(app);
  await dove.keyboard.type('trenta lettere scritte di fila');
  await new Promise((r) => setTimeout(r, 5000));
  const dopo = await gesti(app);
  const nuove = Object.fromEntries(Object.entries(dopo).map(([k, n]) => [k, n - (prima[k] || 0)]).filter(([, n]) => n));
  console.log('strato', JSON.stringify(nuove));
  console.log('strato tutti', JSON.stringify(dopo));
  console.log('valore', JSON.stringify(await statoDi(app, sito, '.sn-fb-text')));
  expect(tasti(dopo) - tasti(prima)).toBeLessThanOrEqual(5);
});

test('riquadro in una pagina di Filo: trenta lettere nel testo della segnalazione', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const storia = await openTab('filo://history/');
  await storia.waitForLoadState('load');
  await nelMondoDiFilo(app, storia, () => { globalThis.SN_FEEDBACK_UI.open({ testo: '' }); });
  await new Promise((r) => setTimeout(r, 2500));
  const dove = await clicca(app, storia, '.sn-fb-text');
  await new Promise((r) => setTimeout(r, 2500));
  const prima = await gesti(app);
  await dove.keyboard.type('trenta lettere scritte di fila');
  await new Promise((r) => setTimeout(r, 5000));
  const dopo = await gesti(app);
  const nuove = Object.fromEntries(Object.entries(dopo).map(([k, n]) => [k, n - (prima[k] || 0)]).filter(([, n]) => n));
  console.log('pagina', JSON.stringify(nuove));
  expect(tasti(dopo) - tasti(prima)).toBeLessThanOrEqual(5);
});
