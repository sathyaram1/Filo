// Sonda temporanea: dove si blocca una casella con un milione di cifre.
import { test } from '../../fixtures/electron.mjs';

test('sonda', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const p = await testServer.openReady(openTab, `<!doctype html><html><body><textarea id="t"></textarea>
    <script>document.getElementById('t').value='1234567890'.repeat(100000);</script></body></html>`);
  let t0 = Date.now();
  await p.locator('#t').click();
  console.log('clic', Date.now() - t0);
  t0 = Date.now();
  await p.keyboard.press('ArrowRight');
  console.log('freccia', Date.now() - t0);
  t0 = Date.now();
  await p.keyboard.type('a');
  console.log('tasto', Date.now() - t0);
  t0 = Date.now();
  await p.evaluate(() => 1);
  console.log('eval', Date.now() - t0);
});
