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
