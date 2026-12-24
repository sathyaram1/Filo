// #2557 giro 1 — «Incolla» del tasto destro in un campo formattato tiene l'aspetto di ciò che si è copiato, come Ctrl+V.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const PAGINA = '<!doctype html><html><body style="padding:24px;font:16px sans-serif"><div id="ricco" contenteditable="true" style="min-height:60px;border:1px solid"></div></body></html>';
// Quello che mette negli appunti Google Documenti, e quello di un editor di codice.
const GOOGLE = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:400">Testo normale con </span><span style="font-weight:700">grassetto</span></p></b>';
const CODICE = 'function x() {\n    return 1;\n}';
const CODICE_HTML = '<meta charset="utf-8"><div style="font-family:monospace;white-space:pre;"><div><span>function x() {</span></div><div><span>    return 1;</span></div><div><span>}</span></div></div>';

async function incollato(app, openTab, testServer, testo, html) {
  const page = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard, ClipboardItem }, d) => clipboard.write([new ClipboardItem({
    'text/plain': new Blob([d.testo], { type: 'text/plain' }), 'text/html': new Blob([d.html], { type: 'text/html' }),
  })]), { testo, html });
  await page.locator('#ricco').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await expect(page.locator('#ricco')).toContainText(testo.split('\n')[0]);
  return page;
}

// Lo spessore di ogni parola come si vede.
const spessore = (page, parola) => page.locator('#ricco').evaluate((el, p) => {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.includes(p)) return Number(getComputedStyle(n.parentElement).fontWeight);
  return 0;
}, parola);

test('r2 da Google Documenti il testo normale resta normale e il grassetto resta grassetto', async ({ app, openTab, testServer }) => {
  const page = await incollato(app, openTab, testServer, 'Testo normale con grassetto', GOOGLE);
  expect.soft(await spessore(page, 'normale')).toBe(400);
  expect.soft(await spessore(page, 'grassetto')).toBeGreaterThanOrEqual(600);
});

test('r2 da un editor di codice i rientri restano', async ({ app, openTab, testServer }) => {
  const page = await incollato(app, openTab, testServer, CODICE, CODICE_HTML);
  const visto = await page.locator('#ricco').evaluate((el) => el.innerText.replace(/\u00a0/g, ' ').trim());
  expect(visto).toBe(CODICE);
});
