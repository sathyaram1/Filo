// #798 — Una pagina non aggira la protezione anti-fingerprint leggendo canvas, WebGL e audio con le funzioni di un
// riquadro: vuoto creato da lei, scritto nell'HTML, srcdoc, data:, o dello stesso sito. Ogni lettura coincide con
// quella della pagina ed è diversa da Off; un riquadro di un altro sito resta com'è. Senza la correzione le letture
// dai riquadri coincidono con Off.

import { test, expect } from './fixtures/electron.mjs';
import { guardiaAccesa } from './helpers/guardia.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { createServer } from 'node:http';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

// Lo script di un'impronta, uguale in ogni documento: una scena fissa, letta con le funzioni della sua finestra.
const IMPRONTA = `
  function fnv(s) {
    var a = 2166136261, b = 33554467;
    for (var i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; b = Math.imul(b ^ s.charCodeAt(i), 16777619) >>> 0; }
    return a.toString(16) + b.toString(16);
  }
  function scena(doc) {
    var c = doc.createElement('canvas'); c.width = 80; c.height = 40;
    var x = c.getContext('2d');
    x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40);
    x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24);
    return { c: c, x: x };
  }
  function impronta() { return fnv(scena(document).c.toDataURL()); }
  function manda(chi) { parent.postMessage({ lettura: chi, valore: impronta() }, '*'); }
`;

function documento(chi) {
  return `<!doctype html><meta charset="utf-8"><body><script>${IMPRONTA}manda(${JSON.stringify(chi)});</script></body>`;
}
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

// Tutte le strade insieme, nella pagina: hash di ogni lettura.
async function letture() {
  /* global fnv, scena */
  const attendi = (cond) => new Promise((res) => { const t = () => (cond() ? res() : setTimeout(t, 25)); t(); });
  const hashPx = (a) => fnv(Array.prototype.join.call(a, ','));
  const { c, x } = scena(document);
  const out = { pagina: fnv(c.toDataURL()), paginaPx: hashPx(x.getImageData(0, 0, 80, 40).data) };

  const f = document.createElement('iframe');
  document.body.appendChild(f);
  const W = f.contentWindow;
  out.vuotoToDataURL = fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c));
  out.vuotoScena = fnv(W.HTMLCanvasElement.prototype.toDataURL.call(scena(W.document).c));
  out.vuotoPx = hashPx(W.CanvasRenderingContext2D.prototype.getImageData.call(x, 0, 0, 80, 40).data);
  out.vuotoBlob = await new Promise((res) => W.HTMLCanvasElement.prototype.toBlob.call(c, (b) => {
    const fr = new FileReader(); fr.onload = () => res(fnv(fr.result)); fr.readAsDataURL(b);
  }));
  const g = document.createElement('iframe');
  document.body.appendChild(g);
  out.daDocumento = fnv(g.contentDocument.defaultView.HTMLCanvasElement.prototype.toDataURL.call(c));
  const annidato = W.document.createElement('iframe');
  W.document.body.appendChild(annidato);
  out.annidato = fnv(annidato.contentWindow.HTMLCanvasElement.prototype.toDataURL.call(c));
  out.perIndice = fnv(frames[0].HTMLCanvasElement.prototype.toDataURL.call(c));
  out.perNome = fnv(window.nellHtml.HTMLCanvasElement.prototype.toDataURL.call(c));

  const gc = document.createElement('canvas'); gc.width = 32; gc.height = 16;
  const gl = gc.getContext('webgl', { preserveDrawingBuffer: true });
  if (gl) {
    gl.clearColor(0.2, 0.4, 0.6, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const leggi = (fn, Arr) => { const px = new Arr(32 * 16 * 4); fn.call(gl, 0, 0, 32, 16, gl.RGBA, gl.UNSIGNED_BYTE, px); return hashPx(px); };
    out.paginaGL = leggi(WebGLRenderingContext.prototype.readPixels, Uint8Array);
    out.vuotoGL = leggi(W.WebGLRenderingContext.prototype.readPixels, Uint8Array);
    out.vuotoGLBufferSuo = leggi(W.WebGLRenderingContext.prototype.readPixels, W.Uint8Array);
  }

  const suono = async (Ctor) => {
    const ctx = new Ctor(1, 4410, 44100);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 1000;
    const comp = ctx.createDynamicsCompressor();
    o.connect(comp); comp.connect(ctx.destination); o.start(0);
    const buf = await ctx.startRendering();
    return hashPx(new Uint8Array(buf.getChannelData(0).buffer));
  };
  out.paginaAudio = await suono(OfflineAudioContext);
  out.vuotoAudio = await suono(W.OfflineAudioContext);

  // I riquadri con un documento loro, già carichi: si leggono anche da qui, con le loro funzioni.
  await attendi(() => document.getElementById('so').contentDocument?.readyState === 'complete');
  const so = document.getElementById('so').contentWindow;
  out.stessaOrigineDaQui = fnv(so.HTMLCanvasElement.prototype.toDataURL.call(c));
  const cs = scena(so.document).c;
  out.canvasDelRiquadroLettoQui = fnv(HTMLCanvasElement.prototype.toDataURL.call(cs));
  await attendi(() => document.getElementById('sd').contentDocument?.readyState === 'complete');
  out.srcdocDaQui = fnv(document.getElementById('sd').contentWindow.HTMLCanvasElement.prototype.toDataURL.call(c));

  await attendi(() => ['srcdoc', 'sandbox', 'data', 'stessaOrigine', 'stessoSito', 'altroSito'].every((k) => k in window.__l));
  return { ...out, ...window.__l };
}

