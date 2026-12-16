// Esplorazione temporanea #1883 (misura): si toglie prima della consegna.
import { test } from './fixtures/electron.mjs';

test('misura', async ({ openTab, testServer }) => {
  const url = testServer.html('<!doctype html><title>MISURA</title><body><iframe></iframe><iframe></iframe><iframe srcdoc="<p>x"></iframe><p>ok</p></body>');
  const page = await openTab(url);
  await page.waitForFunction(() => document.readyState === 'complete');
  const r = await page.evaluate(() => {
    const t = (f) => { const t0 = performance.now(); for (let i = 0; i < 10000; i++) f(); return +(performance.now() - t0).toFixed(1); };
    const d = Object.getOwnPropertyDescriptor(window, 'length');
    return { length: t(() => window.length), frames: t(() => frames.length), nativo: t(() => 1), getter: String(d.get).slice(0, 40) };
  });
  console.log('MISURA ' + JSON.stringify(r));
});
