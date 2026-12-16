// Sonda temporanea della correzione #1883: si cancella prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { guardiaAccesa } from './helpers/guardia.mjs';

function sonda() {
  const out = {};
  const c = document.createElement('canvas'); c.width = 4; c.height = 4;
  const x = c.getContext('2d');
  const g = document.createElement('canvas').getContext('webgl');
  const casi = {
    getImageData: () => x.getImageData(),
    appendChild: () => document.body.appendChild(null),
    appendChildDoc: () => document.body.appendChild(document),
    toDataURLsym: () => c.toDataURL(Symbol('x')),
    readPixels2: () => g.readPixels(0, 0),
    readPixelsF32: () => g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Float32Array(4)),
    illegal: () => HTMLCanvasElement.prototype.toDataURL.call({}),
    setter: () => { Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width').set.call({}, 1); },
    createElement: () => document.createElement('a b'),
    querySelector: () => document.querySelector('##'),
    putImageData: () => x.putImageData(),
  };
  for (const k of Object.keys(casi)) {
    try { casi[k](); out[k] = 'nessuno'; } catch (e) {
      const head = String(e.stack).split('\n')[0];
      out[k] = { tipo: e.constructor.name, msg: e.message, head, righe: String(e.stack).split('\n').length };
    }
  }
  return out;
}

test('sonda pile', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>S</title><p>ok</p>');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
  const on = await page.evaluate(sonda);
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator('input[name="fp-mode"][value="off"]').check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
  await page.goto(testServer.html('<title>S2</title><p>ok</p>'));
  await page.waitForFunction(() => document.readyState === 'complete');
  const off = await page.evaluate(sonda);
  console.log('SONDA ' + JSON.stringify({ on, off }, null, 1));
});
