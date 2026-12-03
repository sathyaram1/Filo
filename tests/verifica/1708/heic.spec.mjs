// Esplorazione: una .heic e una .tiff lasciate sulla home, prima e dopo il ramo.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';

async function trascina(page, { x, y, files = [] }) {
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.detach().catch(() => {});
}

test('heic e tiff sulla home', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  let casa = null;
  await expect.poll(() => { casa = app.windows().find((w) => w.url().startsWith('filo://newtab')); return Boolean(casa); }, { timeout: 10_000 }).toBe(true);
  await expect(casa.locator('#input')).toBeVisible();
  const dir = cartellaInCasa('filo-test-heic-');
  const heic = join(dir, 'IMG_0001.HEIC');
  // Intestazione di un HEIC vero (ftypheic), il resto non conta: il browser non lo apre comunque.
  writeFileSync(heic, Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic\0\0\0\0mif1heic'), Buffer.alloc(2000, 1)]));
  await trascina(casa, { x: 120, y: 120, files: [heic] });
  await new Promise((r) => setTimeout(r, 2500));
  const esito = {
    anteprime: await casa.locator('#imgPreviews .dash-img-preview img').count(),
    chip: await casa.locator('#imgPreviews .dash-file-chip').allTextContents(),
    toast: await casa.locator('.sn-toast').allTextContents(),
  };
  console.log('HEIC', JSON.stringify(esito));
  await casa.screenshot({ path: 'tests/.shots/esplora-heic-home.png' });
  expect(esito.chip.join(' ')).toContain('IMG_0001.HEIC');
});
