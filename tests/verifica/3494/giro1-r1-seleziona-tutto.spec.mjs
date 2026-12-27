// #3494: in un documento con la testata, Ctrl+A prende tutto il testo come in uno senza, dai tasti e dal menu.
import { test, expect, apri, docx, riga } from './comune.mjs';

const CORPO = ['Contratto di locazione', 'Il locatore concede l’immobile', 'Canone di 750 euro'].map(riga).join('');

for (const [nome, prendi] of [
  ['Ctrl+A', (page) => page.keyboard.press('ControlOrMeta+a')],
  ['«Seleziona tutto»', (_page, app) => app.evaluate(({ webContents }) => webContents.getAllWebContents().find((w) => w.getURL().startsWith('filo://documento/')).selectAll())],
]) {
  test(`r1 ${nome} con la testata seleziona tutto il testo`, async ({ app }) => {
    const page = await apri(app, 'contratto.docx', docx(CORPO, { testata: 'Studio Legale Bianchi' }));
    await page.locator('.dc-p', { hasText: 'Il locatore' }).click();
    await prendi(page, app);
    await expect.poll(() => page.evaluate(() => String(getSelection()))).toMatch(/Contratto di locazione[\s\S]*Canone di 750 euro/);
  });
}
