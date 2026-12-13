// Esplorazione temporanea per #1826: si cancella prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { guardiaAccesa } from './helpers/guardia.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

const PAGINA = `<title>ESPLORA</title><script>
  window.__log = [];
  const oApply = Function.prototype.apply, oCall = Function.prototype.call;
  const MS = Map.prototype.set, MG = Map.prototype.get, WS = WeakMap.prototype.set, WG = WeakMap.prototype.get, SA = Set.prototype.add;
  const log = (n) => { try { window.__log.push(n); } catch (e) {} };
  Function.prototype.apply = function (t, a) { log('apply ' + this.name); return Reflect.apply(this, t, a || []); };
  Function.prototype.call = function (t, ...a) { log('call ' + this.name); return Reflect.apply(this, t, a); };
  Map.prototype.set = function (...a) { log('Map.set'); return Reflect.apply(MS, this, a); };
  Map.prototype.get = function (...a) { log('Map.get'); return Reflect.apply(MG, this, a); };
  WeakMap.prototype.set = function (...a) { log('WeakMap.set'); return Reflect.apply(WS, this, a); };
  WeakMap.prototype.get = function (...a) { log('WeakMap.get'); return Reflect.apply(WG, this, a); };
  Set.prototype.add = function (...a) { log('Set.add'); return Reflect.apply(SA, this, a); };
  document.addEventListener('click', () => { window.__clic = (window.__clic || 0) + 1; });
  document.addEventListener('contextmenu', (e) => { e.preventDefault(); });
  window.__logDopo = window.__log.slice();
  Function.prototype.apply = oApply; Function.prototype.call = oCall;
  Map.prototype.set = MS; Map.prototype.get = MG; WeakMap.prototype.set = WS; WeakMap.prototype.get = WG; Set.prototype.add = SA;
</script><button id="b" style="width:200px;height:50px">apri</button>`;

const LAVORO = `
  const c = new OffscreenCanvas(120, 40); const x = c.getContext('2d');
  x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 120, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo worker', 4, 24);
  const d = x.getImageData(0, 0, 120, 40).data; let h = 2166136261; for (const v of d) h = Math.imul(h ^ v, 16777619) >>> 0;
  const r = { hash: h, ts: Function.prototype.toString.call(OffscreenCanvasRenderingContext2D.prototype.getImageData) };
`;

async function misura() {
  const out = {};
  const fnv = (a) => { let h = 2166136261; for (const v of a) h = Math.imul(h ^ (typeof v === 'number' ? v : v.charCodeAt(0)), 16777619) >>> 0; return h; };
  const ctx = new OfflineAudioContext(1, 4410, 44100);
  const b = await ctx.startRendering();
  out.audioNonZero = b.getChannelData(0).filter((x) => x !== 0).length;
  const c = document.createElement('canvas'); c.width = 3000; c.height = 2700;
  const x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 50, 50);
  out.grande = fnv(c.toDataURL());
  out.log = window.__logDopo;
  // worker
  const blob = URL.createObjectURL(new Blob([LAVORO_SRC + 'postMessage(r);'], { type: 'text/javascript' }));
  out.worker = await new Promise((res) => { const w = new Worker(blob); w.onmessage = (e) => res(e.data); w.onerror = (e) => res('errore ' + e.message); setTimeout(() => res('timeout'), 5000); });
  const blob2 = URL.createObjectURL(new Blob(['onconnect = (e) => { const p = e.ports[0]; ' + LAVORO_SRC + ' p.postMessage(r); };'], { type: 'text/javascript' }));
  out.shared = await new Promise((res) => { const w = new SharedWorker(blob2); w.port.onmessage = (e) => res(e.data); setTimeout(() => res('timeout'), 5000); });
  // VideoFrame
  const v = document.createElement('canvas'); v.width = 64; v.height = 32; const vx = v.getContext('2d');
  vx.fillStyle = '#c86432'; vx.fillRect(0, 0, 64, 32); vx.fillStyle = '#000'; vx.font = '14px sans-serif'; vx.fillText('vf', 4, 20);
  out.gid = fnv(vx.getImageData(0, 0, 64, 32).data);
  try {
    const f = new VideoFrame(v, { timestamp: 0 });
    const buf = new Uint8Array(f.allocationSize({ format: 'RGBA' }));
    await f.copyTo(buf, { format: 'RGBA' }); out.vfFormat = f.format; f.close();
    out.vf = fnv(buf);
  } catch (e) { out.vf = 'errore ' + e.message; }
  return out;
}

test('esplora', async ({ app, openTab, testServer }) => {
  test.afterAll?.(() => {});
  test.info().annotations.push({ type: 'x' });
  process.on('exit', () => {});
  test.setTimeout(120_000);
  const url = testServer.html(PAGINA);
  let page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  await page.evaluate((s) => { window.LAVORO_SRC = s; }, LAVORO);
  const on = await page.evaluate(misura);
  await page.evaluate(() => {
    document.getElementById('b').onclick = () => {
      const c = document.createElement('canvas'); c.width = 60; c.height = 20; const x = c.getContext('2d'); x.fillStyle = '#336699'; x.fillRect(0, 0, 60, 20);
      const w = window.open('');
      window.__popup = { tipo: typeof w, diretto: c.toDataURL() };
      if (w) { window.__popup.vuota = w.HTMLCanvasElement.prototype.toDataURL.call(c); w.close(); }
    };
  });
  await page.click('#b');
  on.popup = await page.evaluate(() => { const p = window.__popup; return p && { tipo: p.tipo, uguale: p.vuota === p.diretto, vuota: p.vuota && p.vuota.length }; });
  await setFpMode(openTab, 'off');
  page = await openTab(url + '?off');
  await page.waitForFunction(() => document.readyState === 'complete');
  await page.evaluate((s) => { window.LAVORO_SRC = s; }, LAVORO);
  const off = await page.evaluate(misura);
  console.log(JSON.stringify({ on, off }, null, 1));
  console.log(JSON.stringify(await app.evaluate(() => globalThis.__fwLog || null)));
});