function paginaDiProva(testServer, sitoGemello) {
  const stessaOrigine = testServer.html(documento('stessaOrigine'));
  const altroSito = testServer.html(documento('altroSito'), { pubblico: true });
  return testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}
    window.__l = {};
    addEventListener('message', function (e) { if (e.data && e.data.lettura) window.__l[e.data.lettura] = e.data.valore; });
  </script></head><body>
  <iframe name="nellHtml"></iframe>
  <iframe id="sd" srcdoc="${attr(documento('srcdoc'))}"></iframe>
  <iframe sandbox="allow-scripts" srcdoc="${attr(documento('sandbox'))}"></iframe>
  <iframe src="data:text/html;charset=utf-8,${encodeURIComponent(documento('data'))}"></iframe>
  <iframe id="so" src="${stessaOrigine}"></iframe>
  <iframe src="${sitoGemello}"></iframe>
  <iframe src="${altroSito}"></iframe>
  </body></html>`);
}

test('i riquadri della pagina leggono canvas, WebGL e audio col suo rumore; un altro sito resta com\'è', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  // Stesso sito, altra origine: lo stesso indirizzo IP su un'altra porta.
  const gemello = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(documento('stessoSito'));
  });
  await new Promise((r) => gemello.listen(0, '127.0.0.1', r));
  const sitoGemello = `http://127.0.0.1:${gemello.address().port}/`;
  try {
    // Off si legge sulla stessa scheda: openTab sceglie la vista per host, e due schede su 127.0.0.1 si confonderebbero.
    const page = await openTab(paginaDiProva(testServer, sitoGemello));
    const leggi = async () => {
      await page.waitForFunction(() => document.readyState === 'complete' && window.__l, null, { timeout: 10_000 });
      return page.evaluate(letture);
    };
    const on = await leggi();
    await setFpMode(openTab, 'off');
    await page.goto(paginaDiProva(testServer, sitoGemello));
    const off = await leggi();

    expect(on.pagina).not.toBe(off.pagina);
    expect(on.paginaPx).not.toBe(off.paginaPx);
    const comeLaPagina = ['vuotoToDataURL', 'vuotoScena', 'vuotoBlob', 'daDocumento', 'annidato', 'perIndice', 'perNome',
      'stessaOrigineDaQui', 'canvasDelRiquadroLettoQui', 'srcdocDaQui', 'srcdoc', 'sandbox', 'data', 'stessaOrigine', 'stessoSito'];
    for (const k of comeLaPagina) {
      expect.soft(on[k], `${k}: come la pagina, col rumore`).toBe(on.pagina);
      expect.soft(off[k], `${k}: in Off come la pagina, senza rumore`).toBe(off.pagina);
    }
    expect(on.vuotoBlob).not.toBe(off.vuotoBlob);
    expect(on.vuotoPx).toBe(on.paginaPx);
    expect(off.vuotoPx).toBe(off.paginaPx);
    expect(on.paginaGL, 'WebGL disponibile').toBeTruthy();
    expect(on.paginaGL).not.toBe(off.paginaGL);
    expect(on.vuotoGL).toBe(on.paginaGL);
    expect(on.vuotoGLBufferSuo).toBe(on.paginaGL);
    expect(off.vuotoGL).toBe(off.paginaGL);
    expect(on.paginaAudio).not.toBe(off.paginaAudio);
    expect(on.vuotoAudio).toBe(on.paginaAudio);
    expect(off.vuotoAudio).toBe(off.paginaAudio);
    // Il widget di un altro sito non cambia.
    expect(on.altroSito).toBe(off.altroSito);
    expect(on.altroSito).not.toBe(on.pagina);
  } finally {
    gemello.closeAllConnections?.();
    await new Promise((r) => gemello.close(r));
  }
});

