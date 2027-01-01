// Verifica di #4023, giro 1: un sito visitato ogni giorno si riconosce dal nome anche col titolo che i siti scrivono davvero.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti } from '../../helpers/barraIndirizzo.mjs';

const CASI = [
  ['https://www.milomb.camcom.it/', 'Home | Camera di commercio di Milano Monza Brianza Lodi', 'camra comercio'],
  ['https://www.polimi.it/', 'Home - Politecnico di Milano', 'politecnico'],
  ['https://www.ilpost.it/', 'Home - Il Post', 'il post'],
];

test('r1 un sito visitato col titolo «Home | Nome» si propone scrivendo il nome', async ({ app, shell }) => {
  await app.evaluate(async (_e, casi) => {
    for (const [url, titolo] of casi) await globalThis.SN_IL_FILO.registraVisita({ url, titolo, scheda: 1, ts: Date.now() });
  }, CASI);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.focus(); w.webContents.focus(); });
  await shell.locator('.scrivi').click({ position: { x: 40, y: 20 } });
  for (const [url, , testo] of CASI) {
    await shell.locator('.scrivi-campo').fill(testo);
    await expect(shell.locator('.scrivi-dove'), testo).toHaveAttribute('data-tip', url);
    await expect(shell.locator('.scrivi-nome'), testo).not.toContainText(/^Home\b/);
  }
  await batti(app, ['Escape']);
});
