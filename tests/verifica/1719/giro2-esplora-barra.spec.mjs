// Verifica #1719 giro 2: esplorazione, l'icona «Salva per dopo» della barra premuta tre volte di fila.

import { test, expect } from '../../fixtures/electron.mjs';
import { mettiNellaBarra, premiNellaBarra } from '../../helpers/barra.mjs';

const salvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));
const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  return tm.tabs.map((t) => t.url);
});

test('barra: tre pressioni di fila su tre schede', async ({ app, openTab, testServer }) => {
  await mettiNellaBarra(app, ['saveForLater'], 'bar');
  const indirizzi = ['Uno', 'Due', 'Tre'].map((t) => testServer.html(`<!doctype html><html><head><title>${t}</title></head><body style="margin:0;height:100vh"><h1>${t}</h1></body></html>`));
  for (const u of indirizzi) {
    const p = await openTab(u);
    await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  }
  const t0 = Date.now();
  const tempi = [];
  for (let i = 0; i < 3; i += 1) { await premiNellaBarra(app, 'saveForLater'); tempi.push(Date.now() - t0); }
  console.log('pressioni a', tempi.join(', '), 'ms');
  await new Promise((r) => setTimeout(r, 9000));
  console.log('salvate', JSON.stringify(await salvate(app)), 'schede', JSON.stringify(await schede(app)));
  expect((await salvate(app)).sort()).toEqual([...indirizzi].sort());
});
