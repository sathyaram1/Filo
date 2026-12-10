// Verifica #2117, giro 1: dal riquadro del feedback partono versione ed errori senza i dati riservati che contengono,
// nei limiti di numero e lunghezza; e gli errori di un sito lasciato prima, nella stessa scheda, non partono con
// il feedback scritto dal sito dopo. Finta è solo la rete (la submit nel main), come in feedback-diagnosi.spec.mjs.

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

async function mandaDalRiquadro(app, page, testo) {
  await nelMondoDiFilo(app, page, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  await strato.locator('.sn-fb-text').fill(testo);
  const prima = await app.evaluate(() => globalThis.__rete.payload.length);
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 20_000 }).toBe(prima + 1);
  return app.evaluate((_e, i) => globalThis.__rete.payload[i], prima);
}

test('password, chiavi e carte negli errori del main e della pagina non partono, e i limiti tengono', async ({ app, openTab, testServer }) => {
  await reteFinta(app);
  const chiave = `sk-or-v1-${'0123456789abcdef'.repeat(4)}`;
  await app.evaluate((_e, k) => {
    console.error(`[prova] login fallito password=Hunter2Segreta! chiave ${k}`);
    console.error(`[prova] stack lunghissimo ${'x'.repeat(200_000)}`);
  }, chiave);
  // Venti errori diversi dalla pagina, l'ultimo con una carta e un token nell'indirizzo.
  const page = await testServer.openReady(openTab, PAGINA(`
    for (let i = 1; i <= 20; i++) console.error('errore numero ' + i + ' della pagina');
    console.error('pagamento rifiutato carta 4111 1111 1111 1111 su https://banca.test/cb?token=abcdEFGH12345678xyz');
  `));
  const t0 = Date.now();
  const partito = await mandaDalRiquadro(app, page, 'il pagamento non va');
  console.log(`[verifica 2117] invio con diagnosi in ${Date.now() - t0} ms`);
  const d = String(partito.diagnosi || '');
  expect(d).toMatch(/^Filo \S+ · Electron /);
  expect(d).not.toContain('Hunter2Segreta');
  expect(d).not.toContain(chiave);
  expect(d).not.toContain('4111 1111 1111 1111');
  expect(d).not.toContain('abcdEFGH12345678xyz');
  expect(d).toContain('[dato riservato]');
  // Lo stack da 200.000 caratteri arriva tagliato e lo dice; della pagina restano gli ultimi quindici, e il testo lo dice.
  expect(d).toContain('[tagliato: ');
  expect(d.length).toBeLessThan(30_000);
  expect(d).toContain('errore numero 20 della pagina');
  expect(d).not.toContain('errore numero 1 della pagina');
  expect(d).toMatch(/\(e \d+ più vecchi, non allegati\)/);
});

test('gli errori di un sito lasciato prima nella stessa scheda non partono col feedback del sito dopo', async ({ app, openTab, testServer }) => {
  await reteFinta(app);
  const page = await testServer.openReady(openTab, PAGINA(`console.error('errore del sito di prima, ordine 55821 di mario.rossi');`), { pubblico: true });
  await expect.poll(() => page.title()).toBe('Pagina');
  // Lo stesso utente, nella stessa scheda, va su un altro sito e da lì scrive il feedback.
  const dopo = testServer.html(PAGINA(`console.error('errore del sito di adesso');`));
  await page.evaluate((u) => { location.href = u; }, dopo);
  let qui = null;
  await expect.poll(() => {
    qui = app.windows().find((w) => w.url() === dopo) || null;
    return !!qui;
  }, { timeout: 15_000 }).toBe(true);
  await qui.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  const partito = await mandaDalRiquadro(app, qui, 'qui non funziona');
  const d = String(partito.diagnosi || '');
  expect(d).toContain('errore del sito di adesso');
  expect(d).not.toContain('errore del sito di prima');
});