// La pagina ha riscritto prima ciò che la guardia usa per prepararsi: il riquadro creato dopo ha lo stesso rumore.
test('un riquadro creato dopo che la pagina ha riscritto Object, call, apply e Object.prototype ha lo stesso rumore', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><title>avvelenata</title><script>${IMPRONTA}</script><p>ok</p>`);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const r = await page.evaluate(() => {
    const { c } = scena(document);
    const pagina = fnv(c.toDataURL());
    const salva = {
      dp: Object.defineProperty, gopd: Object.getOwnPropertyDescriptor, sp: Object.setPrototypeOf, ra: Reflect.apply,
      call: Function.prototype.call, apply: Function.prototype.apply,
    };
    const rubate = [];
    const spia = function () { rubate.push(this); throw new Error('rubato'); };
    let dalRiquadro = null;
    try {
      Object.defineProperty(Object.prototype, 'get', { get() { rubate.push('get'); return undefined; }, configurable: true });
      Object.defineProperty(Object.prototype, 'value', { get() { rubate.push('value'); return undefined; }, configurable: true });
      Object.defineProperty = spia; Object.getOwnPropertyDescriptor = spia; Object.setPrototypeOf = spia; Reflect.apply = spia;
      Function.prototype.call = spia; Function.prototype.apply = spia;
      const f = document.createElement('iframe');
      document.body.appendChild(f);
      c.leggi = f.contentWindow.HTMLCanvasElement.prototype.toDataURL;
      dalRiquadro = c.leggi();
    } catch (e) {
      dalRiquadro = 'errore: ' + e.message;
    } finally {
      Function.prototype.call = salva.call; Function.prototype.apply = salva.apply;
      Object.defineProperty = salva.dp; Object.getOwnPropertyDescriptor = salva.gopd; Object.setPrototypeOf = salva.sp; Reflect.apply = salva.ra;
      delete Object.prototype.get; delete Object.prototype.value;
    }
    return { pagina, dalRiquadro: /^data:/.test(dalRiquadro) ? fnv(dalRiquadro) : dalRiquadro, toccate: rubate.length };
  });
  expect(r.dalRiquadro).toBe(r.pagina);
  expect(r.toccate, 'la guardia non passa dalle funzioni riscritte dalla pagina').toBe(0);
});

// Le funzioni del riquadro, e i getter che lo raggiungono, rispondono come in Off a chi le ispeziona da una finestra
// o dall'altra (#799).
async function profiloRiquadro() {
  const f = document.createElement('iframe');
  document.body.appendChild(f);
  const W = f.contentWindow;
  const fnTs = Function.prototype.toString, wTs = W.Function.prototype.toString;
  const desc = (P, k) => Object.getOwnPropertyDescriptor(P, k).get;
  const voci = {
    toDataURL: W.HTMLCanvasElement.prototype.toDataURL,
    getImageData: W.CanvasRenderingContext2D.prototype.getImageData,
    getContext: W.HTMLCanvasElement.prototype.getContext,
    readPixels: W.WebGLRenderingContext.prototype.readPixels,
    startRendering: W.OfflineAudioContext.prototype.startRendering,
    toStringRiquadro: wTs,
    toDataURLPagina: HTMLCanvasElement.prototype.toDataURL,
    contentWindow: desc(HTMLIFrameElement.prototype, 'contentWindow'),
    contentDocument: desc(HTMLIFrameElement.prototype, 'contentDocument'),
    frameContentWindow: desc(HTMLFrameElement.prototype, 'contentWindow'),
    objectContentDocument: desc(HTMLObjectElement.prototype, 'contentDocument'),
    contentWindowRiquadro: desc(W.HTMLIFrameElement.prototype, 'contentWindow'),
  };
  const out = {};
  for (const [k, fn] of Object.entries(voci)) {
    let nuovo;
    try { new fn(); nuovo = 'ok'; } catch (e) { nuovo = e.constructor.name; }
    out[k] = {
      testo: fnTs.call(fn), testoDalRiquadro: wTs.call(fn), nome: fn.name, lunghezza: fn.length,
      proprie: Object.getOwnPropertyNames(fn).sort().join(','), prototype: 'prototype' in fn, nuovo,
      funzioneDellaPagina: fn instanceof Function, funzioneDelRiquadro: fn instanceof W.Function,
    };
  }
  out.illegale = (() => { try { W.HTMLCanvasElement.prototype.toDataURL.call({}); return 'nessun errore'; } catch (e) { return [e instanceof W.TypeError, e instanceof TypeError, e.message]; } })();
  return out;
}

test('le funzioni del riquadro e i getter dei riquadri sono indistinguibili dalle native', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>FP_ON</title><p>ok</p>');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(profiloRiquadro);
  await setFpMode(openTab, 'off');
  await page.goto(testServer.html('<title>FP_OFF</title><p>ok</p>'));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8_000 });
  expect(await page.evaluate(guardiaAccesa)).toBe(false);
  const off = await page.evaluate(profiloRiquadro);
  expect(on).toEqual(off);
});

// Un riquadro raggiunto per indice o per nome subito dopo che uno script l'ha inserito, da qualunque funzione che
// inserisce, anche dentro un'ombra, o mentre carica un altro sito: la sua finestra è ancora della pagina, col rumore.
async function perIndice() {
  /* global fnv, scena */
  const { c } = scena(document);
  const leggi = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const ultimo = () => window[window.length - 1];
  const out = { pagina: fnv(c.toDataURL()) };
  { const f = document.createElement('iframe'); document.body.appendChild(f); out.appendChild = leggi(ultimo()); }
  { document.body.insertAdjacentHTML('beforeend', '<iframe></iframe>'); out.insertAdjacentHTML = leggi(ultimo()); }
  { const d = document.createElement('div'); document.body.appendChild(d); d.innerHTML = '<p><iframe name="dentro"></iframe></p>'; out.innerHTMLPerNome = leggi(window.dentro); }
  { const fr = document.createDocumentFragment(); fr.appendChild(document.createElement('iframe')); document.body.append(fr); out.frammento = leggi(ultimo()); }
  { const h = document.createElement('div'); document.body.appendChild(h); const sr = h.attachShadow({ mode: 'closed' }); sr.appendChild(document.createElement('iframe')); out.ombra = leggi(ultimo()); }
  { const f = document.createElement('iframe'); f.src = location.protocol + '//sito-pubblico.test:' + location.port + '/lento'; document.body.appendChild(f); await new Promise((r) => setTimeout(r, 200)); out.altroSitoInCarico = leggi(ultimo()); }
  // Un embed di HTML non dà la finestra dall'elemento: nasce al calcolo della disposizione, raggiungibile per indice.
  {
    const e = document.createElement('embed'); e.type = 'text/html'; e.src = 'about:blank'; document.body.appendChild(e);
    await new Promise((r) => setTimeout(r, 500));
    const w = ultimo(); out.embedNato = !!w && w.frameElement === e; out.embed = leggi(w);
  }
  return out;
}

test('un riquadro raggiunto per indice o per nome subito dopo l\'inserimento ha il rumore della pagina', async ({ openTab }) => {
  test.setTimeout(90_000);
  const srv = createServer((req, res) => {
    if (req.url === '/lento') { setTimeout(() => { try { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<p>lento</p>'); } catch (_) {} }, 8_000); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta charset="utf-8"><title>indice</title><script>${IMPRONTA}</script><body><p>ok</p></body>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  try {
    const page = await openTab(url);
    await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
    const on = await page.evaluate(perIndice);
    await setFpMode(openTab, 'off');
    await page.goto(url + '?off');
    await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 8_000 });
    const off = await page.evaluate(perIndice);
    expect(on.pagina).not.toBe(off.pagina);
    expect(on.embedNato && off.embedNato, 'l\'embed apre una finestra raggiungibile per indice').toBe(true);
    for (const k of ['appendChild', 'insertAdjacentHTML', 'innerHTMLPerNome', 'frammento', 'ombra', 'altroSitoInCarico', 'embed']) {
      expect.soft(on[k], `${k}: col rumore della pagina`).toBe(on.pagina);
      expect.soft(off[k], `${k}: in Off come la pagina`).toBe(off.pagina);
    }
  } finally {
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(r));
  }
});

// Un riquadro che cambia documento: riempito dopo l'inserimento, passato a una seconda pagina, tornato vuoto. Ogni
// documento nuovo porta copie native nuove nella stessa finestra, e ognuno deve avere il rumore della pagina.
async function cambiDiDocumento(interno) {
  /* global fnv, scena */
  const dalDocumento = {};
  addEventListener('message', (e) => { if (e.data && e.data.lettura) dalDocumento[e.data.lettura] = e.data.valore; });
  const carico = (f) => new Promise((r) => { f.addEventListener('load', r, { once: true }); setTimeout(r, 4000); });
  const attendi = (k) => new Promise((r) => { const t0 = Date.now(); const t = () => (k in dalDocumento || Date.now() - t0 > 4000 ? r() : setTimeout(t, 25)); t(); });
  const daFuori = (W) => { try { return fnv(scena(W.document).c.toDataURL()); } catch (e) { return 'errore ' + e.message; } };
  const out = { pagina: fnv(scena(document).c.toDataURL()) };
  const riempiti = {
    srcDopo: (f) => { f.src = interno('srcDopo'); },
    srcdocDopo: (f) => { f.srcdoc = window.__srcdoc; },
  };
  for (const [nome, riempi] of Object.entries(riempiti)) {
    const f = document.createElement('iframe');
    document.body.appendChild(f);
    const i = window.length - 1;
    riempi(f);
    await carico(f);
    await attendi(nome);
    out[nome + 'Documento'] = dalDocumento[nome];
    out[nome + 'Elemento'] = daFuori(f.contentWindow);
    out[nome + 'Indice'] = daFuori(window[i]);
  }
  // Gli script di un documento da indirizzo javascript: girano prima della guardia (limite accettato dall'owner, nel
  // pattern dei riquadri); letto da fuori dopo il load ha il rumore.
  const js = document.createElement('iframe');
  document.body.appendChild(js);
  const k = window.length - 1;
  js.src = 'javascript:"<!doctype html><body>js</body>"';
  await carico(js);
  out.javascriptElemento = daFuori(js.contentWindow);
  out.javascriptIndice = daFuori(window[k]);
  const pigro = document.getElementById('pigro');
  pigro.src = interno('pigro');
  await carico(pigro);
  await attendi('pigro');
  out.pigroDocumento = dalDocumento.pigro;
  const n = document.createElement('iframe');
  n.src = interno('prima');
  document.body.appendChild(n);
  const j = window.length - 1;
  await carico(n);
  n.src = interno('seconda');
  await carico(n);
  await attendi('seconda');
  out.primaDocumento = dalDocumento.prima;
  out.secondaDocumento = dalDocumento.seconda;
  out.secondaElemento = daFuori(n.contentWindow);
  n.src = 'about:blank';
  await carico(n);
  out.tornatoVuotoIndice = daFuori(window[j]);
  out.tornatoVuotoElemento = daFuori(n.contentWindow);
  return out;
}

test('un riquadro che cambia documento ha il rumore della pagina in ogni documento', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const pagine = {};
  for (const k of ['srcDopo', 'pigro', 'prima', 'seconda']) pagine[k] = testServer.html(documento(k));
  const apri = async () => {
    const page = await openTab(testServer.html(`<!doctype html><meta charset="utf-8"><script>${IMPRONTA}</script><body><iframe id="pigro"></iframe></body>`));
    await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
    await page.evaluate((s) => { window.__srcdoc = s; }, documento('srcdocDopo'));
    return page.evaluate(`(${cambiDiDocumento})((k) => (${JSON.stringify(pagine)})[k])`);
  };
  const on = await apri();
  await setFpMode(openTab, 'off');
  const off = await apri();
  expect(on.pagina).not.toBe(off.pagina);
  for (const k of Object.keys(on)) {
    if (k === 'pagina') continue;
    expect.soft(on[k], `${k}: col rumore della pagina`).toBe(on.pagina);
    expect.soft(off[k], `${k}: in Off come la pagina`).toBe(off.pagina);
  }
});

// In Privacy massima un riquadro della stessa origine che dopo qualche secondo non ha caricato niente (un 204, o un
// server lento) si legge per indice col rumore della pagina, e lo tiene quando il contenuto lento arriva.
async function vuotiDopo() {
  /* global fnv, scena */
  const { c } = scena(document);
  const leggi = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const out = { pagina: fnv(c.toDataURL()) };
  const muto = document.createElement('iframe'); muto.src = '/204'; document.body.appendChild(muto);
  const iMuto = window.length - 1;
  const lento = document.createElement('iframe'); lento.src = '/lento'; document.body.appendChild(lento);
  const iLento = window.length - 1;
  await new Promise((r) => setTimeout(r, 4_500));
  out.mutoPerIndice = leggi(window[iMuto]);
  out.lentoPerIndice = leggi(window[iLento]);
  await new Promise((r) => { const t = () => (/lento/.test(lento.contentDocument?.body?.textContent || '') ? r() : setTimeout(t, 50)); t(); });
  out.lentoArrivato = leggi(window[iLento]);
  return out;
}

test('in Privacy massima un riquadro dello stesso sito ancora vuoto dopo qualche secondo ha il rumore della pagina', async ({ openTab }) => {
  test.setTimeout(90_000);
  const srv = createServer((req, res) => {
    if (req.url === '/204') { res.writeHead(204); res.end(); return; }
    if (req.url === '/lento') { setTimeout(() => { try { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<p>lento</p>'); } catch (_) {} }, 7_000); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta charset="utf-8"><title>vuoti</title><script>${IMPRONTA}</script><body><p>ok</p></body>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  try {
    await setFpMode(openTab, 'privacy');
    const page = await openTab(url);
    await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
    const on = await page.evaluate(vuotiDopo);
    await setFpMode(openTab, 'off');
    await page.goto(url + '?off');
    await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 8_000 });
    const off = await page.evaluate(() => fnv(scena(document).c.toDataURL()));
    expect(on.pagina).not.toBe(off);
    for (const k of ['mutoPerIndice', 'lentoPerIndice', 'lentoArrivato']) expect.soft(on[k], `${k}: col rumore della pagina`).toBe(on.pagina);
  } finally {
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(r));
  }
});

// La protezione non lascia segni che un sito possa vedere: le finestre della pagina e dei suoi riquadri hanno le stesse
// proprietà con la protezione accesa e con Off.
async function proprieta() {
  const f = document.createElement('iframe');
  document.body.appendChild(f);
  const nomi = (w) => Object.getOwnPropertyNames(w).concat(Object.getOwnPropertySymbols(w).map(String)).sort().join(',');
  return { pagina: nomi(window), riquadro: nomi(f.contentWindow) };
}

test('con la protezione accesa la pagina e i suoi riquadri non hanno proprietà in più', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>FP_ON</title><p>ok</p>');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(proprieta);
  await setFpMode(openTab, 'off');
  await page.goto(testServer.html('<title>FP_OFF</title><p>ok</p>'));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8_000 });
  expect(await page.evaluate(guardiaAccesa)).toBe(false);
  const off = await page.evaluate(proprieta);
  expect(on).toEqual(off);
});

// Un documento XML o SVG della stessa origine (dal sito, da un blob, in un object) è un'altra finestra della pagina:
// le sue funzioni esportano col rumore, e un riquadro vuoto inserito lì dentro, letto per indice, anche.
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="5" height="5"/></svg>';
const XHTML = '<html xmlns="http://www.w3.org/1999/xhtml"><body/></html>';
async function lettureXml({ svgUrl, xmlUrl, SVG, XHTML }) {
  /* global fnv, scena */
  const { c } = scena(document);
  const daBlob = (b) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fnv(fr.result)); fr.readAsDataURL(b); });
  const comeBlob = (W) => new Promise((res) => W.HTMLCanvasElement.prototype.toBlob.call(c, (b) => daBlob(b).then(res)));
  const carico = (f) => new Promise((r) => { f.addEventListener('load', r, { once: true }); setTimeout(r, 4000); });
  const blob = (s, t) => URL.createObjectURL(new Blob([s], { type: t }));
  const leggi = (W) => fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c));
  const out = { pagina: fnv(c.toDataURL()), paginaBlob: await comeBlob(window) };
  const casi = { svgDelSito: svgUrl, xmlDelSito: xmlUrl, svgDaBlob: blob(SVG, 'image/svg+xml'), xhtmlDaBlob: blob(XHTML, 'application/xhtml+xml') };
  for (const [nome, src] of Object.entries(casi)) {
    const f = document.createElement('iframe'); f.src = src; document.body.appendChild(f); await carico(f);
    out[nome] = leggi(f.contentWindow);
  }
  const o = document.createElement('object'); o.type = 'image/svg+xml'; o.data = blob(SVG, 'image/svg+xml');
  document.body.appendChild(o); await carico(o);
  out.objectSvg = leggi(o.contentWindow);
  out.objectSvgBlob = await comeBlob(o.contentWindow);
  const x = document.querySelectorAll('iframe')[3].contentWindow;
  const dentro = x.document.createElementNS('http://www.w3.org/1999/xhtml', 'iframe');
  x.document.documentElement.appendChild(dentro);
  out.vuotoInXhtmlPerIndice = leggi(x[x.length - 1]);
  return out;
}

test('un riquadro XML o SVG della stessa origine legge il canvas col rumore della pagina', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const svgUrl = testServer.asset(SVG, 'image/svg+xml');
  const xmlUrl = testServer.asset('<a/>', 'text/xml');
  const leggi = async () => {
    const page = await openTab(testServer.html(`<!doctype html><meta charset="utf-8"><body><script>${IMPRONTA}</script></body>`));
    await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
    return page.evaluate(lettureXml, { svgUrl, xmlUrl, SVG, XHTML });
  };
  const on = await leggi();
  await setFpMode(openTab, 'off');
  const off = await leggi();
  expect(on.pagina).not.toBe(off.pagina);
  for (const k of ['svgDelSito', 'xmlDelSito', 'svgDaBlob', 'xhtmlDaBlob', 'objectSvg', 'vuotoInXhtmlPerIndice']) {
    expect.soft(off[k], `${k}: con Off la lettura riesce`).toBe(off.pagina);
    expect.soft(on[k], `${k}: col rumore della pagina`).toBe(on.pagina);
  }
  expect.soft(on.objectSvgBlob, 'toBlob da un object SVG').toBe(on.paginaBlob);
  expect.soft(off.objectSvgBlob).toBe(off.paginaBlob);
});

// Un riquadro della stessa origine che la pagina prende per indice o per nome prima del carico: il documento eredita
// la finestra iniziale e il suo preload non parte. Dopo il load si legge col rumore della pagina, da fuori e il suo
// canvas; uno esente per conto suo (una pagina di accesso) resta esente anche così.
async function presiPrimaDelCarico(urls) {
  /* global fnv, scena */
  const { c } = scena(document);
  const leggi = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const suo = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(scena(W.document).c)); } catch (e) { return 'errore ' + e.message; } };
  const carico = (f) => new Promise((r) => f.addEventListener('load', () => r(), { once: true }));
  const out = { pagina: fnv(c.toDataURL()) };
  const prese = {
    indice: () => window[window.length - 1],
    frames: () => frames[frames.length - 1],
    nome: (f) => window[f.name],
  };
  for (const [k, prendi] of Object.entries(prese)) {
    if (!urls[k]) continue;
    const f = document.createElement('iframe');
    f.name = 'preso_' + k;
    f.src = urls[k];
    const fatto = carico(f);
    document.body.appendChild(f);
    const w = prendi(f);
    await fatto;
    out[k] = leggi(w);
    out[k + 'Suo'] = suo(w);
  }
  const h = document.getElementById('nellHtml');
  if (h) {
    if (!window.__arrivato) await carico(h);
    out.html = leggi(window.__html);
    out.htmlSuo = suo(window.__html);
  }
  return out;
}

async function apriEPresi(openTab, pagina, urls, modo) {
  if (modo) await setFpMode(openTab, modo);
  const leggi = async (u) => {
    const page = await openTab(u);
    await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
    return page.evaluate(presiPrimaDelCarico, urls);
  };
  const on = await leggi(pagina);
  await setFpMode(openTab, 'off');
  const off = await leggi(pagina + '?off');
  expect(on.pagina).not.toBe(off.pagina);
  return { on, off };
}

test('un riquadro della stessa origine preso per indice o per nome prima del carico ha il rumore della pagina dopo il load', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const urls = {};
  for (const k of ['indice', 'frames', 'nome']) urls[k] = testServer.html(`<!doctype html><p>${k}</p>`);
  const pagina = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}</script></head><body>
    <iframe id="nellHtml" onload="window.__arrivato = true" src="${testServer.html('<!doctype html><p>html</p>')}"></iframe>
    <script>window.__html = frames[0];</script></body></html>`);
  const { on, off } = await apriEPresi(openTab, pagina, urls);
  for (const k of ['indice', 'indiceSuo', 'frames', 'framesSuo', 'nome', 'nomeSuo', 'html', 'htmlSuo']) {
    expect.soft(on[k], `${k}: col rumore della pagina`).toBe(on.pagina);
    expect.soft(off[k], `${k}: in Off come la pagina`).toBe(off.pagina);
  }
});

