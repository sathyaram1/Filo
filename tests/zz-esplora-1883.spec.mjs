// Esplorazione temporanea #1883: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

async function porte(altro) {
  const fnv = (s) => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); };
  const c = document.createElement('canvas'); c.width = 80; c.height = 40;
  const x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24);
  const leggi = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const opzione = () => { const o = document.createElement('option'); o.appendChild(document.createElement('iframe')); return o; };
  const out = { pagina: fnv(c.toDataURL()) };
  { const s = document.createElement('select'); document.body.appendChild(s); s.options[0] = opzione(); out.elencoOpzioni = leggi(window[window.length - 1]); }
  { const s = document.createElement('select'); document.body.appendChild(s); s[0] = opzione(); out.menuPerIndice = leggi(frames[frames.length - 1]); }
  { const s = document.createElement('select'); document.body.appendChild(s); s.appendChild(document.createElement('option')); s.options[0] = opzione(); out.opzioneSostituita = leggi(window[window.length - 1]); }
  const carico = (f) => new Promise((r) => { f.addEventListener('load', r, { once: true }); setTimeout(r, 4000); });
  const blob = (tb) => new Promise((res) => tb.call(c, (b) => { const fr = new FileReader(); fr.onload = () => res(fnv(fr.result)); fr.readAsDataURL(b); }));
  const prova = async (src, conBlob, iniziale) => {
    const f = document.createElement('iframe');
    if (iniziale) { f.src = iniziale; document.body.appendChild(f); await carico(f); } else document.body.appendChild(f);
    const P = f.contentWindow.HTMLCanvasElement.prototype, td = P.toDataURL, tb = P.toBlob;
    f.src = src; await carico(f);
    try { return conBlob ? await blob(tb) : fnv(td.call(c)); } catch (e) { return 'errore ' + e.message; }
  };
  out.paginaBlob = await blob(HTMLCanvasElement.prototype.toBlob);
  out.vuotoAltroSito = await prova(altro);
  out.vuotoAltroSitoToBlob = await prova(altro, true);
  out.vuotoData = await prova('data:text/html,<p>x</p>');
  out.vuotoDataToBlob = await prova('data:text/html,<p>x</p>', true);
  out.stessoSitoPoiAltroSito = await prova(altro, false, location.href + '?stesso');
  { const gc = document.createElement('canvas'); gc.width = 32; gc.height = 16;
    const gl = gc.getContext('webgl2', { preserveDrawingBuffer: true });
    gl.clearColor(0.2, 0.4, 0.6, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(3, 2, 9, 5); gl.clearColor(0.9, 0.1, 0.3, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
    const a = new Uint8Array(32 * 16 * 4); gl.readPixels(0, 0, 32, 16, gl.RGBA, gl.UNSIGNED_BYTE, a); out.gl2Diretto = fnv(a.join());
    const b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, 32 * 16 * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, 32, 16, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    const e = new Uint8Array(32 * 16 * 4); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, e); out.gl2Buffer = fnv(e.join());
    out.glErr = gl.getError();
  }
  return out;
}

test('esplora', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html('<!doctype html><title>ESPLORA</title><body><p>ok</p></body>');
  const altro = testServer.html('<p>altro</p>', { pubblico: true });
  const page = await openTab(url);
  await page.waitForFunction(() => document.readyState === 'complete');
  const on = await page.evaluate(porte, altro);
  await setFpMode(openTab, 'off');
  await page.goto(url + '?o');
  await page.waitForFunction(() => document.readyState === 'complete');
  const off = await page.evaluate(porte, altro);
  console.log('ESPLORA ' + JSON.stringify({ on, off }, null, 1));
});
