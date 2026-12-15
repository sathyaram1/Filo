// Verifica #1888 giro 1, rilievo 2: nell'elenco della Cronologia AI un pezzo di testo di una voce si seleziona col
// mouse, come su main (le voci trascinabili lo impediscono).

import { test, expect } from '../../fixtures/electron.mjs';

test('r2 nell\'elenco si può ancora selezionare un pezzo di testo di una voce col mouse', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    await globalThis.SN_HISTORY.append({ action: 'explain_selection', model: 'm', input: { selection: 'parola' }, output: 'Una risposta abbastanza lunga da selezionarne un pezzo col mouse trascinando.', costEur: 0.001 });
  });
  const page = await openTab('filo://history/history.html');
  const out = page.locator('.sn-history-item .sn-history-output').first();
  await expect(out).toBeVisible({ timeout: 20_000 });
  const b = await out.boundingBox();
  await page.mouse.move(b.x + 3, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2, { steps: 10 });
  await page.mouse.up();
  const sel = await page.evaluate(() => String(window.getSelection()));
  await page.screenshot({ path: 'tests/.shots/verifica-1888-selezione.png' });
  expect(sel.length).toBeGreaterThan(5);
});
