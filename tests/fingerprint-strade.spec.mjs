// #1826 (#798.1, #798.3, #800.1) — le strade per cui uno script di impronta legge il canvas senza passare dalla pagina
// (una finestra vuota aperta da lei, un fotogramma video o una bitmap fatti dal canvas, un worker) danno lo stesso rumore
// della pagina; con la protezione su Off i valori veri. In incognito il worker ha l'impronta della finestra in incognito.

import { test, expect } from './fixtures/electron.mjs';
import { guardiaAccesa } from './helpers/guardia.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

// Nella pagina: hash FNV di byte o testo, e un canvas col disegno tipico di uno script di impronta.
const AIUTI = `
  window.fnv = (a) => { let h = 2166136261; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ (typeof a === 'string' ? a.charCodeAt(i) : a[i]), 16777619) >>> 0; return h; };
  window.disegna = (c) => {
    const x = c.getContext('2d');
    x.fillStyle = '#c86432'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = '#123'; x.font = '15px sans-serif'; x.fillText('Filo impronta 1826', 3, 20);
    x.strokeStyle = 'rgba(0,120,200,0.7)'; x.beginPath(); x.arc(70, 18, 12, 0, Math.PI * 2); x.stroke();
    return x;
  };`;

// ---- #798.1: finestra vuota aperta dalla pagina ----

const POPUP = `<title>FP_POPUP</title><script>${AIUTI}
  async function leggi(dove) {
    const c = document.createElement('canvas'); c.width = 160; c.height = 32;
    const x = disegna(c);
    const g = document.createElement('canvas'); g.width = 16; g.height = 8;
    const gl = g.getContext('webgl', { preserveDrawingBuffer: true });
    gl.clearColor(0.2, 0.4, 0.6, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const px = new Uint8Array(16 * 8 * 4);
    dove.WebGLRenderingContext.prototype.readPixels.call(gl, 0, 0, 16, 8, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const ac = new dove.OfflineAudioContext(1, 4410, 44100);
    const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = 1000; o.connect(ac.destination); o.start(0);
    const buf = await ac.startRendering();
    return {
      dataUrl: fnv(dove.HTMLCanvasElement.prototype.toDataURL.call(c)),
      pixel: fnv(dove.CanvasRenderingContext2D.prototype.getImageData.call(x, 0, 0, 160, 32).data),
      gl: fnv(px),
      audio: fnv(new Uint8Array(buf.getChannelData(0).buffer)),
    };
  }
  window.esiti = {};
  async function apri(indirizzo) {
    const w = indirizzo === null ? window.open() : window.open(indirizzo);
    const esito = { aperta: !!w };
    if (w) { try { esito.finestra = await leggi(w); } catch (e) { esito.errore = String(e); } w.close(); }
    esito.pagina = await leggi(window);
    window.esiti[String(indirizzo)] = esito;
  }
</script>
<button id="vuota" onclick="apri('')" style="width:200px;height:40px">vuota</button>
<button id="blank" onclick="apri('about:blank')" style="width:200px;height:40px">blank</button>
<button id="niente" onclick="apri(null)" style="width:200px;height:40px">niente</button>`;

async function letturePopup(page) {
  const out = {};
  for (const [id, chiave] of [['#vuota', ''], ['#blank', 'about:blank'], ['#niente', 'null']]) {
    await page.click(id);
    await page.waitForFunction((k) => !!window.esiti[k], chiave, { timeout: 10_000 });
    out[chiave] = await page.evaluate((k) => window.esiti[k], chiave);
  }
  return out;
}

test('una finestra vuota aperta dalla pagina legge canvas, WebGL e audio col rumore della pagina', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(POPUP);
  let page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await letturePopup(page);
  await setFpMode(openTab, 'off');
  page = await openTab(`${url}?off`);
  await page.waitForFunction(() => typeof window.apri === 'function');
  const off = await letturePopup(page);
  for (const k of Object.keys(on)) {
    expect(on[k].aperta, `finestra «${k}» aperta`).toBe(true);
    expect(on[k].errore).toBeUndefined();
    // Dalla finestra vuota esce ciò che esce dalla pagina: lo stesso rumore, diverso dai valori veri.
    expect(on[k].finestra, `finestra «${k}»`).toEqual(on[k].pagina);
    for (const v of ['dataUrl', 'pixel', 'gl', 'audio']) expect(on[k].pagina[v], `${k} ${v} col rumore`).not.toBe(off[k].pagina[v]);
    expect(off[k].finestra).toEqual(off[k].pagina);
  }
});

