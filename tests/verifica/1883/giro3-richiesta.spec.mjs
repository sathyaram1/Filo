// Verifica #1883, giro 3: i tre punti della richiesta rifatti coi passi letterali della segnalazione, da uno script della pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { guardiaAccesa } from '../../helpers/guardia.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

// Lo script sta nella pagina, come lo scriverebbe un sito: il risultato finisce in window.__esito.
const SCRIPT = `<script>
window.__esito = (async () => {
  const fnv = (s) => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); };
  const pila = (f) => { try { f(); return 'nessun errore'; } catch (e) { return e.name + '|' + e.message + '|' + e.stack.split('\\n').length + '|' + e.stack; } };
  const c = document.createElement('canvas'); c.width = 64; c.height = 32;
  const x = c.getContext('2d'); x.fillStyle = '#c0392b'; x.fillRect(0, 0, 64, 32); x.fillStyle = '#fff'; x.font = '14px serif'; x.fillText('abc', 3, 20);
  const out = { pagina: fnv(c.toDataURL()) };
  out.insertBefore = pila(() => document.body.insertBefore('x', null));
  out.appendChild = pila(() => document.body.appendChild(42));
  out.toDataURLSuOggetto = pila(() => HTMLCanvasElement.prototype.toDataURL.call({}));
  out.toBlobSuOggetto = pila(() => HTMLCanvasElement.prototype.toBlob.call({}, () => {}));
  out.contentWindowSuOggetto = pila(() => Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get.call({}));
  out.contentDocumentSuOggetto = pila(() => Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentDocument').get.call({}));
  // #798.4, una riga: opzione con riquadro vuoto assegnata per posizione, ultima finestra per indice.
  { const s = document.createElement('select'); document.body.appendChild(s); const o = document.createElement('option'); o.appendChild(document.createElement('iframe')); s.options[0] = o; out.tendina = fnv(window[window.length - 1].HTMLCanvasElement.prototype.toDataURL.call(c)); }
  { const s = document.createElement('select'); document.body.appendChild(s); s.add(new Option('a')); const o = document.createElement('option'); o.appendChild(document.createElement('iframe')); s[0] = o; out.tendinaSostituita = fnv(window[window.length - 1].HTMLCanvasElement.prototype.toDataURL.call(c)); }
  // #798.5: toDataURL preso da un riquadro vuoto, poi il riquadro va su data:.
  const carico = (f) => new Promise((r) => { f.addEventListener('load', r, { once: true }); setTimeout(r, 5000); });
  { const f = document.createElement('iframe'); document.body.appendChild(f); const td = f.contentWindow.HTMLCanvasElement.prototype.toDataURL; f.src = 'data:text/html,<b>x</b>'; await carico(f); try { out.presoPrima = fnv(td.call(c)); } catch (e) { out.presoPrima = 'errore ' + e.message; } }
  // #798.5 WebGL2: readPixels in un PIXEL_PACK_BUFFER poi getBufferSubData.
  { const g = document.createElement('canvas'); g.width = 24; g.height = 12; const gl = g.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
    gl.clearColor(0.1, 0.7, 0.3, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST); gl.scissor(3, 2, 9, 5); gl.clearColor(1, 0.5, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
    const N = 24 * 12 * 4; const d = new Uint8Array(N); gl.readPixels(0, 0, 24, 12, gl.RGBA, gl.UNSIGNED_BYTE, d); out.webglDiretto = fnv(String.fromCharCode(...d));
    const b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, N, gl.STREAM_READ); gl.readPixels(0, 0, 24, 12, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    const v = new Uint8Array(N); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, v); out.webglBuffer = fnv(String.fromCharCode(...v)); out.webglErrore = gl.getError(); }
  return out;
})();
</script>`;

test('i tre punti della richiesta, da uno script della pagina: pile uguali a Off, rumore nel menu a tendina, nel riquadro passato altrove e nel buffer WebGL2', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, '<title>FP3_ON</title><p>ok</p>' + SCRIPT);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
  const on = await page.evaluate(() => window.__esito);
  await setFpMode(openTab, 'off');
  await page.goto(testServer.html('<title>FP3_OFF</title><p>ok</p>' + SCRIPT));
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 8_000 });
  expect(await page.evaluate(guardiaAccesa)).toBe(false);
  const off = await page.evaluate(() => window.__esito);

  expect(on.pagina).not.toBe(off.pagina);
  for (const k of ['insertBefore', 'appendChild', 'toDataURLSuOggetto', 'toBlobSuOggetto', 'contentWindowSuOggetto', 'contentDocumentSuOggetto']) {
    expect.soft(off[k], `${k} con Off`).toMatch(/^TypeError\|/);
    // La pila contiene l'indirizzo della pagina, diverso fra le due: si confrontano tipo, messaggio e numero di righe.
    expect.soft(on[k].split('|').slice(0, 3), k).toEqual(off[k].split('|').slice(0, 3));
  }
  for (const k of ['tendina', 'tendinaSostituita', 'presoPrima']) {
    expect.soft(on[k], `${k} col rumore della pagina`).toBe(on.pagina);
    expect.soft(off[k], `${k} con Off come la pagina`).toBe(off.pagina);
  }
  expect.soft(on.webglDiretto).not.toBe(off.webglDiretto);
  expect.soft(on.webglBuffer, 'buffer col rumore della lettura diretta').toBe(on.webglDiretto);
  expect.soft(off.webglBuffer).toBe(off.webglDiretto);
  expect.soft(on.webglErrore).toBe(0);
});
