// Una virgoletta dentro una cella («monitor 24" nero») non fa sparire le righe fino alla virgoletta dopo.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test('r4 — con una virgoletta dentro una cella le righe della tabella restano tutte', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-g6-'), 'listino.csv');
  writeFileSync(file, 'voce;prezzo;nota\nmonitor 24" nero;120;a\ntastiera;30;b\nmouse;12;c\nmonitor 27" bianco;200;d\nlampada;15;e\n');
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il file non si è aperto');
  await expect(page.locator('.lf-t-riga').first()).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/g6/r4.png' });
  await expect(page.locator('.lf-t-riga', { hasText: 'lampada' })).toBeVisible();
  await expect(page.locator('.lf-t-riga')).toHaveCount(5, { timeout: 4000 });
});

test('r4 — il clic su una colonna di date le ordina per data, e «sep=;» in testa non fa da titolo', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-g6-'), 'date.csv');
  writeFileSync(file, 'sep=;\nnome;data\nA;03/01/2026\nB;15/12/2025\nC;01/02/2026\n');
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il file non si è aperto');
  await expect(page.locator('.lf-t-riga').first()).toBeVisible();
  await page.locator('.lf-t-col').nth(1).click();
  await expect.poll(async () => (await page.locator('.lf-t-riga').allInnerTexts()).map((r) => r.match(/\d\d\/\d\d\/\d{4}/)?.[0]).filter(Boolean)).toEqual(['15/12/2025', '03/01/2026', '01/02/2026']);
  await expect(page.locator('.lf-t-col', { hasText: 'data' })).toBeVisible();
});

test('r4 — il clic su una colonna di importi col punto delle migliaia li ordina per valore', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-g6-'), 'importi.csv');
  writeFileSync(file, 'voce;importo\nA;12.500\nB;800\nC;1.200\n');
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'il file non si è aperto');
  await expect(page.locator('.lf-t-riga').first()).toBeVisible();
  await page.locator('.lf-t-col', { hasText: 'importo' }).click();
  await expect.poll(async () => (await page.locator('.lf-t-riga').allInnerTexts()).map((r) => r.match(/12\.500|1\.200|800/)?.[0]).filter(Boolean)).toEqual(['800', '1.200', '12.500']);
});
