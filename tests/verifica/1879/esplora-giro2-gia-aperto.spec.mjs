// Esplorazione verifica #1879 giro 2: i passi del rilievo del giro 1, ripetuti, con il tempo misurato.

import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDelloStrato } from '../../helpers/riquadri.mjs';

const TESTO = 'domanda-verifica-1879';
const CASELLA = '.sn-sidebar-input textarea';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Sito verifica</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif"><p>Un sito.</p>
  <input id="campo" value="" style="width:320px">
  <script>
    window.__eventi = [];
    for (const t of ['keydown', 'paste', 'beforeinput']) {
      window.addEventListener(t, (e) => window.__eventi.push(t + ':' + (e.key || '')), true);
    }
  </script></body></html>`;

const visto = (p) => p.evaluate(() => window.__eventi.filter((e) => !/^keydown:(Alt|h|H)$/.test(e)));

async function fuocoAlSito(app, p, clic) {
  await app.evaluate(({ BrowserWindow }, u) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents.focus();
  }, p.url());
  if (clic) await p.click('#campo');
  else await p.focus('#campo');
  await p.evaluate(() => { window.__eventi = []; });
}

function scorciatoiaPoi(app, p, tasti) {
  return app.evaluate(({ BrowserWindow }, { u, tasti: lista }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const wc = win._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents;
    const manda = (ev) => wc.sendInputEvent(ev);
    manda({ type: 'keyDown', keyCode: 'Alt', modifiers: ['alt'] });
    manda({ type: 'keyDown', keyCode: 'H', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'H', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'Alt', modifiers: [] });
    const mod = process.platform === 'darwin' ? 'meta' : 'control';
    for (const t of lista) {
      if (t.length === 1) {
        manda({ type: 'keyDown', keyCode: t });
        manda({ type: 'char', keyCode: t });
        manda({ type: 'keyUp', keyCode: t });
        continue;
      }
      const k = t.slice(-1).toUpperCase();
      manda({ type: 'keyDown', keyCode: mod === 'meta' ? 'Meta' : 'Control', modifiers: [mod] });
      manda({ type: 'keyDown', keyCode: k, modifiers: [mod] });
      manda({ type: 'keyUp', keyCode: k, modifiers: [mod] });
      manda({ type: 'keyUp', keyCode: mod === 'meta' ? 'Meta' : 'Control', modifiers: [] });
    }
  }, { u: p.url(), tasti });
}

const valore = (strato) => strato.evaluate((sel) => document.querySelector(sel)?.value ?? null, CASELLA);

for (const clic of [false, true]) {
  test(`gia aperto, fuoco al sito con ${clic ? 'clic' : 'focus'}: 9 tentativi`, async ({ app, openTab, testServer }) => {
    test.setTimeout(180_000);
    const p = await testServer.openReady(openTab, PAGINA);
    await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), TESTO);
    await fuocoAlSito(app, p, false);
    await scorciatoiaPoi(app, p, []);
    const strato = await paginaDelloStrato(app, p);
    await strato.waitForSelector(CASELLA, { timeout: 10_000 });
    await p.waitForTimeout(1500);
    const tempi = [];
    for (let giro = 1; giro <= 9; giro += 1) {
      await strato.evaluate((sel) => { const t = document.querySelector(sel); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); }, CASELLA);
      await fuocoAlSito(app, p, clic);
      const t0 = Date.now();
      await scorciatoiaPoi(app, p, ['x', 'y', 'Ctrl+V']);
      await expect.poll(() => valore(strato), { timeout: 3000, intervals: [20] }).toBe(`xy${TESTO}`).catch(() => {});
      tempi.push(Date.now() - t0);
      await p.waitForTimeout(1200);
      const v = await valore(strato);
      const s = await visto(p);
      const c = await p.inputValue('#campo');
      console.log(`giro ${giro}: ${tempi[giro - 1]} ms casella=${JSON.stringify(v)} sito=${JSON.stringify(s)} campo=${JSON.stringify(c)}`);
      expect(v).toBe(`xy${TESTO}`);
      expect(s).toEqual([]);
      expect(c).toBe('');
    }
    console.log('tempi', tempi.join(','));
    expect(Math.max(...tempi)).toBeLessThan(800);
  });
}
