// #2557 giro 2 — «Incolla» del tasto destro in un campo modificabile che prende solo testo semplice (plaintext-only).

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const LINK = 'https://esempio.test/articolo';
const PAGINA = '<!doctype html><html><body style="padding:24px;font:16px sans-serif"><div id="nudo" contenteditable="plaintext-only" style="min-height:60px;border:1px solid"></div></body></html>';

for (const [nome, testo, html] of [['un testo', 'una frase', ''], ['un collegamento', LINK, `<a href="${LINK}">leggi di più</a>`]]) {
  test(`r2 ${nome} arriva come testo`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, PAGINA);
    await app.evaluate(({ clipboard, ClipboardItem }, d) => clipboard.write([new ClipboardItem({
      'text/plain': new Blob([d.testo], { type: 'text/plain' }), ...(d.html ? { 'text/html': new Blob([d.html], { type: 'text/html' }) } : {}),
    })]), { testo, html });
    await page.locator('#nudo').click({ button: 'right' });
    await menuDi(page).incolla.click();
    await expect(page.locator('#nudo')).toHaveText(testo, { timeout: 5_000 });
  });
}
