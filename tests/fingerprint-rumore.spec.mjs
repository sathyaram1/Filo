// #1826 (#1280) — il rumore anti-fingerprint non si misura e non si annulla: dipende dal valore che altera, riletto e
// riscritto resta, un audio muto resta muto, un canvas enorme non esce pulito; gli errori dei sostituti hanno la traccia
// del nativo e le proprietà riscritte dalla pagina non lo spengono. In Automatico e in Privacy massima.

import { test, expect } from './fixtures/electron.mjs';
import { guardiaAccesa } from './helpers/guardia.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

// La pagina riscrive, prima di ogni lettura e per sempre, ciò di cui una guardia ingenua si fiderebbe.
const RISCRIVE = `<script>
  (() => {
    const dData = Object.getOwnPropertyDescriptor(ImageData.prototype, 'data');
    Object.defineProperty(ImageData.prototype, 'data', { get() { return new Uint8ClampedArray(dData.get.call(this)); }, configurable: true });
    const TA = Object.getPrototypeOf(Uint8Array.prototype), dLen = Object.getOwnPropertyDescriptor(TA, 'length');
    Object.defineProperty(TA, 'length', { get() { return window.__spento ? 0 : dLen.get.call(this); }, configurable: true });
    const oThen = Promise.prototype.then;
    Promise.prototype.then = function (a, b) { return oThen.call(this, a, b); };
    const oCh = AudioBuffer.prototype.getChannelData;
    AudioBuffer.prototype.getChannelData = function (i) { return new Float32Array(oCh.call(this, i)); };
  })();
</script>`;

async function misure() {
  const fnv = (a) => { let h = 2166136261; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ (typeof a === 'string' ? a.charCodeAt(i) : a[i]), 16777619) >>> 0; return h; };
  const out = {};
  const suono = async (fai) => {
    const ac = new OfflineAudioContext(1, 4410, 44100);
    fai(ac);
    return Array.from((await ac.startRendering()).getChannelData(0));
  };
  // Audio muto, segnale costante noto, impronta vera.
  out.muto = (await suono(() => {})).filter((v) => v !== 0).length;
  out.costante = await suono((ac) => { const s = ac.createConstantSource(); s.offset.value = 0.5; s.connect(ac.destination); s.start(0); });
  out.impronta = await suono((ac) => {
    const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = 1000;
    const k = ac.createDynamicsCompressor(); o.connect(k); k.connect(ac.destination); o.start(0);
  });
  // Due rettangoli di colori diversi: la firma dell'alterazione (pixel, canale, scarto).
  const firma = (r, g, b) => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 32;
    const x = c.getContext('2d'); x.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')'; x.fillRect(0, 0, 64, 32);
    const d = x.getImageData(0, 0, 64, 32).data, col = [r, g, b], f = [];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) if (d[i + k] !== col[k]) f.push(i + k, d[i + k] ^ col[k]);
    return f.join(',');
  };
  out.firmaA = firma(120, 60, 200);
  out.firmaB = firma(37, 201, 90);
  // Leggi, riscrivi come l'hai avuta, rileggi ed esporta.
  const c = document.createElement('canvas'); c.width = 160; c.height = 40;
  const x = c.getContext('2d');
  x.fillStyle = '#f60'; x.fillRect(0, 0, 160, 40); x.fillStyle = '#069'; x.font = '15px sans-serif'; x.fillText('Filo riletto 1280', 4, 25);
  out.prima = fnv(x.getImageData(0, 0, 160, 40).data);
  x.putImageData(x.getImageData(0, 0, 160, 40), 0, 0);
  out.riletta = fnv(x.getImageData(0, 0, 160, 40).data);
  out.riesportata = fnv(c.toDataURL());
  // Oltre otto milioni di pixel, disegno in un angolo.
  const g = document.createElement('canvas'); g.width = 3000; g.height = 2700;
  const gx = g.getContext('2d'); gx.fillStyle = '#1e90ff'; gx.fillRect(0, 0, 60, 30); gx.fillStyle = '#000'; gx.font = '14px sans-serif'; gx.fillText('angolo', 2, 20);
  out.grande = fnv(g.toDataURL());
  // La pagina che ha riscritto le proprietà, e una lunghezza degli array che per un attimo dice zero.
  window.__spento = true;
  try { out.conRiscritte = fnv(Array.from(x.getImageData(0, 0, 160, 40).data)); } finally { window.__spento = false; }
  return out;
}

