// #1509.10, #2259 — Aperto l'Aiuto con la scorciatoia su un sito (la chat della home accanto alla pagina), ogni tasto
// battuto mentre nasce è suo: Ctrl+V incolla nella sua casella e Ctrl+A ne seleziona il testo, a ogni tempo e anche con
// la chat buttata, e la pagina non riceve niente. I tasti passano dal main come quelli dell'utente.
// Regola: patterns/spiegazione-e-aiuto-sono-la-chat-della-home-accanto-alla-pagina.md

import { test, expect } from './fixtures/electron.mjs';

const TESTO = 'domanda-copiata-15095 sul mio conto';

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

const fuocoAlSito = (app, p) => app.evaluate(({ BrowserWindow }, u) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents.focus();
}, p.url());

async function preparaLaPagina(app, openTab, testServer) {
  const p = await testServer.openReady(openTab, PAGINA);
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), TESTO);
  await fuocoAlSito(app, p);
  await p.focus('#campo');
  await p.evaluate(() => { window.__eventi = []; });
  return p;
}

// La chat buttata, come dopo un guasto del suo processo: la prossima scorciatoia la fa rinascere.
const buttaLaChat = (app) => app.evaluate(({ BrowserWindow }) => {
  const c = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.chatAccanto;
  c.aperta = false;
  c._butta();
  c.tm.layout();
});

// Alt+H e poi, dopo `dopoMs`, i tasti dati: tutto dal main, come la tastiera. Torna se la chat era già pronta quando
// sono partiti i tasti (allora la prova non proverebbe la nascita).
function scorciatoiaPoi(app, p, dopoMs, tasti) {
  return app.evaluate(async ({ BrowserWindow }, { u, dopoMs: ms, tasti: lista }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const wc = win._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents;
    const { webContents } = require('electron');
    // Ogni tasto va a chi ha la tastiera in quell'istante, come fa il sistema.
    const manda = (ev) => (webContents.getFocusedWebContents() || wc).sendInputEvent(ev);
    manda({ type: 'keyDown', keyCode: 'Alt', modifiers: ['alt'] });
    manda({ type: 'keyDown', keyCode: 'H', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'H', modifiers: ['alt'] });
    manda({ type: 'keyUp', keyCode: 'Alt', modifiers: [] });
    if (ms) await new Promise((r) => setTimeout(r, ms));
    const giaPronta = !!win._filoTabs.chatAccanto.pronta;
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
    return giaPronta;
  }, { u: p.url(), dopoMs, tasti });
}

async function laChat(app) {
  let page = null;
  await expect.poll(() => { page = app.windows().find((x) => x.url().includes('accanto=1')) || null; return !!page; }, { timeout: 10_000 }).toBe(true);
  await page.waitForSelector('#input', { timeout: 10_000 });
  return page;
}

const casella = (chat) => chat.evaluate(() => {
  const t = document.getElementById('input');
  return t ? { valore: t.value, da: t.selectionStart, a: t.selectionEnd } : null;
});

async function incollaNellaChat(app, p) {
  const chat = await laChat(app);
  await expect.poll(async () => (await casella(chat))?.valore, { timeout: 8_000 }).toBe(TESTO);
  await p.waitForTimeout(400);
  expect(await visto(p), 'il sito non riceve né il Ctrl né la V né l\'incolla').toEqual([]);
  expect(await p.inputValue('#campo')).toBe('del sito');
  return chat;
}

test('Aiuto dalla scorciatoia su un sito: Ctrl+V a 0, 100, 150 e 200 ms incolla nella casella della chat, e il sito non riceve niente', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const p = await preparaLaPagina(app, openTab, testServer);
  for (const ms of [0, 100, 150, 200]) {
    await test.step(`Ctrl+V a ${ms} ms`, async () => {
      await buttaLaChat(app);
      await fuocoAlSito(app, p);
      await p.focus('#campo');
      await p.evaluate(() => { window.__eventi = []; });
      const giaPronta = await scorciatoiaPoi(app, p, ms, ['Ctrl+V']);
      if (ms === 0) expect(giaPronta, 'la chat era già pronta: la prova non prova la nascita').toBe(false);
      await incollaNellaChat(app, p);
    });
  }
});

test('Aiuto dalla scorciatoia su un sito: lettere e Ctrl+A battuti subito selezionano il testo della casella della chat, non la pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const p = await preparaLaPagina(app, openTab, testServer);
  expect(await scorciatoiaPoi(app, p, 0, ['c', 'i', 'a', 'o', 'Ctrl+A'])).toBe(false);
  const chat = await laChat(app);
  await expect.poll(() => casella(chat), { timeout: 8_000 }).toEqual({ valore: 'ciao', da: 0, a: 4 });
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
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.chatAccanto.aperta)).toBe(false);
});

// La chat già aperta con la tastiera tornata al sito: la scorciatoia gliela riporta invece di chiuderla, subito.
test('Aiuto già aperto e fuoco tornato al sito: la scorciatoia e poi lettere e Ctrl+V vanno nella casella della chat, subito', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const p = await preparaLaPagina(app, openTab, testServer);
  await scorciatoiaPoi(app, p, 0, []);
  const chat = await laChat(app);
  await p.waitForTimeout(1500);
  for (let giro = 1; giro <= 3; giro += 1) {
    await test.step(`tentativo ${giro}`, async () => {
      await chat.evaluate(() => { const t = document.getElementById('input'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); });
      await fuocoAlSito(app, p);
      await p.focus('#campo');
      await p.evaluate(() => { window.__eventi = []; });
      await scorciatoiaPoi(app, p, 0, ['x', 'y', 'Ctrl+V']);
      await expect.poll(async () => (await casella(chat))?.valore, { timeout: 800, message: 'senza un secondo di attesa' }).toBe(`xy${TESTO}`);
      await p.waitForTimeout(1500);
      expect((await casella(chat))?.valore, 'niente si perde né si raddoppia').toBe(`xy${TESTO}`);
      expect(await visto(p), 'il sito non riceve i tasti').toEqual([]);
      expect(await p.inputValue('#campo')).toBe('del sito');
      expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.chatAccanto.aperta)).toBe(true);
    });
  }
});
