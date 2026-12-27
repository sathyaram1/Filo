import { test, expect } from '../../fixtures/electron.mjs';

// L'Aiuto premuto nella barra nei primi istanti di una pagina di Filo: si apre, non si perde.
const PAGINE = { editor: ['filo://editor/editor.html', '#doc'], cronologia: ['filo://history/history.html', 'h1'], preferenze: ['filo://preferences/preferences.html', 'h1'] };

for (const [nome, [url, segno]] of Object.entries(PAGINE)) {
  test(`r5 ${nome}: l'Aiuto premuto nella barra appena la pagina si vede si apre`, async ({ app, openTab }) => {
    const pagina = await openTab(url);
    await pagina.locator(segno).first().waitFor();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.barra.esegui('help'));
    await expect(pagina.locator('.sn-sidebar')).toBeVisible();
  });
}
