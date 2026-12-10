// Verifica #2117, giro 3, rilievo 1: gli errori di una pagina restano nella memoria del processo principale finché la
// scheda vive. Un errore enorme (una risposta intera scritta nel log) deve restare quanto parte, non intero.

import { test, expect } from '../../fixtures/electron.mjs';

const MB = 8;
const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Errori enormi</title></head><body><h1>Log</h1>
<script>
  const grande = 'x'.repeat(${MB} * 1024 * 1024);
  for (let i = 0; i < 15; i++) console.error('risposta del server ' + i + ': ' + grande);
  document.title = 'Scritti';
</script></body></html>`;

test('r1 gli errori enormi di una pagina non restano interi nella memoria del processo principale', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, PAGINA);
  await expect.poll(() => page.title(), { timeout: 30_000 }).toBe('Scritti');
  // Quanti caratteri degli errori di quella pagina tiene il main, letti dal registro stesso.
  const tenuti = await expect.poll(async () => app.evaluate(async ({ webContents }) => {
    const D = globalThis.SN_FEEDBACK_DIAGNOSI;
    const wc = webContents.getAllWebContents().find((w) => { try { return /Errori enormi|Scritti/.test(w.getTitle()); } catch (_) { return false; } });
    if (!wc) return -1;
    const d = await D.componi({ wc });
    globalThis.__conto = d.errori;
    return d.errori;
  }), { timeout: 30_000 }).toBeGreaterThan(0);
  void tenuti;
  global.gc && global.gc();
  const heap = await app.evaluate(() => { try { globalThis.gc && globalThis.gc(); } catch (_) {} return process.memoryUsage(); });
  const extra = Math.round((heap.heapUsed + heap.external) / 1024 / 1024);
  console.log(`[verifica 2117] errori registrati: ${await app.evaluate(() => globalThis.__conto)}, memoria del main ${extra} MB (heap ${Math.round(heap.heapUsed / 1048576)} MB, rss ${Math.round(heap.rss / 1048576)} MB)`);
  // Quindici errori da 8 MB tenuti interi sono più di 100 MB nel processo che regge tutte le schede.
  expect(heap.heapUsed / 1048576, 'il processo principale tiene in memoria gli errori enormi interi').toBeLessThan(100);
});
