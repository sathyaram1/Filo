// Verifica #1709 giro 1, rilievo 1: testo selezionato in un'area di testo, il menu nello strato lo copre.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi, paginaDelloStrato, statoDelloStrato } from '../../helpers/menuContestuale.mjs';

const RIGA = 24;

async function menuFermo(page) {
  const principale = menuDi(page).principale;
  await expect(principale).toBeVisible();
  let prima = null; let b = null;
  await expect.poll(async () => {
    b = await principale.boundingBox();
    const fermo = !!prima && !!b && ['x', 'y', 'width', 'height'].every((k) => Math.abs(prima[k] - b[k]) < 0.5);
    prima = b;
    return fermo;
  }, { intervals: [250] }).toBe(true);
  return b;
}

test('r1 testo selezionato in un\'area di testo: il menu si apre sotto la riga selezionata, senza coprirla', async ({ app, openTab, testServer }) => {
  await paginaDelloStrato(app);
  await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
  const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0;font:18px/${RIGA}px sans-serif">
    <textarea id="t" style="margin:120px 40px 0;width:600px;height:200px;font:18px/${RIGA}px sans-serif">Una frase scritta nel campo da selezionare</textarea></body>`);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#t').focus();
  await page.evaluate(() => document.querySelector('#t').setSelectionRange(4, 25));
  const t = await page.locator('#t').boundingBox();
  await page.mouse.click(t.x + 120, t.y + 12, { button: 'right' });
  const b = await menuFermo(page);
  expect(b.y, `menu a ${b.y}, riga selezionata da ${t.y} a ${t.y + RIGA + 2}`).toBeGreaterThanOrEqual(t.y + RIGA);
  expect(b.y - (t.y + 12), 'entro due righe dal puntatore').toBeLessThanOrEqual(2 * RIGA + 4);
});
