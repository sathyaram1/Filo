// r2 — nel riquadro «Invia feedback» una GIF animata oltre i 4 MB può partire ferma senza che prima dell'invio si legga.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { gifAnimataGrande } from '../../helpers/gifGrande.mjs';

const GIF = { name: 'menu-che-trema.gif', mimeType: 'image/gif', buffer: gifAnimataGrande() };
const PNG = { name: 'schermata.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') };

async function riquadro(app) {
  await app.evaluate(() => {
    globalThis.__depositati = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__depositati.push(String(p.text)); return { id: 'fb-1' }; };
  });
  const page = await home(app);
  await page.waitForFunction(() => !!window.SN_FEEDBACK_UI, null, { timeout: 8_000 });
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill('Il menu trema.');
  return page;
}

test('r2 riquadro: «Invia» premuto mentre la GIF si prepara non la manda ferma prima di averlo detto', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await riquadro(app);
  // La scelta del file e il clic nello stesso istante: con una GIF vera da 15 MB la preparazione dura un quarto di secondo.
  await page.locator('.sn-fb-file').setInputFiles([GIF, { ...PNG }]);
  await page.locator('.sn-fb-send').click();
  await page.waitForTimeout(4000);
  expect(await app.evaluate(() => globalThis.__depositati), 'è partita ferma senza dirlo prima').toEqual([]);
  await expect(page.locator('.sn-fb-modal')).toContainText('parte ferma');
});

test('r2 riquadro: l\'avviso della GIF ferma resta finché la GIF è allegata, anche se si aggiunge un\'altra immagine', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await riquadro(app);
  await page.locator('.sn-fb-file').setInputFiles([GIF]);
  await expect(page.locator('.sn-fb-modal')).toContainText('parte ferma', { timeout: 15_000 });
  await page.locator('.sn-fb-file').setInputFiles([PNG]);
  await expect(page.locator('.sn-fb-thumb img')).toHaveCount(2, { timeout: 15_000 });
  await page.waitForTimeout(500);
  await expect(page.locator('.sn-fb-modal')).toContainText('parte ferma', { timeout: 1000 });
});
