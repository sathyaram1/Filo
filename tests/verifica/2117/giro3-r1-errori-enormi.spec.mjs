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

const memoria = (app) => app.evaluate(() => {
  try { globalThis.gc && globalThis.gc(); } catch (_) {}
  return Math.round(process.memoryUsage().heapUsed / 1048576);
});

test('r1 gli errori enormi di una pagina non restano interi nella memoria del processo principale', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const prima = await memoria(app);
  const page = await testServer.openReady(openTab, PAGINA);
  await expect.poll(() => page.title(), { timeout: 30_000 }).toBe('Scritti');
  await expect.poll(() => app.evaluate(async ({ webContents }) => {
    const wc = webContents.getAllWebContents().find((w) => { try { return w.getTitle() === 'Scritti'; } catch (_) { return false; } });
    if (!wc) return -1;
    const d = await globalThis.SN_FEEDBACK_DIAGNOSI.componi({ wc });
    return d.errori;
  }), { timeout: 30_000 }).toBeGreaterThanOrEqual(15);
  const dopo = await memoria(app);
  console.log(`[verifica 2117] memoria del processo principale: ${prima} MB prima, ${dopo} MB dopo quindici errori da ${MB} MB`);
  // Partono al più 600 caratteri per errore: tenerne di più non serve a nessuno, e il processo regge tutte le schede.
  expect(dopo - prima, 'il processo principale tiene interi in memoria gli errori enormi della pagina').toBeLessThan(30);
});