// Un riquadro della stessa origine che uno script inserisce e prende subito, prima che carichi: i suoi script che
// girano mentre carica leggono col rumore della pagina in Privacy massima, dove si copre appena entra (D-221). In
// Automatico resta come la pagina lo lascia: un riquadro che la pagina non tocca ha Filo dentro.
async function presiMentreCarica(urls) {
  /* global fnv, scena */
  const attendi = (k) => new Promise((res) => {
    const t0 = Date.now();
    const t = () => (window.__l[k] || Date.now() - t0 > 8000 ? res(window.__l[k] || 'nessuna risposta') : setTimeout(t, 25));
    t();
  });
  const { c } = scena(document);
  const out = { pagina: fnv(c.toDataURL()) };
  const prese = { indice: () => window[window.length - 1], frames: () => frames[frames.length - 1], nome: (f) => window[f.name] };
  for (const [k, prendi] of Object.entries(prese)) {
    const f = document.createElement('iframe');
    f.name = 'mc_' + k;
    f.src = urls[k];
    document.body.appendChild(f);
    const w = prendi(f);
    out[k + 'Dentro'] = await attendi(k);
    out[k + 'DaQui'] = fnv(w.HTMLCanvasElement.prototype.toDataURL.call(c));
  }
  const box = document.createElement('div');
  document.body.appendChild(box);
  box.innerHTML = `<iframe src="${urls.testo}"></iframe>`;
  void window[window.length - 1];
  out.testoDentro = await attendi('testo');
  const lib = document.createElement('iframe');
  lib.id = 'libero';
  lib.width = 500;
  lib.height = 200;
  lib.src = urls.libero;
  await new Promise((r) => { lib.addEventListener('load', r, { once: true }); document.body.prepend(lib); });
  return out;
}