// ---- #798.3: fotogramma video e bitmap fatti dal canvas ----

async function fotogrammi() {
  const c = document.createElement('canvas'); c.width = 96; c.height = 32;
  const x = window.disegna(c);
  const out = { diretta: window.fnv(x.getImageData(0, 0, 96, 32).data), videoFrame: typeof VideoFrame };
  if (typeof VideoFrame === 'function') {
    const f = new VideoFrame(c, { timestamp: 0 });
    const buf = new Uint8Array(f.allocationSize({ format: 'RGBA' }));
    await f.copyTo(buf, { format: 'RGBA' });
    f.close();
    out.copyTo = window.fnv(buf);
    const oc = new OffscreenCanvas(96, 32); const ox = oc.getContext('2d'); ox.drawImage(c, 0, 0);
    out.offDiretta = window.fnv(ox.getImageData(0, 0, 96, 32).data);
    const f2 = new VideoFrame(oc, { timestamp: 0 });
    const b2 = new Uint8Array(f2.allocationSize({ format: 'RGBA' }));
    await f2.copyTo(b2, { format: 'RGBA' });
    f2.close();
    out.copyToOffscreen = window.fnv(b2);
  }
  // Una bitmap del canvas disegnata su un canvas pulito e riletta.
  const bmp = await createImageBitmap(c);
  const p = document.createElement('canvas'); p.width = 96; p.height = 32;
  const px = p.getContext('2d'); px.drawImage(bmp, 0, 0);
  out.bitmap = window.fnv(px.getImageData(0, 0, 96, 32).data);
  return out;
}

test('un fotogramma video o una bitmap fatti dal canvas hanno il rumore della lettura diretta', async ({ openTab, testServer }) => {
  const url = testServer.html(`<title>FP_VIDEOFRAME</title><script>${AIUTI}</script><p>ok</p>`);
  let page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(fotogrammi);
  await setFpMode(openTab, 'off');
  page = await openTab(`${url}?off`);
  await page.waitForFunction(() => typeof window.disegna === 'function');
  const off = await page.evaluate(fotogrammi);
  expect(on.videoFrame, 'VideoFrame in questa versione di Electron').toBe('function');
  expect(off.copyTo).toBe(off.diretta);
  expect(on.diretta).not.toBe(off.diretta);
  expect(on.copyTo).toBe(on.diretta);
  expect(on.copyToOffscreen).toBe(on.offDiretta);
  expect(on.copyToOffscreen).not.toBe(off.copyToOffscreen);
  expect(on.bitmap).toBe(on.diretta);
  expect(off.bitmap).toBe(off.diretta);
});

// Il flusso di un canvas visto da un <video>: letto da un canvas o preso come fotogramma, non è quello vero.
async function dalVideo() {
  const c = document.createElement('canvas'); c.width = 96; c.height = 32;
  window.disegna(c);
  const v = document.createElement('video'); v.muted = true; v.playsInline = true;
  document.body.appendChild(v);
  const s = c.captureStream(); v.srcObject = s;
  await v.play();
  const ridisegna = setInterval(() => window.disegna(c), 30);
  await new Promise((r) => { const t = () => (v.videoWidth ? r() : setTimeout(t, 30)); t(); });
  // Il video arriva a regime dopo qualche fotogramma: si legge finché due letture di fila coincidono.
  const leggi = async () => {
    const p = document.createElement('canvas'); p.width = v.videoWidth; p.height = v.videoHeight;
    const px = p.getContext('2d'); px.drawImage(v, 0, 0);
    const r = { daCanvas: window.fnv(px.getImageData(0, 0, p.width, p.height).data) };
    const f = new VideoFrame(v);
    const buf = new Uint8Array(f.allocationSize({ format: 'RGBA' }));
    await f.copyTo(buf, { format: 'RGBA' });
    f.close();
    r.copyTo = window.fnv(buf);
    return r;
  };
  let out = null;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 150));
    const r = await leggi();
    if (out && out.daCanvas === r.daCanvas && out.copyTo === r.copyTo) break;
    out = r;
  }
  clearInterval(ridisegna);
  s.getTracks().forEach((t) => t.stop());
  return out;
}

