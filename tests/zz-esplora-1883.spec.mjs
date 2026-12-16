// Esplorazione temporanea #1883 (misura): si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';

test('misura', async ({ openTab, testServer }) => {
  const url = testServer.html('<!doctype html><title>MISURA</title><body><iframe></iframe><iframe></iframe><iframe srcdoc="<p>x"></iframe><p>ok</p></body>');
  const misura = () => {
    const t = (f) => { const t0 = performance.now(); for (let i = 0; i < 10000; i++) f(); return +(performance.now() - t0).toFixed(1); };
    return { length: t(() => window.length), frames: t(() => frames.length) };
  };
  let page = await openTab(url);
  await page.waitForFunction(() => document.readyState === 'complete');
  const on = await page.evaluate(misura);
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator('input[name="fp-mode"][value="off"]').check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
  page = await openTab(url + '?off');
  await page.waitForFunction(() => document.readyState === 'complete');
  const off = await page.evaluate(misura);
  console.log('MISURA ' + JSON.stringify({ on, off }));
});