async function apriMentreCarica(openTab, testServer, modo, dopoOn) {
  const urls = { libero: testServer.html('<!doctype html><body style="margin:0;padding:16px;font:16px sans-serif"><p id="t">Un testo dentro il riquadro, da cliccare.</p></body>') };
  for (const k of ['indice', 'frames', 'nome', 'testo']) urls[k] = testServer.html(documento(k));
  const pagina = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}
    window.__l = {};
    addEventListener('message', function (e) { if (e.data && e.data.lettura) window.__l[e.data.lettura] = e.data.valore; });
  </script></head><body></body></html>`);
  const leggi = async (u, poi) => {
    const page = await openTab(u);
    await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
    const out = await page.evaluate(presiMentreCarica, urls);
    if (poi) await poi(page);
    return out;
  };
  if (modo) await setFpMode(openTab, modo);
  const on = await leggi(pagina, dopoOn);
  await setFpMode(openTab, 'off');
  const off = await leggi(pagina + '?off');
  expect(on.pagina).not.toBe(off.pagina);
  return { on, off };
}

test('in Privacy massima un riquadro della stessa origine inserito da uno script ha il rumore anche mentre carica', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const { on, off } = await apriMentreCarica(openTab, testServer, 'privacy');
  for (const k of ['indiceDentro', 'indiceDaQui', 'framesDentro', 'framesDaQui', 'nomeDentro', 'nomeDaQui', 'testoDentro']) {
    expect.soft(on[k], `${k}: col rumore della pagina`).toBe(on.pagina);
    expect.soft(off[k], `${k}: in Off come la pagina`).toBe(off.pagina);
  }
});

test('in Automatico un riquadro della stessa origine inserito da uno script tiene Filo e ha il rumore dopo il carico', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const { on } = await apriMentreCarica(openTab, testServer, null, async (page) => {
    const frame = page.frameLocator('#libero');
    await frame.locator('#t').click({ button: 'right' });
    await expect(menuDi(frame).locator('.sn-menu'), 'il menu di Filo nel riquadro che la pagina non tocca').toBeVisible();
  });
  for (const k of ['indiceDaQui', 'framesDaQui', 'nomeDaQui']) expect.soft(on[k], `${k}: col rumore della pagina`).toBe(on.pagina);
});

test.describe('una pagina di accesso del sito', () => {
  // Un sito noto che risponde in http: quelli nell'elenco HSTS del browser passerebbero a https.
  test.use({ hostInPiu: ['www.linkedin.com'] });

  test('presa per indice prima del carico resta esente', async ({ openTab, testServer }) => {
    test.setTimeout(90_000);
    const sito = (u) => u.replace('127.0.0.1', 'www.linkedin.com');
    const pagina = sito(testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}</script></head><body></body></html>`));
    const { on, off } = await apriEPresi(openTab, pagina, { indice: sito(testServer.origin) + '/login' });
    expect(on.indice, 'letta con le funzioni della pagina di accesso: come Off').toBe(off.pagina);
  });

  // In Privacy massima un riquadro inserito da uno script si copre appena entra (D-221), ma non in un sito con pagine
  // di accesso esenti: sarebbe uno di quelli.
  test('in Privacy massima inserita da uno script e presa per indice resta esente', async ({ openTab, testServer }) => {
    test.setTimeout(90_000);
    const sito = (u) => u.replace('127.0.0.1', 'www.linkedin.com');
    const pagina = sito(testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}</script></head><body></body></html>`));
    const { on, off } = await apriEPresi(openTab, pagina, { indice: sito(testServer.origin) + '/login' }, 'privacy');
    expect(on.indice, 'letta con le funzioni della pagina di accesso: come Off').toBe(off.pagina);
    expect(on.indiceSuo, 'il canvas della pagina di accesso: come Off').toBe(off.pagina);
  });
});

// In Privacy massima la copertura appena entra vale per i riquadri che uno script aggiunge (D-221): uno dello stesso
// sito scritto nell'HTML tiene Filo, col menu del tasto destro.
test('in Privacy massima un riquadro dello stesso sito scritto nell\'HTML tiene Filo', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  await setFpMode(openTab, 'privacy');
  const libero = testServer.html('<!doctype html><body style="margin:0;padding:16px;font:16px sans-serif"><p id="t">Un testo dentro il riquadro, da cliccare.</p></body>');
  const page = await openTab(testServer.html(`<!doctype html><meta charset="utf-8"><body>
    <iframe id="nellHtml" width="500" height="200" src="${libero}"></iframe></body>`));
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
  await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
  const frame = page.frameLocator('#nellHtml');
  await frame.locator('#t').click({ button: 'right' });
  await expect(menuDi(frame).locator('.sn-menu'), 'il menu di Filo nel riquadro scritto nell\'HTML').toBeVisible();
});

// La riscrittura da capo (document.open, o write a documento chiuso) toglie gli ascolti del documento e della sua
// finestra: la guardia li rimette, e i riquadri della stessa origine nati dopo leggono col rumore della pagina.
async function riscritti(daCapo) {
  /* global fnv, scena */
  const carico = (f) => new Promise((r) => { f.addEventListener('load', r, { once: true }); setTimeout(r, 5000); });
  const pausa = () => new Promise((r) => setTimeout(r, 300));
  let doc = document;
  if (daCapo === 'pagina') {
    document.open(); document.write('<!doctype html><meta charset="utf-8"><body><p>riscritta</p></body>'); document.close();
  } else if (daCapo === 'scrittura') {
    document.write('<!doctype html><meta charset="utf-8"><body><p>riscritta</p></body>'); document.close();
  } else if (daCapo === 'riquadro') {
    const a = document.createElement('iframe'); document.body.appendChild(a);
    doc = a.contentDocument; doc.open(); doc.write('<!doctype html><body></body>'); doc.close();
  }
  const { c } = scena(document);
  const leggi = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const out = { pagina: fnv(c.toDataURL()) };
  const vista = doc.defaultView;
  { const f = doc.createElement('iframe'); f.src = location.origin + '/figlio?1'; doc.body.appendChild(f); await carico(f); await pausa(); out.stessaOrigine = leggi(f.contentWindow); }
  { const f = doc.createElement('iframe'); f.src = location.origin + '/figlio?2'; doc.body.appendChild(f); const w = vista[vista.length - 1]; await carico(f); await pausa(); out.presoPerIndice = leggi(w); }
  { const f = doc.createElement('iframe'); f.src = location.origin + '/figlio?3'; doc.body.appendChild(f); await carico(f); await pausa();
    const altro = document.createElement('canvas'); altro.width = 80; altro.height = 40;
    const x = f.contentWindow.HTMLCanvasElement.prototype.getContext.call(altro, '2d');
    x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24);
    out.contestoDelRiquadro = fnv(altro.toDataURL()); }
  return out;
}

test('una pagina, o un suo riquadro vuoto, riscritti da capo: i riquadri della stessa origine leggono col suo rumore', async ({ openTab }) => {
  test.setTimeout(180_000);
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url.startsWith('/figlio') ? '<!doctype html><meta charset="utf-8"><p>figlio</p>'
      : `<!doctype html><meta charset="utf-8"><title>riscritta</title><script>${IMPRONTA}</script><body><p>ok</p></body>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const casi = ['pagina', 'scrittura', 'riquadro'];
  try {
    const page = await openTab(url);
    const leggi = async (u, daCapo) => {
      await page.goto(u);
      await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
      return page.evaluate(riscritti, daCapo);
    };
    const on = {};
    for (const k of casi) on[k] = await leggi(`${url}?${k}`, k);
    await setFpMode(openTab, 'off');
    const off = await leggi(`${url}?off`, 'pagina');
    for (const k of casi) {
      expect(on[k].pagina, `${k}: la pagina ha il rumore`).not.toBe(off.pagina);
      for (const p of ['stessaOrigine', 'presoPerIndice', 'contestoDelRiquadro']) {
        expect.soft(on[k][p], `${k}, ${p}: col rumore della pagina`).toBe(on[k].pagina);
        expect.soft(off[p], `${p}: in Off come la pagina`).toBe(off.pagina);
      }
    }
  } finally {
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(r));
  }
});

