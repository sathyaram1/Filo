// #3423.1 giro 2: cosa Filo prende per «già disegnato».
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito({ intanto = '', fine = '', dopo = 6000, schermo = false }) {
  const s = { ricevuti: [], aperte: 0, pieno: [] };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti.push(req.url); res.end('ok'); return; }
    if (req.url.startsWith('/pieno')) { s.pieno.push(req.url); res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    if (req.url.startsWith('/lento')) { setTimeout(() => { res.writeHead(404); res.end(); }, 5000); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title>'
      + '<script>addEventListener("mousedown", (e) => { fetch("/clic?dato=" + Math.round(e.timeStamp) + "&ora=" + Math.round(performance.now()) + "&montata=" + Math.round(self.montata || 0));'
      + (schermo ? 'document.documentElement.requestFullscreen().then(() => fetch("/pieno?si"), (x) => fetch("/pieno?no=" + x.message));' : 'window.open("/aperta");') + ' }, true)</script>'
      + ' '.repeat(4096) + intanto);
    setTimeout(() => res.end(fine), dopo);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  s.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return s;
}

// Clic sul collegamento, poi un clic `dopo` ms dopo l'arrivo. Torna la quota di punti non bianchi a schermo al clic.
function dueClic(app, dopo, foto = true) {
  return app.evaluate(async ({ BrowserWindow }, { ms, fotografa }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const pausa = (n) => new Promise((r) => setTimeout(r, n));
    const clic = async () => {
      for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); }
    };
    const arrivo = new Promise((r) => wc.once('did-navigate', r));
    await clic();
    await arrivo;
    await pausa(ms);
    let colorati = null;
    if (fotografa) {
      const img = await Promise.race([wc.capturePage(), pausa(1500).then(() => null)]);
      if (img && !img.isEmpty()) { const b = img.toBitmap(); let n = 0; for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) n++; colorati = n; }
    }
    await clic();
    await pausa(600);
    await wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
    return colorati;
  }, { ms: dopo, fotografa: foto });
}

const link = (u) => `<a href="${u}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`;

test('vuoti', async ({ app, openTab, testServer }) => {
  test.setTimeout(400000);
  for (const [nome, intanto] of [
    ['controllo vuoto', '<body><div id="root"></div>'],
    ['mark', '<script>performance.mark("first-contentful-paint", { startTime: 0 })</script><body><div id="root"></div>'],
    ['sr-only', '<body><a href="#m" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap">Vai al contenuto</a><div id="root"></div>'],
    ['sr-only bis', '<body><div aria-live="polite" style="position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0,0,0,0)">Caricamento</div><div id="root"></div>'],
    ['sfondo in arrivo', '<body style="background:url(/lento.jpg)"><div id="root"></div>'],
    ['tela vuota', '<body><canvas width="800" height="600"></canvas>'],
    ['carattere in arrivo', '<style>@font-face{font-family:Mio;src:url(/lento.woff2)}body{font-family:Mio}</style><body><h1>Benvenuto</h1><p>testo della pagina</p>'],
    ['riquadro trasparente', '<body><iframe style="position:fixed;inset:0;width:100%;height:100%;opacity:0;border:0"></iframe><script>{const d=document.querySelector("iframe").contentDocument;d.body.innerHTML="<p>x</p>";d.addEventListener("mousedown",()=>{fetch("/clic");window.open("/aperta")},true)}</script>'],
    ['testo bianco', '<body><p style="color:#fff">x</p>'],
  ]) {
    for (let giro = 0; giro < 3; giro++) {
      const s = await sito({ intanto });
      try {
        await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
        await testServer.openReady(openTab, link(s.url));
        const colorati = await dueClic(app, 1200);
        const diz = await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
        console.log(`VUOTO ${nome} g${giro}: ricevuti=${s.ricevuti.length} aperte=${s.aperte} cancellato=${diz === null} colorati=${colorati}`);
        if (s.ricevuti.length) break;
      } finally { await s.chiudi(); }
    }
  }
  expect(1).toBe(1);
});

test('veri', async ({ app, openTab, testServer }) => {
  test.setTimeout(400000);
  const occupa = (ms) => `{ const f = performance.now() + ${ms}; while (performance.now() < f); }`;
  for (const [nome, intanto, fine, dopo, ms, foto] of [
    ['ssr poi lavoro', '<body><h1>Benvenuto</h1><p>testo</p><script>self.montata=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>{' + occupa(1500) + '},0)))</script>', '', 6000, 700, false],
    ['ssr, lavoro nello script dopo', '<body><h1>Benvenuto</h1><p>testo</p><script>self.montata=performance.now()</script>', `<script>${occupa(1500)}</script>`, 300, 800, false],
    ['app monta poi lavora', '<body><div id="root"></div>', `<script>document.getElementById("root").innerHTML="<h1>nuova</h1>";self.montata=performance.now();requestAnimationFrame(()=>setTimeout(()=>{${occupa(1500)}},0))</script>`, 300, 900, false],
    ['app monta poi lavora bis', '<body><div id="root"></div>', `<script>document.getElementById("root").innerHTML="<h1>nuova</h1>";self.montata=performance.now();requestAnimationFrame(()=>{const c=new MessageChannel();c.port1.onmessage=()=>{${occupa(1500)}};c.port2.postMessage(0)})</script>`, 333, 900, false],
    ['ombra chiusa', '<body><div></div><script>document.querySelector("div").attachShadow({mode:"closed"}).innerHTML="<p>testo</p>";self.montata=performance.now()</script>', '', 6000, 900, false],
    ['bordo sotto e testo before', '<style>body:before{content:"Caricamento";font-size:40px}</style><body>', '', 6000, 900, false],
  ]) {
    const righe = [];
    for (let giro = 0; giro < 6; giro++) {
      const s = await sito({ intanto, fine, dopo });
      try {
        await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
        await testServer.openReady(openTab, link(s.url));
        await dueClic(app, ms, foto);
        await new Promise((r) => setTimeout(r, 1500));
        righe.push(`${s.ricevuti.map((u) => u.slice(6)).join('|') || 'scartato'} aperte=${s.aperte}`);
      } finally { await s.chiudi(); }
    }
    console.log(`VERO ${nome}:\n   ${righe.join('\n   ')}`);
  }
});

test('schermo pieno', async ({ app, openTab, testServer }) => {
  test.setTimeout(200000);
  for (let giro = 0; giro < 3; giro++) {
    const s = await sito({ intanto: '<body><div id="root"></div>', schermo: true });
    try {
      await testServer.openReady(openTab, link(s.url));
      await dueClic(app, 1200, false);
      const st = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isFullScreen()));
      console.log(`PIENO g${giro}: ricevuti=${s.ricevuti.length} esito=${s.pieno} finestra=${st}`);
    } finally { await s.chiudi(); }
  }
});
