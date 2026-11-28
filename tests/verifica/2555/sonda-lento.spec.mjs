// Sonda temporanea: dove si blocca una casella con un milione di cifre.
import { test } from '../../fixtures/electron.mjs';

test('sonda', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await app.evaluate(({ app: a }) => {
    globalThis.__crash = [];
    a.on('render-process-gone', (_e, wc, d) => { globalThis.__crash.push({ url: wc.getURL().slice(0, 60), ...d }); });
  });
  const p = await testServer.openReady(openTab, `<!doctype html><html><body><textarea id="t"></textarea>
    <script>document.getElementById('t').value='1234567890'.repeat(100000);</script></body></html>`);
  p.on('console', (m) => console.log('console', m.type(), m.text().slice(0, 200)));
  p.on('crash', () => console.log('CRASH evento pagina'));
  p.on('close', () => console.log('CLOSE evento pagina'));
  const t0 = Date.now();
  await p.locator('#t').click();
  console.log('clic', Date.now() - t0);
  await new Promise((r) => setTimeout(r, 3000));
  console.log('crash dopo clic', JSON.stringify(await app.evaluate(() => globalThis.__crash)));
  const r = await Promise.race([p.evaluate(() => 'viva').catch((e) => 'err ' + e.message.slice(0, 80)), new Promise((r) => setTimeout(() => r('timeout'), 5000))]);
  console.log('eval', r);
  await p.keyboard.press('ArrowRight').catch((e) => console.log('press err', e.message.slice(0, 80)));
  await new Promise((r) => setTimeout(r, 3000));
  console.log('crash dopo tasto', JSON.stringify(await app.evaluate(() => globalThis.__crash)));
});
