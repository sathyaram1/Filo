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
</script><p>ok</p>`;

async function misura() {
  const out = {};
  const pile = (fn) => { try { fn(); return 'nessun errore'; } catch (e) { return String(e.stack).split('\n').map((r) => r.replace(/:\d+:\d+\)?$/, '')).join(' | '); } };
  out.stackToData = pile(() => HTMLCanvasElement.prototype.toDataURL.call({}));
  out.stackGet = pile(() => CanvasRenderingContext2D.prototype.getImageData.call({}, 0, 0, 1, 1));
  out.stackCtx = pile(() => HTMLCanvasElement.prototype.getContext.call({}, '2d'));
  const f = document.createElement('iframe'); document.body.appendChild(f);
  const FT = f.contentWindow.Function.prototype.toString;
  out.tsAdd = FT.call(EventTarget.prototype.addEventListener);
  out.tsBind = FT.call(Function.prototype.bind);
  out.tsToData = FT.call(HTMLCanvasElement.prototype.toDataURL);
  out.tsToString = FT.call(Function.prototype.toString);
  out.videoFrame = typeof VideoFrame;
  // audio muto
  const ctx = new OfflineAudioContext(1, 4410, 44100);
  const b = await ctx.startRendering();
  out.audioNonZero = b.getChannelData(0).filter((x) => x !== 0).length;
  // canvas grande
  const c = document.createElement('canvas'); c.width = 3000; c.height = 2700;
  const x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 50, 50);
  const u = c.toDataURL(); let h = 2166136261; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u.charCodeAt(i), 16777619) >>> 0;
  out.grande = h;
  out.log = window.__logDopo;
  return out;
}

test('esplora', async ({ openTab, testServer }) => {
  const url = testServer.html(PAGINA);
  let page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(misura);
  await setFpMode(openTab, 'off');
  page = await openTab(url + '?off');
  await page.waitForFunction(() => document.readyState === 'complete');
  const off = await page.evaluate(misura);
  console.log(JSON.stringify({ on, off }, null, 1));
});