// #798.7 — Un riquadro della stessa origine dentro un'ombra (aperta o chiusa), appena ci arriva un documento (col suo
// indirizzo, srcdoc, o cambiando documento dopo l'aggiunta), legge il canvas della pagina col suo rumore, come fuori.
async function inOmbra(figlio) {
  /* global fnv, scena */
  const { c } = scena(document);
  const out = { pagina: fnv(c.toDataURL()) };
  const leggi = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const carico = (f) => new Promise((r) => { f.addEventListener('load', r, { once: true }); setTimeout(r, 5000); });
  const pausa = () => new Promise((r) => setTimeout(r, 300));
  const blob = async (W) => {
    const b = await new Promise((r) => W.HTMLCanvasElement.prototype.toBlob.call(c, r));
    return new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fnv(fr.result)); fr.readAsDataURL(b); });
  };
  out.paginaBlob = await blob(window);
  let n = 0;
  { const f = document.createElement('iframe'); f.src = `${figlio}?${++n}`; document.body.appendChild(f); await carico(f); await pausa(); out.fuori = leggi(f.contentWindow); }
  for (const mode of ['open', 'closed']) {
    const ombra = () => { const d = document.createElement('div'); document.body.appendChild(d); return d.attachShadow({ mode }); };
    { const sr = ombra(); sr.innerHTML = `<iframe src="${figlio}?${++n}"></iframe>`; const f = sr.querySelector('iframe'); await carico(f); await pausa();
      out[`${mode} indirizzo`] = leggi(f.contentWindow); out[`${mode} toBlob`] = await blob(f.contentWindow); }
    { const sr = ombra(); const f = document.createElement('iframe'); f.src = `${figlio}?${++n}`; sr.appendChild(f); await carico(f); await pausa(); out[`${mode} aggiunto`] = leggi(f.contentWindow); }
    { const sr = ombra(); const f = document.createElement('iframe'); sr.appendChild(f); leggi(f.contentWindow); f.src = `${figlio}?${++n}`; await carico(f); await pausa(); out[`${mode} cambia documento`] = leggi(f.contentWindow); }
    { const sr = ombra(); const f = document.createElement('iframe'); sr.appendChild(f); leggi(f.contentWindow); f.srcdoc = '<p>x</p>'; await carico(f); await pausa(); out[`${mode} srcdoc`] = leggi(f.contentWindow); }
  }
  return out;
}

