// Esplorazione #1888: memoria del main con 20 e 80 MB di Cronologia AI.

import { test, expect } from '../../fixtures/electron.mjs';

test('memoria del main al crescere della Cronologia AI', async ({ app }) => {
  test.setTimeout(600_000);
  const misura = () => app.evaluate(async () => {
    const v8 = process.mainModule.require('v8');
    const vm = process.mainModule.require('vm');
    v8.setFlagsFromString('--expose-gc');
    const gc = vm.runInNewContext('gc');
    for (let i = 0; i < 3; i++) { gc(); await new Promise((r) => setTimeout(r, 50)); }
    const m = process.memoryUsage();
    return { heap: Math.round(m.heapUsed / 1048576), rss: Math.round(m.rss / 1048576) };
  });
  const aggiungi = (n, base) => app.evaluate(async (_e, { n, base }) => {
    const pagina = 'testo della pagina letta dal modello durante la conversazione '.repeat(175);
    const ora = Date.now();
    for (let lotto = 0; lotto < n; lotto += 500) {
      const voci = [];
      for (let i = lotto; i < Math.min(n, lotto + 500); i++) {
        voci.push({ id: `m-${base + i}`, timestamp: new Date(ora - (base + i) * 60000).toISOString(), action: 'filo_chat', model: 'm',
          input: { threadMessages: [{ role: 'user', content: `domanda ${base + i}` }], pageText: pagina, selection: 'x'.repeat(3000) },
          output: `risposta ${base + i} `.repeat(20), costEur: 0.001 });
      }
      await globalThis.SN_HISTORY.importa(voci);
    }
    return (await globalThis.SN_HISTORY.listaPagina?.() || []).length;
  }, { n, base });
  await app.evaluate(() => globalThis.SN_HISTORY.prepara());
  const zero = await misura();
  await aggiungi(2000, 0);
  const venti = await misura();
  await aggiungi(6000, 2000);
  const ottanta = await misura();
  console.log(`[esplora 1888] vuota ${JSON.stringify(zero)} 2000 voci ${JSON.stringify(venti)} 8000 voci ${JSON.stringify(ottanta)}`);
  expect(true).toBe(true);
});
