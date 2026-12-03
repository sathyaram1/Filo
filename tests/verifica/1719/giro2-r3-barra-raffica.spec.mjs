// Verifica #1719 giro 2, rilievo 3: l'icona «Salva per dopo» della barra laterale, la stessa azione di Alt+S, premuta
// tre volte di fila salva solo la scheda davanti; le altre due restano aperte, senza nessun segno.

import { test, expect } from '../../fixtures/electron.mjs';
import { mettiNellaBarra, premiNellaBarra } from '../../helpers/barra.mjs';

const salvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));
const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  return tm.tabs.map((t) => t.url);
});

test('r3 l\'icona della barra premuta tre volte di fila salva e chiude tre schede, come Alt+S', async ({ app, openTab, testServer }) => {
  await mettiNellaBarra(app, ['saveForLater'], 'bar');
  const indirizzi = ['Uno', 'Due', 'Tre'].map((t) => testServer.html(`<!doctype html><html><head><title>${t}</title></head><body style="margin:0;height:100vh"><h1>${t}</h1></body></html>`));
  for (const u of indirizzi) {
    const p = await openTab(u);
    await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  }
  for (let i = 0; i < 3; i += 1) await premiNellaBarra(app, 'saveForLater');
  await expect.poll(async () => (await salvate(app)).sort(), { timeout: 15_000 }).toEqual([...indirizzi].sort());
  await expect.poll(async () => (await schede(app)).filter((u) => indirizzi.includes(u)), { timeout: 15_000 }).toEqual([]);
});
