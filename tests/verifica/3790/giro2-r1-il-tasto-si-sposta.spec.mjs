// #3790, giro 2, r1: messo il segno dalla segnalazione aperta, il tasto cambia nome e larghezza e va a capo: il clic che
// lo annulla non cade più nello stesso punto.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const fb = (seq, over = {}) => ({
  _id: `fb-${seq}`, name: `Pratica ${seq}`, text: 'Testo.', seq, subSeq: 0, status: 'todo',
  statusPublic: 'open', clientId: 'utente-x', createdAt: '2026-10-10T08:00:00Z', images: [], ...over,
});

test('r1 «Problema di sicurezza» resta dov’è quando si preme, nei Ricevuti a 1280 di larghezza', async ({ app, openTab }) => {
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
  }, [fb(3, { status: 'pending' })]);
  await app.evaluate(({ BrowserWindow }) => {
    for (const f of BrowserWindow.getAllWindows()) if (f.isVisible()) f.setSize(1280, 900);
  });
  await page.waitForFunction(() => window.innerWidth === 1280);
  await apriScheda(page, 'inbox');
  await page.locator('#mgList .mg-item[data-id="fb-3"]').click();
  const btn = page.locator('#mgSicurezzaBtn');
  await expect(btn).toHaveText('Problema di sicurezza');
  const dove = async () => { const b = await btn.boundingBox(); return `${Math.round(b.x)},${Math.round(b.y)}`; };
  const prima = await dove();
  await btn.click();
  await expect(btn).toHaveText('Non è un problema di sicurezza');
  expect(await dove()).toBe(prima);
});
