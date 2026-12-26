// #3423.1 giro 3 — esplorazione: per ogni pagina, quanti punti colorati c'erano a schermo al clic e se il clic è valso.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// Un'immagine grande in BMP: 800x600 rossa, che arriva a metà e si ferma.
function bmp(w, h) {
  const riga = Math.ceil((w * 3) / 4) * 4;
  const b = Buffer.alloc(54 + riga * h, 0x40);
  b.write('BM', 0); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(0, 6); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14);
  b.writeInt32LE(w, 18); b.writeInt32LE(-h, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28); b.writeUInt32LE(0, 30);
  b.writeUInt32LE(riga * h, 34);
  return b;
}

async function sito(intanto, { tipo = 'text/html; charset=utf-8', testa = true, coda = '<h1>fine</h1>', attesa = 7000 } = {}) {
  const s = { ricevuti: 0, aperte: 0, sfondo: 0, altre: [] };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti++; res.setHeader('access-control-allow-origin', '*'); res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    if (req.url.startsWith('/sfondo')) { s.sfondo++; res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }); res.end(PNG); return; }
    if (req.url.startsWith('/meta.bmp')) { const b = bmp(800, 600); res.writeHead(200, { 'Content-Type': 'image/bmp', 'Content-Length': b.length }); res.write(b.subarray(0, b.length * 0.7)); setTimeout(() => res.end(b.subarray(b.length * 0.7)), 7000); return; }
    if (req.url.startsWith('/lento')) { setTimeout(() => { res.writeHead(404); res.end(); }, 5000); return; }
    if (req.url.startsWith('/riquadro')) { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<body style="margin:0;background:#fff"><h1>riquadro</h1><script>addEventListener("mousedown",()=>fetch("/clic"),true)</script>'); return; }
    if (req.url.startsWith('/favicon')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': tipo });
    res.write(testa ? '<!doctype html><meta charset="utf-8"><title>arrivo</title>'
      + '<script>addEventListener("mousedown", () => { fetch("/clic"); }, true)</script>' + ' '.repeat(4096) + intanto : intanto);
    setTimeout(() => res.end(coda), attesa);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.porta = server.address().port;
  s.url = `http://sito-pubblico.test:${s.porta}/arrivo`;
  s.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return s;
}

function dueClic(app, { dopo = 1500, tieni = 15 } = {}) {
  return app.evaluate(async ({ BrowserWindow }, { dopo, tieni }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const pausa = (n) => new Promise((r) => setTimeout(r, n));
    const clic = async (t) => {
      wc.sendInputEvent({ type: 'mouseDown', x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(t);
      wc.sendInputEvent({ type: 'mouseUp', x: 80, y: 80, button: 'left', clickCount: 1 });
    };
    const arrivo = new Promise((r) => wc.once('did-navigate', r));
    await clic(15);
    await arrivo;
    const t0 = Date.now();
    await pausa(dopo - 250);
    let colorati = -1;
    const foto = wc.capturePage().then((i) => { const b = i.toBitmap(); colorati = 0; for (let k = 0; k < b.length; k += 4) if (Math.min(b[k], b[k + 1], b[k + 2]) < 250) colorati++; });
    await Promise.race([foto, pausa(240)]);
    await pausa(Math.max(0, dopo - (Date.now() - t0)));
    const quando = Date.now() - t0;
    await clic(tieni);
    await pausa(400);
    const gesto = require('node:module') && wc._filoGestoAlle ? Date.now() - wc._filoGestoAlle : 0;
    await wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]).catch(() => {});
    return { colorati, quando, gesto };
  }, { dopo, tieni }).catch((e) => ({ errore: String(e).slice(0, 200) }));
}

const CASI = {
  'controllo testo': ['<body><p>testo</p>'],
  'controllo vuoto': ['<body><div id=r></div>'],
  'schema scuro senza fondo': ['<style>:root{color-scheme:dark}</style><body><h1>testo chiaro su fondo scuro del browser</h1><p>altro testo</p>'],
  'solo ::before': ['<style>body::before{content:"Caricamento in corso";font-size:40px;color:#222}</style><body>'],
  'fondo su ::before': ['<style>body::before{content:"";position:fixed;inset:0;background:#123}</style><body>'],
  'rotella ::after': ['<style>.l::after{content:"";display:block;width:80px;height:80px;border:8px solid #333;border-radius:50%}</style><body><div class=l></div>'],
  'ombra chiusa': ['<body><div></div><script>document.querySelector("div").attachShadow({mode:"closed"}).innerHTML="<p>testo</p><button>vai</button>"</script>'],
  'immagine a meta': ['<body style="margin:0"><img src="/meta.bmp">'],
  'riquadro di altri': (p) => `<body style="margin:0"><iframe src="http://altro-sito.test:${p}/riquadro" style="border:0;width:100vw;height:100vh"></iframe>`,
  'riquadro stesso sito': ['<body style="margin:0"><iframe src="/riquadro" style="border:0;width:100vw;height:100vh"></iframe>'],
  'solo ombra box-shadow': ['<body><div style="margin:20px;width:300px;height:200px;border-radius:8px;box-shadow:0 0 20px rgba(0,0,0,.6)"></div>'],
  'testo in video': ['<body><video width=600 height=400 poster="data:image/svg+xml,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'60\' height=\'40\'><rect width=\'60\' height=\'40\' fill=\'red\'/></svg>"></video>'],
  'elenco con soli punti': ['<body><ul><li><li></ul>'],
  'testo bianco su fondo di ::before': ['<style>.h{position:relative;z-index:0;color:#fff;font-size:50px}.h::before{content:"";position:absolute;inset:0;background:#024;z-index:-1}</style><body><div class=h>Benvenuto</div>'],
  'testo sotto velo sfumato': ['<body><h1>nuova</h1><div style="position:fixed;inset:0;background:rgba(255,255,255,.92)"></div>'],
  'maschera': ['<body><i style="display:block;width:200px;height:200px;background:#333;-webkit-mask:url(data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'10\' height=\'10\'%3E%3Crect width=\'10\' height=\'10\'/%3E%3C/svg%3E)"></i>'],
};

test.describe.configure({ timeout: 400000 });

test('esplora le pagine', async ({ app, openTab, testServer }) => {
  const righe = [];
  for (const [nome, v] of Object.entries(CASI)) {
    let r = null;
    for (let giro = 0; giro < 4; giro++) {
      const s = await sito('', {});
      await s.chiudi();
      const vero = typeof v === 'function' ? await (async () => { const x = await sito('PORTA'); return x; })() : await sito(v[0]);
      if (typeof v === 'function') {
        await vero.chiudi();
        const x = await sito('');
        await x.chiudi();
      }
      const usa = typeof v === 'function' ? await sitoConPorta(v) : vero;
      try {
        await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
        await testServer.openReady(openTab, `<a href="${usa.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
        const c = await dueClic(app);
        const diz = await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
        r = { ...c, ricevuti: usa.ricevuti, valso: diz === null };
        if (usa.ricevuti) break;
      } finally { await usa.chiudi(); }
    }
    righe.push(`${nome}: ${JSON.stringify(r)}`);
    console.log('ESPLORA', righe.at(-1));
  }
  expect(righe.length).toBeGreaterThan(0);
});

async function sitoConPorta(f) {
  // Il documento vuole la porta del suo server: si apre, si legge, e il testo si costruisce alla richiesta.
  let testo = '';
  const s = await sito({ toString: () => testo });
  testo = f(s.porta);
  return s;
}

test('le richieste in più per lo sfondo', async ({ app, openTab, testServer }) => {
  const s = await sito('<body style="background:url(/sfondo.png)"><div id=r style="width:300px;height:300px;background:url(/sfondo2.png)"></div>');
  try {
    await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    await dueClic(app, { dopo: 2500 });
    console.log('ESPLORA sfondi richiesti (2 attesi):', s.sfondo);
  } finally { await s.chiudi(); }
});

test('la pressione a cavallo dei quattro secondi', async ({ app, openTab, testServer }) => {
  for (const [dopo, tieni] of [[3850, 300], [3700, 500], [3850, 300]]) {
    const s = await sito('<body><div id=r></div>');
    try {
      await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
      await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
      const c = await dueClic(app, { dopo, tieni });
      const diz = await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
      console.log('ESPLORA cavallo', dopo, tieni, JSON.stringify(c), 'ricevuti', s.ricevuti, 'valso', diz === null);
    } finally { await s.chiudi(); }
  }
});

test('il sito lavora dentro la pressione: il collegamento sotto apre una finestra', async ({ app, openTab, testServer }) => {
  for (let giro = 0; giro < 4; giro++) {
    const s = await sito('<body style="margin:0"><a href="/aperta" target="_blank" style="position:fixed;inset:0"></a><script>addEventListener("pointerdown",()=>{const f=performance.now()+3500;while(performance.now()<f);},true)</script>');
    try {
      await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
      const c = await dueClic(app, { dopo: 1200 });
      await new Promise((r) => setTimeout(r, 4500));
      console.log('ESPLORA lavora nella pressione', JSON.stringify(c), 'ricevuti', s.ricevuti, 'aperte', s.aperte);
      if (s.ricevuti) break;
    } finally { await s.chiudi(); }
  }
});

test('costo su una pagina lunga coperta da un telo bianco', async ({ app, openTab, testServer }) => {
  const righe = Array.from({ length: 20000 }, (_, i) => `<div class="r"><b>${i}</b> <span>testo della riga</span></div>`).join('');
  const s = await sito(`<body><div style="position:fixed;inset:0;background:#fff;z-index:9"></div>${righe}<script>{let p=performance.now();self.buchi=[];const g=()=>{const o=performance.now();if(o-p>60)buchi.push(Math.round(o-p));p=o;requestAnimationFrame(g)};g()}</script>`);
  try {
    await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    const buchi = await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const arrivo = new Promise((r) => wc.once('did-navigate', r));
      for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 });
      await arrivo;
      await new Promise((r) => setTimeout(r, 6000));
      return wc.executeJavaScript('self.buchi');
    });
    console.log('ESPLORA buchi fra fotogrammi (ms):', JSON.stringify(buchi));
  } finally { await s.chiudi(); }
});

test('una scheda nuova aperta da un collegamento: il sito arrivato senza alcun clic suo', async ({ app, openTab, testServer }) => {
  const s = await sito('<body><div id=r></div>');
  try {
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    await testServer.openReady(openTab, `<a href="${s.url}" target="_blank" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    const r = await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const tm = w._filoTabs;
      const prima = tm.activeId;
      const wc = tm.tabs.find((t) => t.id === prima).view.webContents;
      for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 });
      await new Promise((r) => setTimeout(r, 1500));
      const nuovo = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
      const url = nuovo.getURL();
      const e = await nuovo.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]).catch((x) => String(x));
      return { stessa: tm.activeId === prima, url, e };
    });
    const diz = await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
    console.log('ESPLORA scheda nuova', JSON.stringify(r), 'cancellato', diz === null);
  } finally { await s.chiudi(); }
});
