// Verifica #1883, giri 1 e 2: le tre richieste rifatte con strade diverse da quelle delle prove del lavoro.
import { test, expect } from '../../fixtures/electron.mjs';
import { guardiaAccesa } from '../../helpers/guardia.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

async function protettaPoiOff(openTab, testServer, probe, arg) {
  const page = await testServer.openReady(openTab, '<title>FP_ON</title><p>ok</p>');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
  const on = await page.evaluate(probe, arg);
  await setFpMode(openTab, 'off');
  await page.goto(testServer.html('<title>FP_OFF</title><p>ok</p>'));
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 8_000 });
  expect(await page.evaluate(guardiaAccesa)).toBe(false);
  const off = await page.evaluate(probe, arg);
  return { on, off };
}

// #798.2: errori con un destinatario vero e argomenti sbagliati, e pile lette dentro le richiamate.
async function pileConDestinatarioVero() {
  const out = {};
  const prova = (k, f) => { try { f(); out[k] = 'nessun errore'; } catch (e) { out[k] = `${e && e.name}|${e && e.message}|${e && e.stack}`; } };
  const c = document.createElement('canvas'); c.width = 20; c.height = 20;
  const x = c.getContext('2d');
  const g = document.createElement('canvas').getContext('webgl');
  const g2 = document.createElement('canvas').getContext('webgl2');
  prova('getImageData a zero', () => x.getImageData(0, 0, 0, 0));
  prova('getImageData senza argomenti', () => x.getImageData());
  prova('toBlob senza richiamata', () => c.toBlob());
  prova('toDataURL su un canvas vero, argomento strano', () => c.toDataURL(Symbol('x')));
  prova('readPixels con due argomenti', () => g.readPixels(0, 0));
  prova('readPixels con un array del tipo sbagliato', () => g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Float32Array(4)));
  prova('getBufferSubData senza argomenti', () => g2.getBufferSubData());
  prova('insertBefore con un riferimento estraneo', () => document.body.insertBefore(document.createElement('p'), document.createElement('div')));
  prova('appendChild del documento', () => document.body.appendChild(document));
  prova('replaceChild sbagliato', () => document.body.replaceChild(document.createElement('p'), document.createElement('p')));
  prova('innerHTML su un nodo testo dentro select', () => { const s = document.createElement('select'); s.add(document.createElement('div')); });
  const f = document.createElement('iframe'); document.body.appendChild(f);
  const P = f.contentWindow.CanvasRenderingContext2D.prototype;
  prova('getImageData del riquadro a zero', () => P.getImageData.call(x, 0, 0, 0, 0));
  prova('toDataURL del riquadro su un oggetto', () => f.contentWindow.HTMLCanvasElement.prototype.toDataURL.call({}));
  const nuovaPila = () => new Error('qui').stack;
  out['pila nella richiamata di toBlob'] = await new Promise((r) => c.toBlob(() => r(nuovaPila())));
  try { await new OffscreenCanvas(0, 0).convertToBlob(); out['convertToBlob a zero'] = 'nessun errore'; } catch (e) { out['convertToBlob a zero'] = `${e.name}|${e.message}|${e.stack}`; }
  try {
    const a = new OfflineAudioContext(1, 128, 44100);
    out['pila nella richiamata di oncomplete'] = await new Promise((r) => { a.oncomplete = () => r(nuovaPila()); a.startRendering(); });
    const b = new OfflineAudioContext(1, 128, 44100);
    out['pila nel then di startRendering'] = await b.startRendering().then(() => nuovaPila());
  } catch (e) { out.audio = 'errore ' + e.message; }
  return out;
}

test('pila: errori su destinatari veri e pile nelle richiamate uguali fra protezione e Off', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const { on, off } = await protettaPoiOff(openTab, testServer, pileConDestinatarioVero);
  for (const k of Object.keys(off)) expect.soft(on[k], k).toBe(off[k]);
  expect(Object.keys(on).sort()).toEqual(Object.keys(off).sort());
});

// #798.4: il riquadro preso per indice senza leggere prima quante finestre ci sono.
function perIndiceSenzaContare() {
  const fnv = (s) => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); };
  const c = document.createElement('canvas'); c.width = 80; c.height = 40;
  const x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24);
  const opzione = () => { const o = document.createElement('option'); o.appendChild(document.createElement('iframe')); return o; };
  const menu = () => { const s = document.createElement('select'); document.body.appendChild(s); return s; };
  const leggi = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const out = { pagina: fnv(c.toDataURL()) };
  { const s = menu(); s.options[0] = opzione(); out.finestraZero = leggi(window[0]); }
  { const s = menu(); s[0] = opzione(); out.framesUno = leggi(frames[1]); }
  { const s = menu(); s.options[0] = opzione(); out.selfDue = leggi(self[2]); }
  { const s = menu(); s.options.add(opzione()); out.optionsAdd = leggi(window[3]); }
  { const s = menu(); s.add(opzione()); out.selectAdd = leggi(globalThis[4]); }
  { const s = menu(); s[0] = opzione(); out.globalThisCinque = leggi(globalThis[5]); }
  return out;
}

test('r1 menu a tendina: il riquadro preso per indice noto, senza contare le finestre, ha il rumore della pagina', async ({ openTab, testServer }) => {
  const { on, off } = await protettaPoiOff(openTab, testServer, perIndiceSenzaContare);
  expect(on.pagina).not.toBe(off.pagina);
  for (const k of ['finestraZero', 'framesUno', 'selfDue', 'optionsAdd', 'selectAdd', 'globalThisCinque']) {
    expect.soft(off[k], `${k} con Off`).toBe(off.pagina);
    expect.soft(on[k], `${k} con la protezione`).toBe(on.pagina);
  }
});

