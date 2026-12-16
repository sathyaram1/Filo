// #1509.5, #1509.10 — Aperto l'Aiuto con la scorciatoia su un sito, ogni tasto battuto mentre nasce è suo: Ctrl+V incolla
// nella sua casella e Ctrl+A ne seleziona il testo, a ogni tempo e anche con lo strato buttato, e la pagina non riceve
// niente. I tasti passano dal main come quelli dell'utente. Regola: patterns/i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md

import { test, expect } from './fixtures/electron.mjs';
import { paginaDelloStrato } from './helpers/riquadri.mjs';

const TESTO = 'domanda-copiata-15095 sul mio conto';
const CASELLA = '.sn-sidebar-input textarea';

// Il sito annota ogni tasto, incolla e selezione che gli arriva, col campo dove l'utente aveva cliccato.
const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Sito della prova</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif"><p>Un sito con un campo.</p>
  <input id="campo" value="del sito" style="width:320px">
  <script>
    window.__eventi = [];
    for (const t of ['keydown', 'keyup', 'paste', 'copy', 'cut', 'beforeinput', 'selectstart']) {
      window.addEventListener(t, (e) => window.__eventi.push(t + ':' + (e.key || '')), true);
    }
  </script></body></html>`;

// Quello che il sito ha visto oltre alla scorciatoia stessa (l'Alt premuto prima arriva, come in ogni browser).
const visto = (p) => p.evaluate(() => window.__eventi.filter((e) => !/^key(down|up):(Alt|h|H)$/.test(e)));

async function preparaLaPagina(app, openTab, testServer) {
  const p = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), TESTO);
  await app.evaluate(({ BrowserWindow }, u) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents.focus();
  }, p.url());
  await p.focus('#campo');
  await p.evaluate(() => { window.__eventi = []; });
  return p;
}

// Alt+H e poi, dopo `dopoMs`, i tasti dati: tutto dal main, come la tastiera. Torna se lo strato era già a schermo
// quando sono partiti i tasti (allora la prova non proverebbe la nascita).
function scorciatoiaPoi(app, p, dopoMs, tasti) {
  return app.evaluate(async ({ BrowserWindow }, { u, dopoMs: ms, tasti: lista }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const wc = win._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents;
    const manda = (ev) => wc.sendInputEvent(ev);
    manda({ type: 'keyDown', keyCode: 'Alt', modifiers: ['alt'] });
    manda({ type: 'keyDown', keyCode: 'H', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'H', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'Alt', modifiers: [] });
    if (ms) await new Promise((r) => setTimeout(r, ms));
    const s = win._filoTabs.riquadri?.strati?.get(wc);
    const giaAschermo = !!(s && s.pronta && s.visibile);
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
    return giaAschermo;
  }, { u: p.url(), dopoMs, tasti });
}

const casella = (strato) => strato.evaluate((sel) => {
  const t = document.querySelector(sel);
  return t ? { valore: t.value, da: t.selectionStart, a: t.selectionEnd } : null;
}, CASELLA);

async function incollaNellAiuto(app, p) {
  const strato = await paginaDelloStrato(app, p);
  await strato.waitForSelector(CASELLA, { timeout: 10_000 });
  await expect.poll(async () => (await casella(strato))?.valore, { timeout: 8_000 }).toBe(TESTO);
  await p.waitForTimeout(400);
  expect(await visto(p), 'il sito non riceve né il Ctrl né la V né l\'incolla').toEqual([]);
  expect(await p.inputValue('#campo')).toBe('del sito');
  return strato;
}

test('Aiuto dalla scorciatoia su un sito: Ctrl+V a 0, 100, 150 e 200 ms incolla nella sua casella, e il sito non riceve niente', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  for (const ms of [0, 100, 150, 200]) {
    await test.step(`Ctrl+V a ${ms} ms`, async () => {
      const p = await preparaLaPagina(app, openTab, testServer);
      const giaAschermo = await scorciatoiaPoi(app, p, ms, ['Ctrl+V']);
      expect(giaAschermo, 'l\'Aiuto era già a schermo: la prova non prova la nascita').toBe(false);
      await incollaNellAiuto(app, p);
    });
  }
});

test('Aiuto dalla scorciatoia su un sito: lettere e Ctrl+A battuti subito selezionano il testo della sua casella, non la pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const p = await preparaLaPagina(app, openTab, testServer);
  expect(await scorciatoiaPoi(app, p, 0, ['c', 'i', 'a', 'o', 'Ctrl+A'])).toBe(false);
  const strato = await paginaDelloStrato(app, p);
  await strato.waitForSelector(CASELLA, { timeout: 10_000 });
  await expect.poll(() => casella(strato), { timeout: 8_000 }).toEqual({ valore: 'ciao', da: 0, a: 4 });
  await p.waitForTimeout(400);
  expect(await visto(p), 'il sito non riceve né le lettere né il Ctrl+A').toEqual([]);
  expect(await p.evaluate(() => { const c = document.getElementById('campo'); return [c.value, c.selectionEnd - c.selectionStart]; })).toEqual(['del sito', 0]);
});

// L'Aiuto spento non si apre: i tasti dopo la scorciatoia restano al sito, subito, come se la scorciatoia non ci fosse.
test('con l\'Aiuto spento Ctrl+V dopo la scorciatoia incolla nel campo del sito, senza attesa', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ featureFlags: { ...(s.featureFlags || {}), help: false } });
  });
  const p = await preparaLaPagina(app, openTab, testServer);
  await p.evaluate(() => { const c = document.getElementById('campo'); c.value = ''; });
  const t0 = Date.now();
  await scorciatoiaPoi(app, p, 0, ['Ctrl+V']);
  await expect.poll(() => p.inputValue('#campo'), { timeout: 5_000 }).toBe(TESTO);
  expect(Date.now() - t0, 'il tasto non aspetta un Aiuto che non arriva').toBeLessThan(900);
});

test('Aiuto riaperto dalla scorciatoia dopo che lo strato è stato buttato: Ctrl+V subito va nella sua casella', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const p = await preparaLaPagina(app, openTab, testServer);
  await scorciatoiaPoi(app, p, 0, []);
  const strato = await paginaDelloStrato(app, p);
  await strato.waitForSelector(CASELLA, { timeout: 10_000 });
  await strato.locator('.sn-sidebar-close').click();
  // Chiuso l'Aiuto, la pagina rimasta senza riquadri butta lo strato (dopo un minuto): qui senza aspettarlo.
  await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = tm.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents;
    const s = tm.riquadri.strati.get(wc);
    if (!s || s.aperti || s.aiuto) return false;
    tm.riquadri._butta(s);
    return !tm.riquadri.strati.get(wc);
  }, p.url()), { timeout: 8_000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, u) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents.focus();
  }, p.url());
  await p.focus('#campo');
  await p.evaluate(() => { window.__eventi = []; });
  expect(await scorciatoiaPoi(app, p, 0, ['Ctrl+V'])).toBe(false);
  await incollaNellAiuto(app, p);
});

// Lo strato già a schermo non cambia aspetto quando l'Aiuto aperto viene richiesto di nuovo: la tastiera passa lo stesso
// (#1879 giro 1), a ogni tentativo e subito, non dopo secondi o mai.
test('Aiuto già aperto e fuoco tornato al sito: la scorciatoia e poi lettere e Ctrl+V vanno nella sua casella, subito', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const p = await preparaLaPagina(app, openTab, testServer);
  await scorciatoiaPoi(app, p, 0, []);
  const strato = await paginaDelloStrato(app, p);
  await strato.waitForSelector(CASELLA, { timeout: 10_000 });
  await p.waitForTimeout(1500);
  for (let giro = 1; giro <= 3; giro += 1) {
    await test.step(`tentativo ${giro}`, async () => {
      await strato.evaluate((sel) => { const t = document.querySelector(sel); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); }, CASELLA);
      await app.evaluate(({ BrowserWindow }, u) => {
        BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents.focus();
      }, p.url());
      await p.focus('#campo');
      await p.evaluate(() => { window.__eventi = []; });
      await scorciatoiaPoi(app, p, 0, ['x', 'y', 'Ctrl+V']);
      await expect.poll(async () => (await casella(strato))?.valore, { timeout: 800, message: 'senza un secondo di attesa' }).toBe(`xy${TESTO}`);
      await p.waitForTimeout(1500);
      expect((await casella(strato))?.valore, 'niente si perde né si raddoppia').toBe(`xy${TESTO}`);
      expect(await visto(p), 'il sito non riceve i tasti').toEqual([]);
      expect(await p.inputValue('#campo')).toBe('del sito');
    });
  }
});
