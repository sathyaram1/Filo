import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDelloStrato } from '../../helpers/riquadri.mjs';

const TESTO = 'domanda-verifica-1879';
const CASELLA = '.sn-sidebar-input textarea';
const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Sito verifica</title></head>
  <body style="margin:0;padding:40px"><input id="campo" value=""></body></html>`;

async function fuocoAlSito(app, p) {
  await app.evaluate(({ BrowserWindow }, u) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents.focus();
  }, p.url());
  await p.focus('#campo');
}

function scorciatoiaPoi(app, p, tasti) {
  return app.evaluate(({ BrowserWindow }, { u, tasti: lista }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const wc = win._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents;
    globalThis.__t0 = Date.now();
    globalThis.__diag = [];
    const manda = (ev) => wc.sendInputEvent(ev);
    manda({ type: 'keyDown', keyCode: 'Alt', modifiers: ['alt'] });
    manda({ type: 'keyDown', keyCode: 'H', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'H', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'Alt', modifiers: [] });
    for (const t of lista) {
      if (t.length === 1) { manda({ type: 'keyDown', keyCode: t }); manda({ type: 'char', keyCode: t }); manda({ type: 'keyUp', keyCode: t }); continue; }
      manda({ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] });
      manda({ type: 'keyDown', keyCode: 'V', modifiers: ['control'] });
      manda({ type: 'keyUp', keyCode: 'V', modifiers: ['control'] });
      manda({ type: 'keyUp', keyCode: 'Control', modifiers: [] });
    }
  }, { u: p.url(), tasti });
}

test('diag', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const p = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), TESTO);
  await fuocoAlSito(app, p);
  await scorciatoiaPoi(app, p, []);
  const strato = await paginaDelloStrato(app, p);
  await strato.waitForSelector(CASELLA, { timeout: 10_000 });
  await p.waitForTimeout(1500);
  await app.evaluate(({ BrowserWindow, webContents }) => {
    const r = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riquadri;
    const log = (...a) => globalThis.__diag && globalThis.__diag.push(`${Date.now() - globalThis.__t0} ${a.join(' ')}`);
    const chi = (wc) => { const f = webContents.getFocusedWebContents(); return f ? f.getURL().slice(0, 40) : 'nessuno'; };
    for (const nome of ['prenota', 'apri', '_trattieni', '_tastiera', '_restituisci', '_dalloStrato']) {
      const orig = r[nome];
      r[nome] = function (...a) {
        const extra = nome === '_dalloStrato' ? a[1] : '';
        const out = orig.apply(this, a);
        log(nome, extra, 'fuoco=', chi());
        return out;
      };
    }
    const ril = r._rilascia;
    r._rilascia = function (s, dove, scelta) {
      const vers = s.vista && dove === s.vista.webContents ? 'strato' : 'pagina';
      log('_rilascia', vers, 'tasti=', (s.trattenuti || []).length, 'scelta=', scelta, 'fuoco=', chi());
      return ril.call(this, s, dove, scelta);
    };
    const posa = r.posa;
    r.posa = function (...a) {
      const s = [...this.strati.values()][0];
      log('posa vuole=', s && s.vuoleTastiera, 'tratt=', s && s.trattenuti && s.trattenuti.length, 'vis=', s && s.visibile);
      return posa.apply(this, a);
    };
  });
  for (let giro = 1; giro <= 5; giro += 1) {
    await strato.evaluate((sel) => { const t = document.querySelector(sel); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); }, CASELLA);
    await fuocoAlSito(app, p);
    await scorciatoiaPoi(app, p, ['x', 'y', 'Ctrl+V']);
    await p.waitForTimeout(2500);
    const v = await strato.evaluate((sel) => document.querySelector(sel).value, CASELLA);
    const d = await app.evaluate(() => globalThis.__diag);
    console.log(`GIRO ${giro} casella=${JSON.stringify(v)} campo=${JSON.stringify(await p.inputValue('#campo'))}\n${d.join('\n')}`);
  }
  expect(1).toBe(1);
});
