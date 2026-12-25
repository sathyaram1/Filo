import { test, expect } from '../../fixtures/electron.mjs';

test('novità: la riga del lavoro e quella di main stanno insieme', async ({ app, openTab }) => {
  await app.evaluate(({ app }) => { app.getVersion = () => '0.3.44'; });
  const page = await openTab('filo://novita/novita.html');
  await page.waitForFunction(() => document.body.dataset.pronto === '1', null, { timeout: 10_000 });
  const testi = await page.locator('.nv-riga').allInnerTexts();
  console.log(testi.slice(0, 4));
  await expect(page.locator('.nv-riga', { hasText: 'in fondo a una scheda molto lunga' })).toHaveCount(1);
  await expect(page.locator('.nv-riga', { hasText: 'il quadrato in alto a destra si chiama «Ripristina»' })).toHaveCount(1);
});

test('privacy completa: la frase sul seguito e la data', async ({ openTab }) => {
  const page = await openTab('filo://transparency/transparency.html?doc=privacy-completa');
  await expect(page.locator('#doc-body')).toContainText('il seguito lo prende da una copia che scarica di nuovo dal sito, senza i tuoi cookie');
  console.log(await page.locator('#meta').innerText());
});
