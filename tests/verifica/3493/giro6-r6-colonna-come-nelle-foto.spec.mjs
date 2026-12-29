// Nella colonna di un file i gesti sono quelli della colonna delle foto: sul «+» si mette dietro, fuori non toglie niente.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

async function apri(app) {
  const file = join(cartellaTemporanea('filo-g6-'), 'script.py');
  writeFileSync(file, 'a = 1\nprint(a)\n');
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il file non si è aperto');
  await expect(page.locator('.cs-piu')).toBeVisible();
  await expect(page.locator('.cs-strumento').first()).toBeVisible();
  return page;
}
const icone = (page) => page.locator('.cs-strumento').evaluateAll((n) => n.map((b) => b.dataset.elemento));
async function trascinaPrima(page, x, y) {
  const r = await page.locator('.cs-strumento').first().boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width / 2 - 10, r.y + r.height / 2 + 10, { steps: 3 });
  await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
}

test('r6 — un\'icona trascinata sul «+» ci va dietro', async ({ app }) => {
  const page = await apri(app);
  const [prima] = await icone(page);
  const p = await page.locator('.cs-piu').boundingBox();
  await trascinaPrima(page, p.x + p.width / 2, p.y + p.height / 2);
  await expect.poll(() => icone(page), { timeout: 4000 }).not.toContain(prima);
});

test('r6 — un\'icona lasciata fuori dalla colonna resta dov\'era', async ({ app }) => {
  const page = await apri(app);
  const prima = await icone(page);
  await trascinaPrima(page, 200, 300);
  await page.locator('.cs-piu').click();
  await expect(page.locator('.cs-altri')).toBeVisible();
  expect((await page.locator('.cs-altri .cs-strumento').evaluateAll((n) => n.map((b) => b.dataset.elemento)))).not.toContain(prima[0]);
});
