// #3790, giro 1, r1: messo il segno dalla segnalazione aperta, il tasto cambia nome e larghezza e va a capo: il clic che
// lo annulla non cade più nello stesso punto.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const fb = (seq, over = {}) => ({
  _id: `fb-${seq}`, name: `Pratica ${seq}`, text: 'Testo.', seq, subSeq: 0, status: 'todo',
  statusPublic: 'open', clientId: 'utente-x', createdAt: '2026-10-10T08:00:00Z', images: [], ...over,
});

test('r1 «Problema di sicurezza» resta dov’è quando si preme, a 1280 e a 1366 di larghezza', async ({ app, openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((lista) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg?.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (msg?.type === 'feedback_update') return { ok: true };
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData(lista);
  }, [fb(1), fb(3, { status: 'pending' })]);

  const btn = page.locator('#mgSicurezzaBtn');
  const preferito = page.locator('#mgStarBtn');
  const spostati = [];
  for (const [tab, seq, w] of [['inbox', 3, 1280], ['queue', 1, 1366]]) {
    await apriScheda(page, tab);
    await page.locator(`#mgList .mg-item[data-id="fb-${seq}"]`).click();
    await app.evaluate(({ BrowserWindow }, largo) => {
      for (const f of BrowserWindow.getAllWindows()) if (f.isVisible()) f.setSize(largo, 900);
    }, w);
    await page.waitForFunction((largo) => window.innerWidth === largo, w);
    await expect(btn).toHaveText('Problema di sicurezza');
    const dove = async () => [await btn.boundingBox(), await preferito.boundingBox()].map((b) => `${Math.round(b.x)},${Math.round(b.y)}`).join(' | ');
    const prima = await dove();
    await btn.click();
    await expect(btn).toHaveText('Non è un problema di sicurezza');
    const dopo = await dove();
    if (prima !== dopo) spostati.push(`${tab} a ${w}: ${prima} → ${dopo}`);
    await btn.click();
  }
  expect(spostati).toEqual([]);
});
