// Verifica #1879 giro 1, rilievo 1: con l'Aiuto già aperto e il fuoco tornato al sito, la scorciatoia e poi lettere e
// Ctrl+V vanno alla sua casella subito e intere (oggi aspettano più di un secondo, e a volte si perdono).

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

async function fuocoAlSito(app, p) {
  await app.evaluate(({ BrowserWindow }, u) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents.focus();
  }, p.url());
  await p.focus('#campo');
  await p.evaluate(() => { window.__eventi = []; });
}

// Alt+H, poi i tasti: lettere singole o 'Ctrl+X'. Tutto dal main come la tastiera vera.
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

test('r1 Aiuto già aperto e fuoco tornato al sito: dopo la scorciatoia lettere e Ctrl+V arrivano alla casella subito, a ogni tentativo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const p = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), TESTO);
  await fuocoAlSito(app, p);
  await scorciatoiaPoi(app, p, []);
  const strato = await paginaDelloStrato(app, p);
  await strato.waitForSelector(CASELLA, { timeout: 10_000 });
  await p.waitForTimeout(1500);
  for (let giro = 1; giro <= 4; giro += 1) {
    await test.step(`tentativo ${giro}`, async () => {
      await strato.evaluate((sel) => { const t = document.querySelector(sel); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); }, CASELLA);
      await fuocoAlSito(app, p);
      await scorciatoiaPoi(app, p, ['x', 'y', 'Ctrl+V']);
      await expect.poll(() => valore(strato), { timeout: 800, message: 'i tasti arrivano alla casella, senza un secondo di attesa' }).toBe(`xy${TESTO}`);
      await p.waitForTimeout(1500);
      expect(await valore(strato), 'niente si perde né si raddoppia').toBe(`xy${TESTO}`);
      expect(await visto(p), 'il sito non riceve i tasti').toEqual([]);
      expect(await p.inputValue('#campo')).toBe('');
    });
  }
});
