// Verifica #798.7 giro 1: un riquadro della stessa origine dentro un'ombra ha il rumore della pagina; i sostituti di
// Filo in un riquadro vuoto hanno il prototipo delle funzioni di quel riquadro, come i nativi.
import { test, expect } from '../../fixtures/electron.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

const IMPRONTA = `
  function fnv(s) { var a = 2166136261; for (var i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); }
  function fnvB(b) { var u = new Uint8Array(b), a = 2166136261; for (var i = 0; i < u.length; i++) a = Math.imul(a ^ u[i], 16777619) >>> 0; return a.toString(16); }
  function scena(doc) { var c = doc.createElement('canvas'); c.width = 80; c.height = 40; var x = c.getContext('2d');
    x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24); return c; }
`;

async function letture(urls) {
  const c = scena(document);
  const blobDi = (W, cv) => new Promise((res) => { try { W.HTMLCanvasElement.prototype.toBlob.call(cv, (b) => b.arrayBuffer().then((a) => res(fnvB(a)))); } catch (e) { res('errore ' + e.message); } });
  const out = { pagina: fnv(c.toDataURL()), paginaBlob: await blobDi(window, c) };
  const daQui = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const carica = (f) => new Promise((res) => { f.addEventListener('load', () => res(), { once: true }); setTimeout(res, 8000); });
  const ombra = () => { const h = document.createElement('div'); document.body.appendChild(h); return h.attachShadow({ mode: 'open' }); };
  // Fuori dall'ombra, per confronto.
  { const f = document.createElement('iframe'); f.src = urls.fuori; const p = carica(f); document.body.appendChild(f); await p;
    out.fuori = daQui(f.contentWindow); }
  // Scritto dentro l'ombra.
  { const r = ombra(); r.innerHTML = `<iframe src="${urls.scritto}"></iframe>`; const f = r.querySelector('iframe'); await carica(f);
    out.scritto = daQui(f.contentWindow); out.scrittoBlob = await blobDi(f.contentWindow, c);
    out.scrittoSuo = fnv(scena(f.contentDocument).toDataURL()); }
  // Creato a parte e aggiunto all'ombra.
  { const r = ombra(); const f = document.createElement('iframe'); f.src = urls.aggiunto; const p = carica(f); r.appendChild(f); await p;
    out.aggiunto = daQui(f.contentWindow); }
  // Vuoto nell'ombra, poi un indirizzo del sito.
  { const r = ombra(); const f = document.createElement('iframe'); r.appendChild(f); const p = carica(f); f.src = urls.dopo; await p;
    out.dopo = daQui(f.contentWindow); }
  // Vuoto nell'ombra, poi srcdoc.
  { const r = ombra(); const f = document.createElement('iframe'); r.appendChild(f); const p = carica(f); f.srcdoc = '<p>x</p>'; await p;
    out.srcdoc = daQui(f.contentWindow); }
  return out;
}

