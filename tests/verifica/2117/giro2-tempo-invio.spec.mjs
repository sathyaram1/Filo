// Verifica #2117, giro 2 (misura): quanto ci mette il riquadro a consegnare un feedback dal clic su Invia, col primo
// invio della sessione e col secondo. Finta è solo la rete (la submit nel main).

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from '../../helpers/riquadri.mjs';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Pagina</title></head><body>
  <h1>Pagina</h1><script>console.error('un errore della pagina');</script></body></html>`;

test('tempo di consegna del feedback dal riquadro', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    globalThis.__rete = { payload: [] };
    globalThis.SN_FEEDBACK.submit = async (p) => {
      globalThis.__rete.payload.push(p);
      return { id: `fb-${globalThis.__rete.payload.length}`, seq: 1, failed: [] };
    };
  });
  await app.evaluate(() => console.error('[prova] un errore del main'));
  const page = await testServer.openReady(openTab, PAGINA);
  for (let giro = 1; giro <= 2; giro++) {
    await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
    const strato = await paginaDelloStrato(app, page);
    await expect(strato.locator('.sn-fb-modal')).toBeVisible();
    await strato.locator('.sn-fb-text').fill(`il pulsante non risponde, giro ${giro}`);
    const t0 = Date.now();
    await strato.locator('.sn-fb-send').click();
    await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 20_000, intervals: [25] }).toBe(giro);
    console.log(`[tempo 2117] invio ${giro}: ${Date.now() - t0} ms`);
    await expect(strato.locator('.sn-fb-modal')).toBeHidden({ timeout: 10_000 });
  }
});
