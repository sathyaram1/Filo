// Esplorazione del giro 2 (si cancella).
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

async function sonda() {
  const out = {};
  const prova = (k, f) => { try { f(); out[k] = 'nessun errore'; } catch (e) { out[k] = `${e && e.name}|${e && e.message}|${e && e.stack}`; } };
  const attendi = async (k, f) => { try { await f(); out[k] = 'nessun errore'; } catch (e) { out[k] = `${e && e.name}|${e && e.message}|${e && e.stack}`; } };
  const f = document.createElement('iframe'); document.body.appendChild(f);
  const W = f.contentWindow;
  const c = W.document.createElement('canvas');
  prova('riquadro toBlob stringa', () => c.toBlob('x'));
  prova('riquadro webgl1 readPixels', () => W.document.createElement('canvas').getContext('webgl').readPixels(0, 0));
  prova('offscreen getImageData', () => new OffscreenCanvas(4, 4).getContext('2d').getImageData());
  prova('measureText', () => document.createElement('canvas').getContext('2d').measureText());
  prova('getParameter', () => document.createElement('canvas').getContext('webgl').getParameter());
  prova('getChannelData', () => new AudioBuffer({ length: 4, sampleRate: 44100 }).getChannelData(5));
  const L = Error.stackTraceLimit;
  Error.stackTraceLimit = 2;
  prova('limite 2 getImageData', () => document.createElement('canvas').getContext('2d').getImageData());
  Error.stackTraceLimit = 50;
  const prof = (n) => (n ? prof(n - 1) : document.createElement('canvas').getContext('2d').getImageData());
  prova('limite 50 profondo', () => prof(30));
  Error.stackTraceLimit = L;
  await attendi('createImageBitmap vuoto', () => createImageBitmap(new ImageData(1, 1), 0, 0, 0, 0));
  Error.prepareStackTrace = (e, s) => e.message + '#' + s.length + '#' + s.map((x) => x.getFunctionName()).join(',');
  prova('preparata getImageData', () => document.createElement('canvas').getContext('2d').getImageData());
  await attendi('preparata convertToBlob', () => new OffscreenCanvas(0, 0).convertToBlob());
  Error.prepareStackTrace = undefined;
  const ds = Object.getOwnPropertyDescriptor(window, 'self') || Object.getOwnPropertyDescriptor(Window.prototype, 'self');
  out.selfDescr = `${typeof ds.get}|${typeof ds.set}|${ds.enumerable}|${ds.configurable}|${ds.get && ds.get.name}|${ds.get && Function.prototype.toString.call(ds.get)}`;
  const dp = Object.getOwnPropertyDescriptor(window, 'parent') || Object.getOwnPropertyDescriptor(Window.prototype, 'parent');
  out.parentDescr = `${typeof dp.get}|${typeof dp.set}|${dp.get && dp.get.name}|${dp.get && Function.prototype.toString.call(dp.get)}`;
  out.selfUguale = self === window && parent === window && W.self === W && W.parent === window;
  // Prestazioni: lettura di self in un ciclo che cambia il documento.
  const box = document.createElement('div'); document.body.appendChild(box);
  for (let i = 0; i < 3000; i++) box.appendChild(document.createElement('span'));
  for (let i = 0; i < 5; i++) document.body.appendChild(document.createElement('iframe'));
  let t = performance.now();
  for (let i = 0; i < 2000; i++) { box.appendChild(document.createElement('b')); if (!self.document) break; }
  out.msMutando = Math.round(performance.now() - t);
  t = performance.now();
  let n = 0; for (let i = 0; i < 200000; i++) if (self) n++;
  out.msLetture = Math.round(performance.now() - t);
  // Replaceable: self assegnato in un riquadro.
  const g = document.createElement('iframe'); document.body.appendChild(g);
  g.contentWindow.eval('self = 42; parent = 7');
  out.sostituito = `${g.contentWindow.eval('self')}|${g.contentWindow.eval('parent')}`;
  return out;
}

test('sonda', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const { on, off } = await protettaPoiOff(openTab, testServer, sonda);
  console.log('ON', JSON.stringify(on, null, 1));
  console.log('OFF', JSON.stringify(off, null, 1));
  for (const k of Object.keys(off)) if (!/^ms/.test(k)) expect.soft(on[k], k).toBe(off[k]);
});