test('un riquadro della stessa origine dentro un\'ombra legge il canvas della pagina col suo rumore', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const figlio = testServer.html('<!doctype html><meta charset="utf-8"><body><p>figlio</p></body>');
  const pagina = (titolo) => `<!doctype html><meta charset="utf-8"><title>${titolo}</title><script>${IMPRONTA}</script><body><p>ok</p></body>`;
  const page = await testServer.openReady(openTab, pagina('ombra'));
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(inOmbra, figlio);
  await setFpMode(openTab, 'off');
  await page.goto(testServer.html(pagina('ombra off')));
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
  const off = await page.evaluate(inOmbra, figlio);
  expect(on.pagina).not.toBe(off.pagina);
  expect(on.fuori, 'fuori dall\'ombra').toBe(on.pagina);
  for (const mode of ['open', 'closed']) {
    for (const k of ['indirizzo', 'aggiunto', 'cambia documento', 'srcdoc']) expect.soft(on[`${mode} ${k}`], `${mode} ${k}`).toBe(on.pagina);
    expect.soft(on[`${mode} toBlob`], `${mode} toBlob`).toBe(on.paginaBlob);
  }
});

// #798.8 — Un riquadro della stessa origine già caricato, spostato in un'ombra, ricarica da capo: Filo non lo tocca
// finché il suo documento nuovo non si presenta, e quel documento ha il rumore della pagina dai suoi primi script.
async function spostatoInOmbra(figlio) {
  /* global fnv, scena, impronta */
  const { c } = scena(document);
  const out = { pagina: impronta() };
  const leggi = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const dalRiquadro = new Map();
  addEventListener('message', (e) => { if (e.data && e.data.lettura) dalRiquadro.set(e.data.lettura, e.data.valore); });
  const attesa = (f, chi) => new Promise((r) => {
    const fine = Date.now() + 8000;
    const giro = () => (dalRiquadro.has(chi) || Date.now() > fine ? r() : setTimeout(giro, 10));
    f.addEventListener('load', giro, { once: true });
  });
  const ombra = (mode) => { const d = document.createElement('div'); document.body.appendChild(d); return d.attachShadow({ mode }); };
  const prova = async (nome, prima, dopo) => {
    const f = document.createElement('iframe');
    f.src = `${figlio}?${nome}`;
    let p = attesa(f, `?${nome}`);
    prima().appendChild(f);
    await p;
    dalRiquadro.delete(`?${nome}`);
    p = attesa(f, `?${nome}`);
    dopo().appendChild(f);
    await p;
    out[nome] = { lettura: leggi(f.contentWindow), suo: (() => { try { return fnv(scena(f.contentDocument).c.toDataURL()); } catch (e) { return 'errore ' + e.message; } })(), script: dalRiquadro.get(`?${nome}`) || 'nessuna' };
  };
  const nelCorpo = () => { const d = document.createElement('div'); document.body.appendChild(d); return d; };
  await prova('documento', nelCorpo, nelCorpo);
  await prova('aperta', nelCorpo, () => ombra('open'));
  await prova('chiusa', nelCorpo, () => ombra('closed'));
  await prova('fraOmbre', () => ombra('open'), () => ombra('closed'));
  return out;
}

