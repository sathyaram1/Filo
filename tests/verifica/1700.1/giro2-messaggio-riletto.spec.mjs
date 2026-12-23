// #1700.1, dopo il riallineamento: un messaggio riletto dalla conversazione torna nella casella col testo e il documento,
// senza le righe del percorso in vista, e rimandato arriva intero al modello.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newtabPage, configureModel, copione, ripristina } from '../../helpers/copione.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

test('riaperta la home, il messaggio col documento torna nella casella col testo e il documento', async ({ app, shell }) => {
  test.setTimeout(60_000);
  const doc = join(cartellaTemporanea('filo-1700-'), 'nota.txt');
  writeFileSync(doc, 'contenuto della nota');
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    const page = await newtabPage(app);
    await configureModel(app);
    await copione(app, [{ testo: 'Letta.' }, { testo: 'Riletta.' }]);
    await page.evaluate((p) => addPendingFile(p), doc);
    await page.locator('#input').fill('riassumi questa');
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Letta.' })).toBeVisible({ timeout: 10_000 });
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    const bolla = page.locator('.dash-bubble-user', { hasText: 'riassumi questa' });
    await expect(bolla).toHaveCount(1, { timeout: 10_000 });
    expect(await page.evaluate(() => modificaMessaggio(document.querySelector('.dash-bubble-user')))).toBe(true);
    await expect(page.locator('#input')).toHaveValue('riassumi questa');
    expect(await page.evaluate(() => pendingFiles.map((f) => f.percorso))).toEqual([doc]);
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Riletta.' })).toBeVisible({ timeout: 10_000 });
    const ultima = await app.evaluate(() => JSON.stringify(globalThis.__messaggi.at(-1)));
    expect(ultima.split('nota.txt').length - 1).toBeGreaterThanOrEqual(2);
  } finally {
    await ripristina(app);
  }
});
