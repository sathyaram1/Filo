// #3423.1 giro 5: esplorazione, stampa le misure (esce nel commit della critica).
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const LAVORA = (evento) => `<script>addEventListener("${evento}",()=>{const f=performance.now()+3500;while(performance.now()<f);},true)</script>`;

async function sito({ intanto = '', dopo = 9000, fine = '<h1>nuova</h1>', apri = 'mousedown', testa = '' }) {
  const s = { ricevuti: [], aperte: 0, vis: [] };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti.push(req.url.slice(6)); res.end('ok'); return; }
    if (req.url.startsWith('/vis')) { s.vis.push(req.url.slice(5)); res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    if (!req.url.startsWith('/arrivo')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write(`<!doctype html><meta charset="utf-8"><title>arrivo</title>${testa}`
      + `<script>fetch("/vis?inizio-"+document.visibilityState);addEventListener("visibilitychange",()=>fetch("/vis?"+document.visibilityState),true);
      for (const t of ["mousedown", "mouseup", "click", "keydown"]) addEventListener(t, (e) => { fetch("/clic?"+t+Math.round(performance.now())); if (t === ${JSON.stringify(apri)}) window.open("/aperta"); }, true)</script>` + ' '.repeat(4096) + intanto);
    setTimeout(() => res.end(fine), dopo);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  s.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return s;
}

function gesti(app, { dopo, tieni = 15, poi = 600, x = 80, y = 80, bottone = 'left' }) {
  return app.evaluate(async ({ BrowserWindow }, { dopo, tieni, poi, x, y, bottone }) => {
    const w = BrowserWindow.getAllWindows().find((k) => k._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const pausa = (n) => new Promise((r) => setTimeout(r, n));
    const clic = async (t, X, Y, button) => {
      wc.sendInputEvent({ type: 'mouseDown', x: X, y: Y, button, clickCount: 1 }); await pausa(t);
      wc.sendInputEvent({ type: 'mouseUp', x: X, y: Y, button, clickCount: 1 });
    };
    const arrivo = new Promise((r) => wc.once('did-navigate', r));
    await clic(15, 80, 80, 'left');
    await arrivo;
    const t0 = Date.now();
    await pausa(Math.max(0, dopo - (Date.now() - t0)));
    await clic(tieni, x, y, bottone);
    const b = (await wc.capturePage()).toBitmap();
    let colorati = 0;
    for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) colorati++;
    await pausa(poi);
    return colorati;
  }, { dopo, tieni, poi, x, y, bottone });
}

const T = '<body style="margin:0">';
const CASI = [
  // [nome, opzioni sito, gesto, atteso]
  ['pressione sul bianco, disegna, rilascio 200ms dopo, apre al mouseup', { intanto: T, dopo: 1000, apri: 'mouseup' }, { dopo: 900, tieni: 300 }, 0],
  ['pressione sul bianco, disegna, rilascio, apre al click', { intanto: T, dopo: 1000, apri: 'click' }, { dopo: 900, tieni: 300 }, 0],
  ['rilascio oltre i 4s, apre al click', { intanto: T, apri: 'click' }, { dopo: 3800, tieni: 400 }, 0],
  ['rilascio oltre i 4s, apre al mouseup', { intanto: T, apri: 'mouseup' }, { dopo: 3800, tieni: 400 }, 0],
  ['doppio clic lento 700ms schermo bianco', { intanto: T, apri: 'click' }, { dopo: 700 }, 0],
  ['visibile, 100ms dopo il disegno', { intanto: T, dopo: 1000, apri: 'click' }, { dopo: 1100 }, 1],
  ['visibile, 200ms dopo il disegno', { intanto: T, dopo: 1000, apri: 'click' }, { dopo: 1200 }, 1],
  ['visibile, 350ms dopo il disegno', { intanto: T, dopo: 1000, apri: 'click' }, { dopo: 1350 }, 1],
  ['testo piccolo grigio in un angolo', { intanto: `${T}<div style="position:fixed;right:20px;bottom:20px;font-size:10px;color:#999">ok</div>`, apri: 'click' }, { dopo: 1500 }, 1],
  ['una riga sottile chiara', { intanto: `${T}<div style="margin-top:200px;height:1px;background:#ddd"></div>`, apri: 'click' }, { dopo: 1500 }, 1],
  ['schema scuro vuoto', { testa: '<style>:root{color-scheme:dark}</style>', intanto: T, apri: 'click' }, { dopo: 1200 }, '?'],
  ['pressione lunga su pagina visibile', { intanto: `${T}<h1>ciao</h1>`, apri: 'click' }, { dopo: 1500, tieni: 1500 }, 1],
];

for (const [nome, s0, g, atteso] of CASI) {
  test(`esplora ${nome}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    const righe = [];
    for (let k = 0; k < 4; k++) {
      const s = await sito(s0);
      try {
        await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
        const colorati = await gesti(app, g);
        righe.push(`aperte=${s.aperte} colorati=${colorati} eventi=${s.ricevuti.join(',')}`);
      } finally { await s.chiudi(); }
    }
    console.log(`@@ ${nome} (atteso ${atteso})\n@@   ${righe.join('\n@@   ')}`);
    expect(righe.length).toBe(4);
  });
}

test('esplora scheda aperta dietro: visibilità e clic dopo il passaggio', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  for (const attesa of [300, 1500]) for (let k = 0; k < 3; k++) {
    const s = await sito({ intanto: `${T}<h1>ciao</h1>`, dopo: 200, apri: 'click' });
    try {
      await testServer.openReady(openTab, '<h1>davanti</h1>');
      const r = await app.evaluate(async ({ BrowserWindow }, { url, attesa }) => {
        const w = BrowserWindow.getAllWindows().find((k) => k._filoTabs);
        const tm = w._filoTabs; const pausa = (n) => new Promise((r) => setTimeout(r, n));
        const prima = tm.activeId;
        const nomi = Object.getOwnPropertyNames(Object.getPrototypeOf(tm)).filter((n) => /open|create|activ|switch/i.test(n));
        const f = tm.createTab || tm.openTab || tm.create;
        const t = await f.call(tm, url, { active: false, background: true, activate: false });
        await pausa(attesa);
        const tab = tm.tabs.find((x) => String(x.view.webContents.getURL()).startsWith(url)) || t;
        const attivaPrima = tm.activeId === prima;
        (tm.activate || tm.activateTab || tm.switchTo).call(tm, tab.id);
        await pausa(400);
        const wc = tab.view.webContents;
        for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); }
        await pausa(700);
        return { nomi, attivaPrima };
      }, { url: s.url, attesa });
      console.log(`@@ dietro ${attesa}: aperte=${s.aperte} eventi=${s.ricevuti} vis=${s.vis} ${k ? '' : JSON.stringify(r)}`);
    } catch (e) { console.log('@@ errore', e.message.slice(0, 400)); } finally { await s.chiudi(); }
  }
});

test('esplora2 porte dopo i quattro secondi: menu, Invio tenuto, tema scuro', async ({ app, openTab, testServer }) => {
  test.setTimeout(240000);
  const porte = {
    'tasto destro, sito che lavora': { intanto: `${T}${LAVORA('mousedown')}`, bottone: 'right', dopo: 1200, poi: 4500 },
    'Invio tenuto': { intanto: T, tasto: true, dopo: 3600, poi: 1200 },
    'schema chiaro/scuro, sistema scuro, vuoto': { testa: '<meta name="color-scheme" content="light dark">', intanto: T, dopo: 1200, poi: 500, scuro: true },
    'nessuno schema, sistema scuro, vuoto': { intanto: T, dopo: 1200, poi: 500, scuro: true },
  };
  for (const [nome, o] of Object.entries(porte)) for (let k = 0; k < 3; k++) {
    const s = await sito({ ...o, dopo: 12000, apri: o.tasto ? 'keydown' : 'mousedown' });
    try {
      await app.evaluate(({ nativeTheme }, scuro) => { nativeTheme.themeSource = scuro ? 'dark' : 'system'; globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya']); }, Boolean(o.scuro));
      await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
      const colorati = await app.evaluate(async ({ BrowserWindow }, { dopo, poi, bottone = 'left', tasto }) => {
        const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
        const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
        const pausa = (n) => new Promise((r) => setTimeout(r, n));
        const clic = async (button) => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button, clickCount: 1 }); await pausa(15); } };
        const arrivo = new Promise((r) => wc.once('did-navigate', r));
        await clic('left'); await arrivo; await pausa(dopo);
        const b = (await wc.capturePage()).toBitmap();
        let n = 0; for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) n++;
        if (tasto) { wc.focus(); for (let i = 0; i < 25; i++) { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return', modifiers: i ? ['isAutoRepeat'] : [] }); await pausa(33); } wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); } else await clic(bottone);
        await pausa(poi);
        await wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
        return n;
      }, o);
      const diz = await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
      console.log(`@@ ${nome}: colorati=${colorati} aperte=${s.aperte} dizionario=${JSON.stringify(diz)} eventi=${s.ricevuti.slice(0, 4)}..${s.ricevuti.length}`);
    } finally { await s.chiudi(); }
  }
});

test('esplora indietro e avanti, clic subito', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  for (const ms of [150, 300, 600]) for (let k = 0; k < 3; k++) {
    const s = await sito({ intanto: `${T}<h1>ciao</h1>`, dopo: 100, apri: 'click' });
    try {
      const p = await openTab(s.url);
      await p.waitForTimeout(500);
      await p.goto(testServer.html('<h1>altra</h1>'));
      await app.evaluate(async ({ BrowserWindow }, ms) => {
        const w = BrowserWindow.getAllWindows().find((k) => k._filoTabs);
        const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
        const pausa = (n) => new Promise((r) => setTimeout(r, n));
        const a = new Promise((r) => wc.once('did-navigate', r));
        wc.navigationHistory.goBack(); await a; await pausa(ms);
        for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); }
        await pausa(600);
      }, ms);
      console.log(`@@ indietro ${ms}: aperte=${s.aperte} eventi=${s.ricevuti} vis=${s.vis}`);
    } finally { await s.chiudi(); }
  }
});
