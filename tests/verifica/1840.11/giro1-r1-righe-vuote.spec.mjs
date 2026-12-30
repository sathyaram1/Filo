import { test, expect } from '../../fixtures/electron.mjs';
import { chiediAllAiuto } from './aiuto.mjs';

test('r1 una casella con centomila righe vuote non ferma la pagina quando si chiama l’Aiuto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(180_000);
  const page = await testServer.openReady(openTab, `<!doctype html><title>Nota</title><body><h1>Nota</h1><textarea id="c" name="nota"></textarea><button>Vai</button>
    <script>document.getElementById('c').value = 'inizio' + '\\n'.repeat(100000) + 'fine';
      window.__fermo = 0; let p = performance.now(); setInterval(() => { const o = performance.now(); window.__fermo = Math.max(window.__fermo, o - p); p = o; }, 20);</script></body>`);
  await page.evaluate(() => { window.__fermo = 0; });
  await chiediAllAiuto(app, shell, page);
  const fermo = await page.evaluate(() => window.__fermo);
  console.log('pagina ferma per', Math.round(fermo), 'ms');
  expect(fermo).toBeLessThan(1500);
});