// #798.5: funzioni prese da un riquadro poi staccato, o lette con getImageData dopo il viaggio.
async function riquadroStaccatoOViaggio() {
  const fnv = (s) => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ (typeof s === 'string' ? s.charCodeAt(i) : s[i]), 16777619) >>> 0; return a.toString(16); };
  const c = document.createElement('canvas'); c.width = 80; c.height = 40;
  const x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24);
  const carico = (f) => new Promise((r) => { f.addEventListener('load', r, { once: true }); setTimeout(r, 5000); });
  const out = { pagina: fnv(c.toDataURL()), paginaPx: fnv(x.getImageData(0, 0, 80, 40).data) };
  {
    const f = document.createElement('iframe'); document.body.appendChild(f);
    const td = f.contentWindow.HTMLCanvasElement.prototype.toDataURL;
    f.remove();
    try { out.staccato = fnv(td.call(c)); } catch (e) { out.staccato = 'errore ' + e.message; }
  }
  {
    const f = document.createElement('iframe'); document.body.appendChild(f);
    const gi = f.contentWindow.CanvasRenderingContext2D.prototype.getImageData;
    f.src = 'data:text/html,<p>altrove</p>';
    await carico(f);
    try { out.getImageDataDopo = fnv(gi.call(x, 0, 0, 80, 40).data); } catch (e) { out.getImageDataDopo = 'errore ' + e.message; }
  }
  {
    const f = document.createElement('iframe'); document.body.appendChild(f);
    const td = f.contentWindow.HTMLCanvasElement.prototype.toDataURL;
    f.contentWindow.location.href = 'data:text/html,<p>altrove</p>';
    await carico(f);
    try { out.perLocation = fnv(td.call(c)); } catch (e) { out.perLocation = 'errore ' + e.message; }
  }
  {
    const f = document.createElement('iframe'); f.srcdoc = '<iframe></iframe>'; document.body.appendChild(f);
    await carico(f);
    const inner = f.contentWindow.frames[0];
    const td = inner.HTMLCanvasElement.prototype.toDataURL;
    f.src = 'data:text/html,<p>altrove</p>';
    await carico(f);
    try { out.nipote = fnv(td.call(c)); } catch (e) { out.nipote = 'errore ' + e.message; }
  }
  return out;
}

test('esportazione presa da un riquadro poi staccato, mandato altrove o annidato esce col rumore della pagina', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const { on, off } = await protettaPoiOff(openTab, testServer, riquadroStaccatoOViaggio);
  expect(on.pagina).not.toBe(off.pagina);
  for (const k of ['staccato', 'perLocation', 'nipote']) {
    expect.soft(off[k], `${k} con Off`).toBe(off.pagina);
    expect.soft(on[k], `${k} con la protezione`).toBe(on.pagina);
  }
  expect.soft(off.getImageDataDopo).toBe(off.paginaPx);
  expect.soft(on.getImageDataDopo).toBe(on.paginaPx);
});

// #798.5 (WebGL2): letture asincrone con fence, cambio di bersaglio, offset di destinazione, framebuffer proprio.
function bufferVarianti() {
  const fnv = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 2166136261; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619) >>> 0; return h.toString(16); };
  const W = 32, H = 16, N = W * H * 4;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const gl = c.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
  if (!gl) return { webgl2: false };
  const scena = () => {
    gl.clearColor(0.2, 0.4, 0.6, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(4, 2, 13, 7); gl.clearColor(0.9, 0.15, 0.35, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
  };
  scena();
  const out = { webgl2: true };
  const diretto = new Uint8Array(N);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, diretto);
  out.diretto = fnv(diretto);
  const pb = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, N, gl.STREAM_READ);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  gl.clientWaitSync(sync, 0, 0);
  gl.deleteSync(sync);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.bindBuffer(gl.ARRAY_BUFFER, pb);
  const daArray = new Uint8Array(N);
  gl.getBufferSubData(gl.ARRAY_BUFFER, 0, daArray);
  out.altroBersaglio = fnv(daArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  const grande = new Uint8Array(N + 100);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, grande, 100, N);
  out.conOffset = fnv(grande.subarray(100));
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  const u32 = new Uint32Array(N / 4);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, u32);
  out.uint32 = fnv(u32);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  scena();
  const fbDiretto = new Uint8Array(N);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, fbDiretto);
  out.fbDiretto = fnv(fbDiretto);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  const fbBuf = new Uint8Array(N);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, fbBuf);
  out.fbBuffer = fnv(fbBuf);
  out.errori = gl.getError();
  return out;
}

test('WebGL2: buffer di lettura con attesa, altro bersaglio, offset, Uint32 e framebuffer proprio come la lettura diretta', async ({ openTab, testServer }) => {
  const { on, off } = await protettaPoiOff(openTab, testServer, bufferVarianti);
  expect(on.webgl2).toBe(true);
  expect(on.diretto).not.toBe(off.diretto);
  for (const r of [on, off]) {
    expect.soft(r.altroBersaglio, 'letto da un altro bersaglio dopo l\'attesa').toBe(r.diretto);
    expect.soft(r.conOffset, 'copiato con offset di destinazione').toBe(r.diretto);
    expect.soft(r.uint32, 'copiato in un Uint32Array').toBe(r.diretto);
    expect.soft(r.fbBuffer, 'framebuffer proprio').toBe(r.fbDiretto);
    expect.soft(r.errori).toBe(0);
  }
});
