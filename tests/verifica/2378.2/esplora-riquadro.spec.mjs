// Esplorazione: perché nel riquadro incorporato non si scrive. Si cancella.
import { test } from '../../fixtures/electron.mjs';
import { ricarica } from './aiuti.mjs';

const html = (dentro) => `<!doctype html><html><body style="padding:24px">${dentro}</body></html>`;

test('esplora', async ({ openTab, testServer }) => {
  const dentro = testServer.html(html('<div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un commento" style="width:420px;min-height:60px;border:1px solid #999"></div>'));
  const page = await testServer.openReady(openTab, html(`<p>Articolo</p><iframe id="f" src="${dentro.replace('127.0.0.1', 'localhost')}" style="width:600px;height:200px"></iframe>`));
  await ricarica(page);
  const box = page.frameLocator('#f').locator('#box');
  await page.waitForTimeout(1500);
  const prima = await page.evaluate(() => [document.hasFocus(), document.activeElement.tagName]);
  const r = await box.evaluate((el) => {
    const out = { fuoco: document.hasFocus(), vis: document.visibilityState, attivo: document.activeElement.tagName };
    const g = document.createRange(); g.selectNodeContents(el);
    const s = getSelection(); s.removeAllRanges(); s.addRange(g);
    out.sel = [s.rangeCount, s.anchorNode && s.anchorNode.nodeName];
    out.abilitato = document.queryCommandEnabled('insertText');
    out.esito = document.execCommand('insertText', false, 'ciao');
    out.testo = el.innerHTML; out.dopo = [document.hasFocus(), document.activeElement.tagName];
    return out;
  });
  console.log('ESPLORA', JSON.stringify({ prima, r }));
});
