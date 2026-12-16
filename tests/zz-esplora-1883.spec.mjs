// Esplorazione temporanea #1883: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { guardiaAccesa } from './helpers/guardia.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

const PAGINA = `<!doctype html><title>ESPLORA</title><p>ok</p><script>
function fnv(s) { var a = 2166136261; for (var i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); }
function tela() { var c = document.createElement('canvas'); c.width = 60; c.height = 30; var x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 60, 30); x.fillStyle = '#000'; x.font = '14px sans-serif'; x.fillText('filo', 3, 20); return c; }
function err(f) { try { f(); return 'nessuno'; } catch (e) { return { s: String(e.stack), n: e.name, m: e.message }; } }
function pile() {
  var cw = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get;
  return {
    append: err(function () { document.body.appendChild('x'); }),
    toData: err(function () { HTMLCanvasElement.prototype.toDataURL.call({}); }),
    cw: err(function () { cw.call({}); }),
    gid: err(function () { CanvasRenderingContext2D.prototype.getImageData.call({}, 0, 0, 1, 1); }),
    gctx: err(function () { HTMLCanvasElement.prototype.getContext.call({}, '2d'); }),
    inner: err(function () { Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML').set.call({}, 'x'); }),
    ts: err(function () { Function.prototype.toString.call(1); }),
  };
}
function select() {
  var c = tela(), out = {};
  var s = document.createElement('select'); document.body.appendChild(s);
  var o = document.createElement('option'); o.appendChild(document.createElement('iframe'));
  var n0 = window.length; s.options[0] = o; var n1 = window.length;
  var w = window[window.length - 1];
  out.n = [n0, n1];
  out.opt0 = fnv(w.HTMLCanvasElement.prototype.toDataURL.call(c));
  out.pagina = fnv(c.toDataURL());
  return out;
}
async function cambio(altro) {
  var c = tela(), out = { pagina: fnv(c.toDataURL()) };
  var f = document.createElement('iframe'); document.body.appendChild(f);
  var td = f.contentWindow.HTMLCanvasElement.prototype.toDataURL;
  var carico = new Promise(function (r) { f.onload = r; });
  f.src = altro; await carico;
  out.dopo = fnv(td.call(c));
  return out;
}
function gl2() {
  var c = document.createElement('canvas'); c.width = 16; c.height = 16;
  var g = c.getContext('webgl2'); if (!g) return null;
  g.clearColor(0.2, 0.4, 0.6, 1); g.clear(g.COLOR_BUFFER_BIT);
  var d = new Uint8Array(16 * 16 * 4); g.readPixels(0, 0, 16, 16, g.RGBA, g.UNSIGNED_BYTE, d);
  var b = g.createBuffer(); g.bindBuffer(g.PIXEL_PACK_BUFFER, b); g.bufferData(g.PIXEL_PACK_BUFFER, 16 * 16 * 4, g.STREAM_READ);
  g.readPixels(0, 0, 16, 16, g.RGBA, g.UNSIGNED_BYTE, 0);
  var e = new Uint8Array(16 * 16 * 4); g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, e);
  return { diretto: fnv(Array.prototype.join.call(d)), buffer: fnv(Array.prototype.join.call(e)) };
}
</script>`;

test('esplora', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const altro = testServer.html('<p>altro</p>', { pubblico: true });
  const url = testServer.html(PAGINA);
  const page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
  const pileAsync = async () => {
    const out = {};
    await new Promise((r) => setTimeout(r, 10));
    try { document.body.appendChild(null); } catch (e) { out.append = e.stack; }
    try { HTMLCanvasElement.prototype.toDataURL.call({}); } catch (e) { out.toData = e.stack; }
    try { Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get.call({}); } catch (e) { out.cw = e.stack; }
    const f = document.createElement('iframe'); document.body.appendChild(f);
    try { f.contentWindow.HTMLCanvasElement.prototype.toDataURL.call({}); } catch (e) { out.toDataRiq = e.stack; }
    try { f.contentWindow.document.body.appendChild(null); } catch (e) { out.appendRiq = e.stack; }
    // il load di un riquadro in un'opzione
    const s = document.createElement('select'); document.body.appendChild(s);
    const o = document.createElement('option'); const g = document.createElement('iframe'); o.appendChild(g);
    let caricato = 0; g.addEventListener('load', () => { caricato++; });
    let carD = 0; document.addEventListener('load', () => { carD++; }, true);
    s.options[0] = o; out.loadSubito = [caricato, carD];
    await new Promise((r) => setTimeout(r, 300)); out.loadDopo = [caricato, carD];
    return out;
  };
  const leggi = async () => ({
    pileAsync: await page.evaluate(pileAsync),
    pile: await page.evaluate(() => window.pile()),
    select: await page.evaluate(() => window.select()),
    cambioData: await page.evaluate(() => window.cambio('data:text/html,<p>x')),
    cambioAltro: await page.evaluate((a) => window.cambio(a), altro),
    gl2: await page.evaluate(() => window.gl2()),
  });
  const on = await leggi();
  await setFpMode(openTab, 'off');
  await page.goto(url);
  await page.waitForFunction(() => document.readyState === 'complete');
  const off = await leggi();
  console.log('ESPLORA ' + JSON.stringify({ on: on.pileAsync, off: off.pileAsync }, null, 1));
});