test('il flusso di un canvas mostrato da un video esce col rumore, dal canvas e dal fotogramma', async ({ openTab, testServer }) => {
  const url = testServer.html(`<title>FP_FLUSSO</title><script>${AIUTI}</script><p>ok</p>`);
  let page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(dalVideo);
  await setFpMode(openTab, 'off');
  page = await openTab(`${url}?off`);
  await page.waitForFunction(() => typeof window.disegna === 'function');
  const off = await page.evaluate(dalVideo);
  const off2 = await page.evaluate(dalVideo);
  // Senza protezione il fotogramma del video è stabile: la differenza la fa il rumore, non il video.
  expect(off2).toEqual(off);
  expect(on.daCanvas).not.toBe(off.daCanvas);
  expect(on.copyTo).not.toBe(off.copyTo);
});

// ---- #800.1: worker e riquadro vuoto ----

const DISEGNO_WORKER = `
  const fnv = (a) => { let h = 2166136261; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619) >>> 0; return h; };
  async function impronta() {
    const c = new OffscreenCanvas(120, 40); const x = c.getContext('2d');
    x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 120, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo worker', 4, 24);
    const blob = await c.convertToBlob();
    const g = new OffscreenCanvas(16, 8); const gl = g.getContext('webgl');
    let glHash = null;
    if (gl) {
      gl.clearColor(0.2, 0.4, 0.6, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      const px = new Uint8Array(16 * 8 * 4); gl.readPixels(0, 0, 16, 8, gl.RGBA, gl.UNSIGNED_BYTE, px); glHash = fnv(px);
    }
    return { pixel: fnv(x.getImageData(0, 0, 120, 40).data), blob: fnv(new Uint8Array(await blob.arrayBuffer())), gl: glHash,
      nativa: Function.prototype.toString.call(OffscreenCanvasRenderingContext2D.prototype.getImageData) };
  }`;

const PAGINA_WORKER = `<title>FP_WORKER</title><script>
  const SRC = ${JSON.stringify(DISEGNO_WORKER)};
  const nuovo = (testo) => new Worker(URL.createObjectURL(new Blob([testo], { type: 'text/javascript' })));
  const risposta = (w) => new Promise((r, no) => { w.onmessage = (e) => r(e.data); w.onerror = (e) => no(new Error(e.message)); });
  window.impronteWorker = async () => ({
    worker: await risposta(nuovo(SRC + 'impronta().then((r) => postMessage(r));')),
    // Un worker creato da un worker.
    annidato: await risposta(nuovo('const SRC = ' + JSON.stringify(SRC) + ';'
      + 'const w = new Worker(URL.createObjectURL(new Blob([SRC + "impronta().then((r) => postMessage(r));"])));'
      + 'w.onmessage = (e) => postMessage(e.data);')),
  });
  // Quanto ci mette un worker a rispondere, mediana di cinque.
  window.avvioWorker = async () => {
    const t = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      await risposta(nuovo('postMessage(1);'));
      t.push(performance.now() - t0);
    }
    return t.sort((a, b) => a - b)[2];
  };
  // Un canvas creato col documento di un riquadro vuoto della pagina.
  window.dalRiquadro = () => {
    const f = document.createElement('iframe'); document.body.appendChild(f);
    const c = f.contentDocument.createElement('canvas'); c.width = 120; c.height = 40;
    const x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 120, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo riquadro', 4, 24);
    let h = 2166136261; const u = c.toDataURL(); for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u.charCodeAt(i), 16777619) >>> 0;
    f.remove();
    return h;
  };
</script><p>ok</p>`;

async function trovaPagina(app, url, tetto = 15_000) {
  const fine = Date.now() + tetto;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`pagina non trovata: ${url}`);
}

const idIncognito = (app) => app.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows().filter((w) => w._filoIncognito).map((w) => w.id));

async function apriIncognito(app, shell) {
  const prima = await idIncognito(app);
  await shell.evaluate(() => window.filoShell.openIncognito());
  let nuova = null;
  await expect.poll(async () => {
    nuova = (await idIncognito(app)).find((id) => !prima.includes(id)) ?? null;
    return nuova;
  }, { timeout: 15_000 }).not.toBeNull();
  return nuova;
}

async function leggiWorker(page) {
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  return page.evaluate(async () => ({ ...(await window.impronteWorker()), riquadro: window.dalRiquadro(), avvio: await window.avvioWorker() }));
}