test('r1 un riquadro della stessa origine dentro un\'ombra esporta il canvas della pagina col rumore', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const vuota = '<!doctype html><meta charset="utf-8"><body><p>riquadro</p></body>';
  const urls = { fuori: testServer.html(vuota), scritto: testServer.html(vuota), aggiunto: testServer.html(vuota), dopo: testServer.html(vuota) };
  const pagina = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}</script></head><body></body></html>`);
  const page = await openTab(pagina);
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
  const on = await page.evaluate(letture, urls);
  await setFpMode(openTab, 'off');
  await page.goto(pagina + '?off');
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
  const off = await page.evaluate(letture, urls);
  console.log(JSON.stringify({ on, off }));
  expect(on.pagina).not.toBe(off.pagina);
  expect(on.fuori, 'fuori dall\'ombra').toBe(on.pagina);
  for (const k of ['scritto', 'aggiunto', 'dopo', 'srcdoc']) expect.soft(on[k], `${k}: col rumore della pagina`).toBe(on.pagina);
  expect.soft(on.scrittoBlob, 'scritto, come file: col rumore della pagina').toBe(on.paginaBlob);
});

async function lettureStrane(urls) {
  const c = scena(document);
  const out = { pagina: fnv(c.toDataURL()) };
  const oc = new OffscreenCanvas(80, 40); const ox = oc.getContext('2d'); ox.fillStyle = '#1e90ff'; ox.fillRect(0, 0, 80, 40); ox.fillStyle = '#000'; ox.font = '16px sans-serif'; ox.fillText('filo', 4, 24);
  out.paginaOff = fnvB(await (await oc.convertToBlob()).arrayBuffer());
  const daQui = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const carica = (f) => new Promise((res) => { f.addEventListener('load', () => res(), { once: true }); setTimeout(res, 8000); });
  // Ombra chiusa.
  { const h = document.createElement('div'); document.body.appendChild(h); const r = h.attachShadow({ mode: 'closed' });
    const f = document.createElement('iframe'); f.src = urls.chiusa; const p = carica(f); r.appendChild(f); await p; out.chiusa = daQui(f.contentWindow);
    try { out.chiusaOff = fnvB(await (await f.contentWindow.OffscreenCanvas.prototype.convertToBlob.call(oc)).arrayBuffer()); } catch (e) { out.chiusaOff = 'errore ' + e.message; } }
  // Ombra dentro un'ombra.
  { const h = document.createElement('div'); document.body.appendChild(h); const r = h.attachShadow({ mode: 'open' });
    const h2 = document.createElement('span'); r.appendChild(h2); const r2 = h2.attachShadow({ mode: 'open' });
    const f = document.createElement('iframe'); f.src = urls.doppia; const p = carica(f); r2.appendChild(f); await p; out.doppia = daQui(f.contentWindow); }
  // Un documento blob della pagina, nell'ombra.
  { const h = document.createElement('div'); document.body.appendChild(h); const r = h.attachShadow({ mode: 'open' });
    const u = URL.createObjectURL(new Blob(['<!doctype html><p>blob</p>'], { type: 'text/html' }));
    const f = document.createElement('iframe'); f.src = u; const p = carica(f); r.appendChild(f); await p; out.blob = daQui(f.contentWindow); }
  // Spostato dal documento a un'ombra dopo il carico: ricarica.
  { const f = document.createElement('iframe'); f.src = urls.spostato; let p = carica(f); document.body.appendChild(f); await p;
    const h = document.createElement('div'); document.body.appendChild(h); const r = h.attachShadow({ mode: 'open' });
    p = carica(f); r.appendChild(f); await p; out.spostato = daQui(f.contentWindow); }
  // Nell'ombra, poi naviga da sé a un'altra pagina del sito.
  { const h = document.createElement('div'); document.body.appendChild(h); const r = h.attachShadow({ mode: 'open' });
    const f = document.createElement('iframe'); f.src = urls.naviga; let p = carica(f); r.appendChild(f); await p;
    p = carica(f); f.contentWindow.location.href = urls.navigato; await p; out.naviga = daQui(f.contentWindow); }
  // Un riquadro della pagina che ha un'ombra con un riquadro del sito.
  { const f = document.createElement('iframe'); f.src = urls.annidato; const p = carica(f); document.body.appendChild(f); await p;
    const t0 = Date.now(); while (!f.contentWindow.__dentro && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50));
    out.annidato = f.contentWindow.__dentro ? daQui(f.contentWindow.__dentro) : 'nessun riquadro'; }
  // Ombra dichiarata nell'HTML.
  out.dichiarata = window.__dich ? daQui(window.__dich) : 'nessun riquadro';
  return out;
}

test('r1 porte strane: ombra chiusa, doppia, dichiarata, blob, spostato, navigato, annidato, privacy massima', async ({ openTab, testServer }) => {
  test.setTimeout(150_000);
  const vuota = '<!doctype html><meta charset="utf-8"><body><p>riquadro</p></body>';
  const k = ['chiusa', 'doppia', 'spostato', 'naviga', 'navigato'];
  const urls = Object.fromEntries(k.map((x) => [x, testServer.html(vuota)]));
  const figlio = testServer.html(vuota);
  urls.annidato = testServer.html(`<!doctype html><meta charset="utf-8"><body><script>
    var h = document.createElement('div'); document.body.appendChild(h); var r = h.attachShadow({ mode: 'open' });
    var f = document.createElement('iframe'); f.onload = function () { window.__dentro = f.contentWindow; }; f.src = ${JSON.stringify(figlio)}; r.appendChild(f);
  </script></body>`);
  const dich = testServer.html(vuota);
  const pagina = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}</script></head><body>
    <div id="d"><template shadowrootmode="open"><iframe src="${dich}"></iframe></template></div>
    <script>window.addEventListener('load', function () { window.__dich = document.getElementById('d').shadowRoot.querySelector('iframe').contentWindow; });</script>
    </body></html>`);
  const leggi = async (suffisso) => {
    const page = await openTab(pagina + suffisso);
    await page.waitForFunction(() => document.readyState === 'complete' && window.__dich, null, { timeout: 10_000 });
    return page.evaluate(lettureStrane, urls);
  };
  const on = await leggi('');
  await setFpMode(openTab, 'privacy');
  const priv = await leggi('?privacy');
  await setFpMode(openTab, 'off');
  const off = await leggi('?off');
  console.log(JSON.stringify({ on, priv, off }));
  expect(on.pagina).not.toBe(off.pagina);
  for (const [modo, r] of [['automatico', on], ['privacy', priv]]) {
    for (const x of ['chiusa', 'doppia', 'blob', 'spostato', 'naviga', 'annidato', 'dichiarata']) expect.soft(r[x], `${modo} ${x}`).toBe(r.pagina);
    expect.soft(r.chiusaOff, `${modo} chiusa, OffscreenCanvas`).toBe(r.paginaOff);
  }
});