async function tracce() {
  const pila = (fn) => {
    try { fn(); return 'nessun errore'; } catch (e) {
      return String(e.stack).split('\n').map((r) => r.replace(/:\d+:\d+\)?$/, '')).join(' | ');
    }
  };
  const c = document.createElement('canvas');
  return {
    toDataURL: pila(() => HTMLCanvasElement.prototype.toDataURL.call({})),
    toBlob: pila(() => HTMLCanvasElement.prototype.toBlob.call({}, () => {})),
    getImageData: pila(() => CanvasRenderingContext2D.prototype.getImageData.call({}, 0, 0, 1, 1)),
    getContext: pila(() => HTMLCanvasElement.prototype.getContext.call({}, '2d')),
    readPixels: pila(() => WebGLRenderingContext.prototype.readPixels.call({}, 0, 0, 1, 1, 0x1908, 0x1401, new Uint8Array(4))),
    convertToBlob: pila(() => OffscreenCanvas.prototype.convertToBlob.call({})),
    videoFrame: pila(() => new VideoFrame({})),
    videoFrameSenzaNew: pila(() => VideoFrame(c)),
    open: pila(() => window.open.call({}, 'javascript:1', '', 'x=' + 'y'.repeat(0))),
    captureStream: pila(() => HTMLCanvasElement.prototype.captureStream.call({})),
  };
}

async function leggi(openTab, url) {
  const page = await openTab(url);
  await page.waitForFunction(() => document.readyState === 'complete');
  return { m: await page.evaluate(misure), t: await page.evaluate(tracce), page };
}

test('Automatico: il rumore non si misura, non si annulla e non salta sui canvas grandi', async ({ openTab, testServer }) => {
  await rumore(openTab, testServer, 'default');
});

test('Privacy massima: il rumore non si misura, non si annulla e non salta sui canvas grandi', async ({ openTab, testServer }) => {
  await rumore(openTab, testServer, 'privacy');
});

async function rumore(openTab, testServer, modo) {
  {
    test.setTimeout(120_000);
    const url = testServer.html(`<title>FP_RUMORE</title>${RISCRIVE}<p>ok</p>`);
    if (modo !== 'default') await setFpMode(openTab, modo);
    const { m: on, t: tOn, page } = await leggi(openTab, `${url}?on`);
    expect(await page.evaluate(guardiaAccesa)).toBe(true);
    await setFpMode(openTab, 'off');
    const { m: off, t: tOff } = await leggi(openTab, `${url}?off`);

    // Un rendering muto è muto anche con la protezione.
    expect(off.muto).toBe(0);
    expect(on.muto).toBe(0);
    // Il rumore misurato su un segnale costante noto, tolto all'impronta, non ridà quella vera.
    const stimato = on.costante.map((v, i) => v - off.costante[i]);
    expect(stimato.some((v) => v !== 0), 'il segnale costante ha il rumore').toBe(true);
    let tornati = 0, utili = 0;
    for (let i = 0; i < off.impronta.length; i++) {
      if (off.impronta[i] === 0) continue;
      utili++;
      if (Math.fround(on.impronta[i] - stimato[i]) === off.impronta[i]) tornati++;
    }
    expect(utili).toBeGreaterThan(1000);
    expect(tornati / utili, `campioni ricostruiti: ${tornati} su ${utili}`).toBeLessThan(0.5);
    expect(on.impronta).not.toEqual(off.impronta);
    // Due colori diversi, alterazioni diverse: un rettangolo noto non rivela il rumore degli altri.
    expect(on.firmaA.length).toBeGreaterThan(0);
    expect(on.firmaB).not.toBe(on.firmaA);
    // Riletto e riscritto resta col rumore, uguale alla prima lettura.
    expect(off.riletta).toBe(off.prima);
    expect(on.prima).not.toBe(off.prima);
    expect(on.riletta).toBe(on.prima);
    expect(on.riesportata).not.toBe(off.riesportata);
    // Il canvas enorme non esce intatto.
    expect(on.grande).not.toBe(off.grande);
    // Le proprietà riscritte dalla pagina non spengono il rumore.
    expect(on.conRiscritte).toBe(on.prima);
    expect(off.conRiscritte).toBe(off.prima);
    // La traccia di un errore è quella del nativo.
    expect(tOn).toEqual(tOff);
  });
}
