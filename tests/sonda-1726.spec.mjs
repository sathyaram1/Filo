import { test } from './fixtures/electron.mjs';

test('SONDA ombra', async ({ openTab, testServer }) => {
  const lento = testServer.html('<p>lento</p>').replace(/\/[^/]*$/, '/lento-che-non-esiste');
  const page = await testServer.openReady(openTab, '<!doctype html><body><p>x</p></body>');
  const r = await page.evaluate(async (u) => {
    const l = document.createElement('iframe'); l.src = u; document.body.append(l);
    const h = document.createElement('div'); document.body.appendChild(h);
    const f = document.createElement('iframe');
    h.attachShadow({ mode: 'closed' }).appendChild(f);
    const w = window[window.length - 1];
    return [window.length, w === f.contentWindow, String(w.MediaDevices.prototype.getUserMedia).slice(0, 60), w.MediaDevices.prototype.getUserMedia === MediaDevices.prototype.getUserMedia];
  }, lento);
  console.log('OMBRA', JSON.stringify(r));
});
