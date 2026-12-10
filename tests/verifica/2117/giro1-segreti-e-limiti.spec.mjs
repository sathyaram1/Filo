// Verifica #2117, giro 1 (porta provata e chiusa): password, chiavi e carte negli errori del main e della pagina non
// partono col feedback, e i limiti di numero e lunghezza tengono e lo dicono. Finta è solo la rete (la submit nel main).

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from '../../helpers/riquadri.mjs';

const PAGINA = (corpo) => `<!doctype html><html><head><meta charset="utf-8"><title>Pagina</title></head><body>
  <h1>Pagina</h1><script>${corpo}</script></body></html>`;

test('password, chiavi e carte negli errori del main e della pagina non partono, e i limiti tengono', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    globalThis.__rete = { payload: [] };
    globalThis.SN_FEEDBACK.submit = async (p) => {
      globalThis.__rete.payload.push(p);
      return { id: 'fb-1', seq: 1, failed: [] };
    };
  });
  const chiave = `sk-or-v1-${'0123456789abcdef'.repeat(4)}`;
  await app.evaluate((_e, k) => {
    console.error(`[prova] login fallito password=Hunter2Segreta! chiave ${k}`);
    console.error(`[prova] stack lunghissimo ${'x'.repeat(200_000)}`);
  }, chiave);
  const page = await testServer.openReady(openTab, PAGINA(`
    for (let i = 1; i <= 20; i++) console.error('errore numero ' + i + ' della pagina');
    console.error('pagamento rifiutato carta 4111 1111 1111 1111 su https://banca.test/cb?token=abcdEFGH12345678xyz');
  `));
  await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  await strato.locator('.sn-fb-text').fill('il pagamento non va');
  const t0 = Date.now();
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 20_000 }).toBe(1);
  console.log(`[verifica 2117] invio con diagnosi in ${Date.now() - t0} ms`);
  const d = String((await app.evaluate(() => globalThis.__rete.payload[0])).diagnosi || '');
  expect(d).toMatch(/^Filo \S+ · Electron /);
  expect(d).not.toContain('Hunter2Segreta');
  expect(d).not.toContain(chiave);
  expect(d).not.toContain('4111 1111 1111 1111');
  expect(d).not.toContain('abcdEFGH12345678xyz');
  expect(d).toContain('[dato riservato]');
  expect(d).toContain('[tagliato: ');
  expect(d.length).toBeLessThan(30_000);
  expect(d).toContain('errore numero 20 della pagina');
  expect(d).not.toContain('errore numero 1 della pagina');
  expect(d).toMatch(/\(e \d+ più vecchi, non allegati\)/);
});
