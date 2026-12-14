// Verifica #3181, giro 2, rilievo 1: i gesti nella barra laterale, nel menu del tasto destro, negli avvisi e nei riquadri
// sopra un sito si contano come quelli della fila delle schede e delle pagine di Filo.

import { test, expect } from '../../fixtures/electron.mjs';
import { superficieDelMenu, menuDi } from '../../helpers/menuContestuale.mjs';
import { premiNellaBarra } from '../../helpers/barra.mjs';
import { nelMondoDiFilo, clicca } from '../../helpers/riquadri.mjs';

const gesti = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  const out = {};
  for (const ora of Object.values(s.ore || {})) {
    if (!ora || !ora.tempi) continue;
    for (const [k, n] of Object.entries(ora.tempi.gesti || {})) out[k] = (out[k] || 0) + n;
  }
  return out;
});
const quante = (m, p) => Object.entries(m).filter(([k]) => k.startsWith(p)).reduce((a, [, n]) => a + n, 0);
const sito = async (openTab, testServer) => {
  const p = await openTab(testServer.html('<title>T</title><p id="p" style="height:300px">testo</p>'));
  await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  return p;
};

test('r1 un’icona premuta nella barra laterale si conta col suo nome', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await sito(openTab, testServer);
  await premiNellaBarra(app, 'saveForLater');
  await expect.poll(async () => quante(await gesti(app), 'barra.icone.saveForLater:clic:'), { timeout: 10_000 }).toBe(1);
});

test('r1 un’icona premuta nel menu del tasto destro si conta', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await sito(openTab, testServer);
  await page.locator('#p').click({ button: 'right' });
  await expect(menuDi(page).principale).toBeVisible({ timeout: 8_000 });
  await new Promise((r) => setTimeout(r, 800));
  await superficieDelMenu(page).locator('.sn-menu:not(.sn-menu-sub) [data-sn-icon-id]').first().click();
  await expect.poll(async () => quante(await gesti(app), 'menu.'), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
});

test('r1 il tasto destro su un avviso si conta', async ({ app, shell, avvisi }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => {
    window.filoNotify('Scaricato: report.pdf', { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }] });
  });
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
  await new Promise((r) => setTimeout(r, 800));
  await vista.locator('.shell-notif-msg').click({ button: 'right' });
  await expect.poll(async () => quante(await gesti(app), 'avvisi.'), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
});

test('r1 un clic dentro un riquadro sopra un sito si conta', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await sito(openTab, testServer);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_FEEDBACK_UI.open({ testo: '' }); });
  await new Promise((r) => setTimeout(r, 2000));
  await clicca(app, page, '.sn-fb-text');
  await expect.poll(async () => quante(await gesti(app), 'riquadri.'), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
});
