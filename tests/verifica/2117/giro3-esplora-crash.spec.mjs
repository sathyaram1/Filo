// Esplorazione, da cancellare: fin dove arriva la memoria del main con errori molto grandi.
import { test, expect } from '../../fixtures/electron.mjs';

const MB = Number(process.env.ESPLORA_MB || 128);
const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Errori enormi</title></head><body><h1>Log</h1>
<script>
  const grande = 'x'.repeat(${MB} * 1024 * 1024);
  let i = 0;
  const giro = () => { console.error('risposta ' + i + ': ' + grande); document.title = 'Scritti ' + (++i); if (i < 15) setTimeout(giro, 300); };
  giro();
</script></body></html>`;

test('esplora', async ({ app, openTab, testServer }) => {
  test.setTimeout(300_000);
  const prima = await app.evaluate(() => Math.round(process.memoryUsage().rss / 1048576));
  const page = await testServer.openReady(openTab, PAGINA);
  for (let k = 0; k < 60; k++) {
    await new Promise((r) => setTimeout(r, 2000));
    let t = '', m = -1;
    try { t = await page.title(); } catch (e) { t = 'pagina: ' + e.message.slice(0, 80); }
    try { m = await app.evaluate(() => Math.round(process.memoryUsage().rss / 1048576)); } catch (e) { console.log('[esplora] main non risponde:', e.message.slice(0, 120)); break; }
    console.log(`[esplora] ${t} rss main ${m} MB (prima ${prima})`);
    if (t === 'Scritti 15') break;
  }
  expect(true).toBe(true);
});
