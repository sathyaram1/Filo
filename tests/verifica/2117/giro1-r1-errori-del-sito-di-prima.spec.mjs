// Verifica #2117, giro 1, rilievo 1: gli errori di un sito lasciato prima, nella stessa scheda, non partono con il
// feedback scritto dal sito dopo. Finta è solo la rete (la submit nel main), come in feedback-diagnosi.spec.mjs.

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from '../../helpers/riquadri.mjs';

async function reteFinta(app) {
  await app.evaluate(() => {
    globalThis.__rete = { payload: [] };
    globalThis.SN_FEEDBACK.submit = async (p) => {
      globalThis.__rete.payload.push(p);
      return { id: `fb-${globalThis.__rete.payload.length}`, seq: 1, failed: [] };
    };
  });
}

const PAGINA = (corpo) => `<!doctype html><html><head><meta charset="utf-8"><title>Pagina</title></head><body>
  <h1>Pagina</h1><script>${corpo}</script></body></html>`;

test('r1 gli errori di un sito lasciato prima nella stessa scheda non partono col feedback del sito dopo', async ({ app, openTab, testServer }) => {
  await reteFinta(app);
  const page = await testServer.openReady(openTab, PAGINA(`console.error('errore del sito di prima, ordine 55821 di mario.rossi');`), { pubblico: true });
  await expect.poll(() => page.title()).toBe('Pagina');
  // Nella stessa scheda l'utente va su un altro sito e da lì scrive il feedback.
  const dopo = testServer.html(PAGINA(`console.error('errore del sito di adesso');`));
  await page.evaluate((u) => { location.href = u; }, dopo);
  let qui = null;
  await expect.poll(() => {
    qui = app.windows().find((w) => w.url() === dopo) || null;
    return !!qui;
  }, { timeout: 15_000 }).toBe(true);
  await qui.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });

  await nelMondoDiFilo(app, qui, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, qui);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  // Anche la riga aperta, che dice cosa parte, non deve mostrarli.
  const riga = strato.locator('.sn-fb-diagnosi');
  await riga.locator('summary').click();
  await expect(riga.locator('pre')).toContainText('errore del sito di adesso');
  await expect(riga.locator('pre')).not.toContainText('errore del sito di prima');

  await strato.locator('.sn-fb-text').fill('qui non funziona');
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 20_000 }).toBe(1);
  const d = String((await app.evaluate(() => globalThis.__rete.payload[0])).diagnosi || '');
  expect(d).toContain('errore del sito di adesso');
  expect(d).not.toContain('errore del sito di prima');
});
