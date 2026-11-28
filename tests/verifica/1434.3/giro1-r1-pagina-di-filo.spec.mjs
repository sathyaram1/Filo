// #1434.3 giro 1, rilievo 1: su una pagina di Filo, dopo aver lasciato un campo per l'Aiuto, una selezione fatta poi
// nel testo della pagina non cambia il bersaglio: «taglia» toglie ancora il testo dal campo lasciato prima.

import { test, expect } from '../../fixtures/electron.mjs';

const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const STILE = 'position:fixed;left:40px;z-index:2147480000;display:block;width:300px;font:16px sans-serif';

test('r1 su una pagina di Filo «taglia» chiesto all\'Aiuto non toglie il testo dal campo lasciato prima, se adesso è selezionato altro', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://newtab/');
  await page.waitForFunction(() => typeof window.__filoSidebarTest?.runPageAction === 'function', null, { timeout: 8000 });
  await page.evaluate((stile) => {
    window.SN_SIDEBAR.open();
    document.body.insertAdjacentHTML('afterbegin',
      `<textarea id="area" style="${stile};top:40px;height:50px">tieni taglia questo resta</textarea>`
      + `<p id="frase" style="${stile};top:120px;background:#fff;color:#000">una frase della pagina</p>`);
  }, STILE);
  await app.evaluate(({ clipboard }) => clipboard.writeText('come prima'));

  // Una selezione nel campo, poi all'Aiuto per una domanda qualsiasi.
  await page.locator('#area').focus();
  await page.evaluate(() => {
    const a = document.getElementById('area');
    const i = a.value.indexOf('taglia questo');
    a.setSelectionRange(i, i + 'taglia questo'.length);
  });
  await page.locator('.sn-sidebar-input textarea').click();

  // Adesso l'utente seleziona una frase della pagina e torna all'Aiuto a chiedere «taglia».
  await page.locator('#frase').click({ clickCount: 3 });
  expect(await page.evaluate(() => window.getSelection().toString().trim())).toBe('una frase della pagina');
  await page.locator('.sn-sidebar-input textarea').click();
  await page.evaluate(() => window.__filoSidebarTest.runPageAction({ op: 'cut', text: 'una frase della pagina' }));

  await expect(page.locator('#area')).toHaveValue('tieni taglia questo resta');
  expect(await appunti(app)).not.toBe('taglia questo');
});
