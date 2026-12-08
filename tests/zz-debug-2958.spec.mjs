import { test, expect } from './fixtures/electron.mjs';
import { nelMondoDiFilo } from './helpers/confirm.mjs';
import { nelloStrato, paginaDelloStrato } from './helpers/riquadri.mjs';

test.setTimeout(60_000);
const ISCRIVITI = `<!doctype html><html><body style="margin:0;font:16px sans-serif">
<h2>Iscriviti</h2><input id="campo" placeholder="email" style="width:300px"> <button id="vai">Vai</button></body></html>`;

test('debug', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, ISCRIVITI);
  await app.evaluate(() => {
    const H = require('./src/main/services/handlers.js');
    return 1;
  }).catch(() => {});
  await nelMondoDiFilo(app, new URL(page.url()).hostname, 'SN_SIDEBAR.open(); 1');
  const strato = await paginaDelloStrato(app, page);
  await strato.waitForSelector('.sn-sidebar-input textarea');
  const passo = { text: 'Scrivo la mail', highlight: { selector: '#campo', action: 'fill', value: 'mario.rossi@example.com', note: 'La tua email' }, status: 'continue' };
  await nelloStrato(app, page, (passo) => {
    globalThis.__aiuto = 0;
    globalThis.__log = [];
    const M = globalThis.SN_MSG.MSG;
    const HELP = globalThis.SN_CONST.ACTIONS.HELP;
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...r) => {
      if (m && m.type === M.AI_REQUEST && m.action === HELP) {
        globalThis.__aiuto++;
        return Promise.resolve({ ok: true, text: JSON.stringify(passo) });
      }
      const p = orig(m, ...r);
      Promise.resolve(p).then((x) => globalThis.__log.push([m.type, m.op || m.comando, JSON.stringify(x).slice(0, 200)]));
      return p;
    };
    return 1;
  }, passo);
  await nelMondoDiFilo(app, new URL(page.url()).hostname, `
    window.__logP = [];
    const o = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...r) => { const p = o(m, ...r); Promise.resolve(p).then((x) => window.__logP.push([m.type, m.op || m.comando, JSON.stringify(x).slice(0, 200)])); return p; };
    1;`);
  await strato.click('.sn-sidebar-input textarea');
  await strato.keyboard.type('iscrivimi');
  await strato.keyboard.press('Enter');
  await page.waitForTimeout(4000);
  console.log('STRATO', JSON.stringify(await nelloStrato(app, page, () => globalThis.__log)));
  console.log('PAGINA', JSON.stringify(await nelMondoDiFilo(app, new URL(page.url()).hostname, 'window.__logP')));
  console.log('TIP', await strato.evaluate(() => { const t = document.querySelector('.sn-nota-del-passo'); return t ? t.outerHTML.slice(0, 400) + ' vis=' + t.style.visibility : 'nessuna'; }));
  console.log('HL', await nelMondoDiFilo(app, new URL(page.url()).hostname, `document.querySelector('.sn-highlight') ? 'si' : 'no'`));
});