async function lettureSpostati(urls) {
  const c = scena(document);
  const out = { pagina: fnv(c.toDataURL()) };
  const daQui = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const carica = (f) => new Promise((res) => { f.addEventListener('load', () => res(), { once: true }); setTimeout(() => res('scaduto'), 8000); });
  const ombra = () => { const h = document.createElement('div'); document.body.appendChild(h); return h.attachShadow({ mode: 'open' }); };
  const prova = async (nome, dove, url) => {
    const f = document.createElement('iframe'); f.src = url; let p = carica(f); document.body.appendChild(f); await p;
    const r = dove(); p = carica(f); r.appendChild(f); out[nome + 'Carico'] = (await p) || 'ok';
    out[nome] = daQui(f.contentWindow);
    try { out[nome + 'Suo'] = fnv(scena(f.contentDocument).toDataURL()); } catch (e) { out[nome + 'Suo'] = 'errore ' + e.message; }
  };
  await prova('nelDocumento', () => { const d = document.createElement('div'); document.body.appendChild(d); return d; }, urls.a);
  await prova('nellOmbra', ombra, urls.b);
  // Creato, aggiunto all'ombra e preso per indice prima del carico.
  { const r = ombra(); const f = document.createElement('iframe'); f.src = urls.c; const p = carica(f); r.appendChild(f); const w = window[window.length - 1];
    await p; out.indiceOmbra = daQui(w); try { out.indiceOmbraSuo = fnv(scena(f.contentDocument).toDataURL()); } catch (e) { out.indiceOmbraSuo = 'errore ' + e.message; } }
  return out;
}

test('r1 un riquadro della stessa origine spostato in un\'ombra dopo il carico', async ({ openTab, testServer }) => {
  test.setTimeout(150_000);
  const vuota = '<!doctype html><meta charset="utf-8"><body><p>riquadro</p></body>';
  const urls = { a: testServer.html(vuota), b: testServer.html(vuota), c: testServer.html(vuota) };
  const pagina = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}</script></head><body></body></html>`);
  const leggi = async (s) => { const page = await openTab(pagina + s); await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 }); return page.evaluate(lettureSpostati, urls); };
  const on = await leggi('');
  await setFpMode(openTab, 'off');
  const off = await leggi('?off');
  console.log(JSON.stringify({ on, off }));
  for (const x of ['nelDocumento', 'nellOmbra', 'indiceOmbra']) expect.soft(on[x], x).toBe(on.pagina);
});

async function prototipi() {
  const f = document.createElement('iframe');
  document.body.appendChild(f);
  const w = f.contentWindow;
  const D = Object.getOwnPropertyDescriptor;
  const casi = {
    contentWindow: D(w.HTMLIFrameElement.prototype, 'contentWindow').get,
    contentDocument: D(w.HTMLIFrameElement.prototype, 'contentDocument').get,
    appendChild: w.Node.prototype.appendChild,
    append: w.Element.prototype.append,
    innerHTML: D(w.Element.prototype, 'innerHTML').set,
    attachShadow: w.Element.prototype.attachShadow,
    toString: w.Function.prototype.toString,
    open: w.open,
    getContext: w.HTMLCanvasElement.prototype.getContext,
    toDataURL: w.HTMLCanvasElement.prototype.toDataURL,
    push: w.Array.prototype.push,
  };
  const out = {};
  for (const k of Object.keys(casi)) {
    const g = casi[k];
    out[k] = typeof g === 'function' && Object.getPrototypeOf(g) === w.Function.prototype && g instanceof w.Function;
  }
  return out;
}

test('r2 i sostituti di Filo in un riquadro vuoto sono funzioni di quel riquadro, come i nativi', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const pagina = testServer.html('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
  const page = await openTab(pagina);
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
  const on = await page.evaluate(prototipi);
  await setFpMode(openTab, 'off');
  await page.goto(pagina + '?off');
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
  const off = await page.evaluate(prototipi);
  console.log(JSON.stringify({ on, off }));
  for (const [modo, r] of [['acceso', on], ['Off', off]]) {
    for (const k of Object.keys(r)) expect.soft(r[k], `${modo}: ${k} è una funzione del riquadro`).toBe(true);
  }
});
