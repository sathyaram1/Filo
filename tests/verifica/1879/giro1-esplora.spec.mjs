// Verifica #1879 giro 1: i tasti battuti dopo la scorciatoia dell'Aiuto vanno alla sua casella, anche in sequenza e
// con l'Aiuto già aperto e il fuoco tornato al sito.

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

// Alt+H, poi dopo `ms` i tasti: lettere singole o 'Ctrl+X'. Tutto dal main come la tastiera vera.
function scorciatoiaPoi(app, p, ms, tasti) {
  return app.evaluate(async ({ BrowserWindow }, { u, ms: attesa, tasti: lista }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const wc = win._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents;
    const manda = (ev) => wc.sendInputEvent(ev);
    manda({ type: 'keyDown', keyCode: 'Alt', modifiers: ['alt'] });
    manda({ type: 'keyDown', keyCode: 'H', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'H', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'Alt', modifiers: [] });
    if (attesa) await new Promise((r) => setTimeout(r, attesa));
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
    return Date.now();
  }, { u: p.url(), ms, tasti });
}

const valore = (strato) => strato.evaluate((sel) => document.querySelector(sel)?.value ?? null, CASELLA);

test('incollato e poi scritto subito: la casella ha il testo e le lettere nell\'ordine, il sito niente', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const p = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), TESTO);
  await fuocoAlSito(app, p);
  await scorciatoiaPoi(app, p, 50, ['Ctrl+V', ' ', 'o', 'k']);
  const strato = await paginaDelloStrato(app, p);
  await strato.waitForSelector(CASELLA, { timeout: 10_000 });
  await expect.poll(() => valore(strato), { timeout: 8_000 }).toBe(`${TESTO} ok`);
  await p.waitForTimeout(1500);
  expect(await visto(p)).toEqual([]);
  expect(await p.inputValue('#campo')).toBe('');
});

test('Aiuto già aperto e fuoco tornato al sito: la scorciatoia e poi lettere e Ctrl+V vanno alla casella, subito', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const p = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), TESTO);
  await fuocoAlSito(app, p);
  await scorciatoiaPoi(app, p, 0, []);
  const strato = await paginaDelloStrato(app, p);
  await strato.waitForSelector(CASELLA, { timeout: 10_000 });
  await p.waitForTimeout(1500);
  await fuocoAlSito(app, p);
  const t0 = await scorciatoiaPoi(app, p, 0, ['x', 'y', 'Ctrl+V']);
  let arrivo = -1;
  for (let i = 0; i < 60 && arrivo < 0; i += 1) {
    if (await valore(strato)) arrivo = Date.now() - t0;
    else await p.waitForTimeout(50);
  }
  await p.waitForTimeout(1500);
  console.log(`DIAG arrivo=${arrivo}ms casella=${JSON.stringify(await valore(strato))} campo=${JSON.stringify(await p.inputValue('#campo'))} sito=${(await visto(p)).join(',')}`);
  await expect.poll(() => valore(strato), { timeout: 8_000 }).toBe(`xy${TESTO}`);
  const ms = Date.now() - t0;
  await p.waitForTimeout(1500);
  expect(await visto(p), 'il sito non riceve i tasti').toEqual([]);
  expect(await p.inputValue('#campo')).toBe('');
  expect(ms, 'i tasti non aspettano un secondo').toBeLessThan(900);
});
