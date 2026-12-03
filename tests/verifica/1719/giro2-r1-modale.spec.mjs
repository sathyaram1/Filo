// Verifica #1719 giro 2, rilievo 1: il posto della conferma di «Salva per dopo» si sceglie al montaggio; una finestra
// modale del sito che intanto si chiude se la porta via, una che intanto si apre la rende sorda ai clic.

import { test, expect } from '../../fixtures/electron.mjs';
import { premi } from '../../helpers/barra.mjs';

const altS = (app) => premi(app, 'tab', 'S', ['alt']);
const apertaLaLista = (app) => expect.poll(() => app.windows().some((w) => { try { return /highlight=/.test(w.url()); } catch (_) { return false; } }),
  { timeout: 6000, message: 'il clic sulla conferma non apre la lista' }).toBe(true);

async function inCima(pill) {
  return pill.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const s = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!s && (s === el || el.contains(s));
  });
}

test('r1 la finestra modale del sito si chiude dopo Alt+S: la conferma resta e risponde al clic', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Modale</title></head><body style="margin:0;height:100vh"><dialog id="m" style="width:300px;height:100px">Accetta i cookie</dialog><script>document.getElementById("m").showModal()</script></body></html>');
  await altS(app);
  const pill = page.locator('.sn-save-confirm');
  await expect(pill).toBeVisible({ timeout: 8000 });
  // Il sito chiude la sua finestra (o l'utente con Esc) mentre la conferma è a schermo.
  await page.evaluate(() => document.getElementById('m').close());
  await page.waitForTimeout(300);
  await expect(pill, 'chiusa la finestra del sito, la conferma è sparita').toBeVisible();
  expect(await inCima(pill)).toBe(true);
  const r = await pill.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await apertaLaLista(app);
});

test('r1 una finestra modale aperta dal sito mentre la conferma è a schermo: la conferma risponde ancora al clic', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Modale dopo</title></head><body style="margin:0;height:100vh"><dialog id="m" style="width:300px;height:100px">Iscriviti</dialog></body></html>');
  await altS(app);
  const pill = page.locator('.sn-save-confirm');
  await expect(pill).toBeVisible({ timeout: 8000 });
  await page.evaluate(() => document.getElementById('m').showModal());
  await page.waitForTimeout(300);
  const r = await pill.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await apertaLaLista(app);
});
