// Verifica #3181, giro 2: esplorazione dei gesti nelle superfici fuori dalle pagine (menu, barra laterale, avvisi).

import { test, expect } from '../../fixtures/electron.mjs';
import { superficieDelMenu, menuDi } from '../../helpers/menuContestuale.mjs';
import { barraPage } from '../../helpers/barra.mjs';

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

test('menu: un clic su un’icona del tasto destro si conta', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const sito = await openTab(testServer.html('<title>T</title><p id="p" style="height:300px">testo</p>'));
  await sito.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  await sito.locator('#p').click({ button: 'right' });
  await expect(menuDi(sito).principale).toBeVisible({ timeout: 8_000 });
  const sup = superficieDelMenu(sito);
  const ids = await sup.locator('.sn-menu:not(.sn-menu-sub) [data-sn-icon-id]').evaluateAll((els) => els.map((e) => e.dataset.snIconId));
  console.log('icone', ids.join(','));
  const id = ids.includes('qrCode') ? 'qrCode' : ids.includes('reload') ? 'reload' : ids[0];
  await new Promise((r) => setTimeout(r, 800));
  await sup.locator(`.sn-menu:not(.sn-menu-sub) [data-sn-icon-id="${id}"]`).first().click();
  await new Promise((r) => setTimeout(r, 5000));
  const g = await gesti(app);
  console.log('menu', id, JSON.stringify(Object.fromEntries(Object.entries(g).filter(([k]) => k.startsWith('menu.')))));
  expect(quante(g, 'menu.')).toBeGreaterThanOrEqual(1);
});

test('barra laterale: un clic su un’icona si conta', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await openTab(testServer.html('<title>B</title><p>testo</p>'));
  const barra = await barraPage(app);
  const ids = await barra.$$eval('#nav .ico[data-id]', (els) => els.map((e) => e.dataset.id));
  console.log('barra', ids.join(','));
  await new Promise((r) => setTimeout(r, 1500));
  await barra.locator('#nav .ico[data-id="saveForLater"]').click();
  await new Promise((r) => setTimeout(r, 5000));
  const g = await gesti(app);
  console.log('barra', JSON.stringify(Object.fromEntries(Object.entries(g).filter(([k]) => k.startsWith('barra.')))));
  expect(quante(g, 'barra.icone.saveForLater:clic:')).toBe(1);
});

test('avvisi: un clic su un pulsante di un avviso si conta', async ({ app }) => {
  test.setTimeout(60_000);
  await app.evaluate(() => globalThis.__filoUpdater.avvisaInstallazioneFallita('0.2.234'));
  let vista = null;
  for (let i = 0; i < 100 && !vista; i++) {
    vista = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/avvisi.html'); } catch (_) { return false; } });
    if (!vista) await new Promise((r) => setTimeout(r, 100));
  }
  const b = vista.locator('.shell-notif.show button[data-azione]').first();
  await expect(b).toBeVisible({ timeout: 10_000 });
  console.log('azione', await b.getAttribute('data-azione'));
  await new Promise((r) => setTimeout(r, 800));
  await b.click();
  await new Promise((r) => setTimeout(r, 5000));
  const g = await gesti(app);
  console.log('avvisi', JSON.stringify(Object.fromEntries(Object.entries(g).filter(([k]) => k.startsWith('avvisi.')))));
  expect(quante(g, 'avvisi.')).toBeGreaterThanOrEqual(1);
});