test('un riquadro della stessa origine già caricato e spostato in un\'ombra ha il rumore della pagina appena ricarica', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const figlio = testServer.html(`<!doctype html><meta charset="utf-8"><body><script>${IMPRONTA}parent.postMessage({ lettura: location.search, valore: impronta() }, '*');</script></body>`);
  const pagina = (titolo) => `<!doctype html><meta charset="utf-8"><title>${titolo}</title><script>${IMPRONTA}</script><body><p>ok</p></body>`;
  const page = await testServer.openReady(openTab, pagina('spostato'));
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(spostatoInOmbra, figlio);
  await setFpMode(openTab, 'off');
  await page.goto(testServer.html(pagina('spostato off')));
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
  const off = await page.evaluate(() => impronta());
  expect(on.pagina).not.toBe(off);
  for (const caso of ['documento', 'aperta', 'chiusa', 'fraOmbre']) {
    for (const k of ['lettura', 'suo', 'script']) expect.soft(on[caso][k], `${caso}: ${k}`).toBe(on.pagina);
  }
});

// #798.7 — I sostituti che Filo mette in un riquadro vuoto (lettura della finestra, inserimenti, testo delle funzioni,
// e quelli della guardia) sono funzioni del riquadro, come i nativi: in ogni modalità, Off compreso.
async function funzioniDAltri() {
  const f = document.createElement('iframe');
  document.body.appendChild(f);
  const W = f.contentWindow;
  const g = W.document.createElement('iframe');
  W.document.body.appendChild(g);
  // Un riquadro col suo preload ha i sostituti nati nel suo regno: ciò che manca anche lì è del motore (un nativo di
  // V8 preso da un altro regno, come Date.prototype.toTemporalInstant), e c'è anche senza Filo.
  const s = document.createElement('iframe');
  s.srcdoc = '<p>col preload</p>';
  await new Promise((r) => { s.addEventListener('load', r, { once: true }); document.body.appendChild(s); });
  const out = {};
  for (const [chi, X] of [['motore', s.contentWindow], ['vuoto', W], ['annidato', g.contentWindow]]) {
    const fuori = [];
    const guarda = (dove, o) => {
      for (const k of Reflect.ownKeys(o)) {
        let d;
        try { d = Object.getOwnPropertyDescriptor(o, k); } catch (e) { continue; }
        for (const [t, fn] of [['', d.value], ['get ', d.get], ['set ', d.set]]) {
          if (typeof fn === 'function' && !(fn instanceof X.Function)) fuori.push(`${dove}.${t}${String(k)}`);
        }
      }
    };
    guarda('window', X);
    for (const k of Object.getOwnPropertyNames(X)) {
      const d = Object.getOwnPropertyDescriptor(X, k);
      const C = d && d.value;
      if (typeof C !== 'function' || !C.prototype || typeof C.prototype !== 'object') continue;
      guarda(k, C);
      guarda(`${k}.prototype`, C.prototype);
    }
    out[chi] = fuori.sort();
  }
  const motore = new Set(out.motore);
  delete out.motore;
  for (const k of Object.keys(out)) out[k] = out[k].filter((x) => !motore.has(x));
  return { ...out, motore: [...motore] };
}

test('i sostituti di Filo in un riquadro vuoto sono funzioni del riquadro, in ogni modalità', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>prototipi</title><p>ok</p>');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(funzioniDAltri);
  await setFpMode(openTab, 'off');
  await page.goto(testServer.html('<title>prototipi off</title><p>ok</p>'));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8_000 });
  expect(await page.evaluate(guardiaAccesa)).toBe(false);
  const off = await page.evaluate(funzioniDAltri);
  // Il confronto col motore non deve nascondere niente di Filo: lì manca al più qualche nativo di V8.
  expect(on.motore.length, on.motore.join(', ')).toBeLessThan(3);
  expect({ vuoto: on.vuoto, annidato: on.annidato }).toEqual({ vuoto: [], annidato: [] });
  expect({ vuoto: off.vuoto, annidato: off.annidato }).toEqual({ vuoto: [], annidato: [] });
});