test('un worker e un riquadro vuoto leggono col rumore della finestra: diverso da Off e fra normale e incognito, stabile alla ricarica', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  const url = testServer.html(PAGINA_WORKER);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), `${url}?w=normale`);
  const normale = await trovaPagina(app, `${url}?w=normale`);
  await normale.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const n1 = await leggiWorker(normale);
  await normale.reload();
  const n2 = await leggiWorker(normale);

  const inc = await apriIncognito(app, shell);
  await app.evaluate(({ BrowserWindow }, a) => { BrowserWindow.fromId(a.id)._filoTabs.openTab(a.url); }, { id: inc, url: `${url}?w=incognito` });
  const incognito = await leggiWorker(await trovaPagina(app, `${url}?w=incognito`));

  await setFpMode(openTab, 'off');
  const pOff = await openTab(`${url}?w=off`);
  const off = await leggiWorker(pOff);

  // L'attesa che la guardia aggiunge all'avvio di un worker.
  test.info().annotations.push({ type: 'avvio worker', description: `protetto ${n1.avvio.toFixed(1)} ms, Off ${off.avvio.toFixed(1)} ms` });
  expect(n1.avvio).toBeLessThan(off.avvio + 250);
  delete n1.avvio; delete n2.avvio; delete off.avvio; delete incognito.avvio;
  // Stabile nella stessa finestra, anche dopo una ricarica.
  expect(n2).toEqual(n1);
  for (const via of ['worker', 'annidato']) {
    for (const k of ['pixel', 'blob', 'gl']) {
      if (off[via][k] === null) continue;
      expect(n1[via][k], `${via} ${k}: diverso da Off`).not.toBe(off[via][k]);
      expect(incognito[via][k], `${via} ${k}: diverso fra normale e incognito`).not.toBe(n1[via][k]);
    }
    expect(n1[via].nativa).toBe('function getImageData() { [native code] }');
  }
  // Il worker e il suo worker hanno lo stesso rumore.
  expect(n1.annidato.pixel).toBe(n1.worker.pixel);
  expect(n1.riquadro).not.toBe(off.riquadro);
  expect(incognito.riquadro).not.toBe(n1.riquadro);

  // La scheda col worker si chiude senza portarsi dietro Filo.
  const id = await app.evaluate(({ BrowserWindow }, u) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const t = ((w._filoTabs && w._filoTabs.tabs) || []).find((x) => x.view && !x.view.webContents.isDestroyed() && x.view.webContents.getURL() === u);
      if (t) return t.id;
    }
    return null;
  }, `${url}?w=off`);
  await shell.evaluate((i) => window.filoShell.tabs.close(i), id);
  const dopo = await openTab(testServer.html('<title>DOPO</title><p>viva</p>'));
  await expect(dopo.locator('p')).toHaveText('viva');
});

// La foto della pagina per l'assistente usa lo stesso debugger della scheda e a fine misura ne spegne l'aggancio:
// i worker nati dopo, anche nelle pagine seguenti della scheda, devono avere ancora il rumore.
const PAGINA_FOTO = `<title>FP_FOTO</title><script>
  const SRC = ${JSON.stringify(DISEGNO_WORKER)} + 'impronta().then((r) => postMessage(r.pixel));';
  window.worker = () => new Promise((ok) => { const w = new Worker(URL.createObjectURL(new Blob([SRC]))); w.onmessage = (e) => ok(e.data); });
</script><p>ok</p>`;

test('dopo la foto della pagina per l\'assistente i worker nuovi della scheda hanno ancora il rumore', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const url = testServer.html(PAGINA_FOTO);
  const page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const prima = await page.evaluate(() => window.worker());
  await app.evaluate(async ({ webContents }, p) => {
    const rq = process.mainModule.require;
    const M = rq(rq('node:path').join(process.cwd(), 'src/main/services/campiNeiRiquadri.js'));
    await M.campiSegretiFuoriPagina(webContents.getAllWebContents().find((w) => w.getURL().includes(p)));
  }, new URL(url).pathname);
  expect(await page.evaluate(() => window.worker()), 'stessa pagina dopo la foto').toBe(prima);
  await page.goto(testServer.html(PAGINA_FOTO));
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  expect(await page.evaluate(() => window.worker()), 'pagina seguente nella stessa scheda').toBe(prima);
  await setFpMode(openTab, 'off');
  const off = await openTab(`${url}?off`);
  await off.waitForFunction(() => typeof window.worker === 'function');
  expect(await off.evaluate(() => window.worker())).not.toBe(prima);
});
