// #3497, giro 2, r1: la frase di un disegno non riuscito dice la causa vera, e «Riprova» c'è solo se riprovare può servire.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { accendi, spegni, coiCrediti, stato } from './giro2-finto-openrouter.mjs';

test.beforeAll(accendi);
test.afterAll(spegni);
test.beforeEach(() => { stato.azzera(); });

async function disegnoRifiutato(app, risposta) {
  await coiCrediti(app);
  const h = await home(app);
  stato.risposta = risposta;
  await chiedi(h, 'disegnami un gatto');
  const bolla = h.locator('.dash-bubble-filo').last();
  await expect(bolla).toContainText('Niente disegno: ', { timeout: 40_000 });
  await expect(h.locator('#sendBtn')).toBeVisible();
  return { bolla, riprova: h.locator('.dash-riprova-immagine') };
}

for (const codice of [502, 503, 504]) {
  test(`r1 il produttore non risponde (${codice}): «non sono riuscito a disegnarla» e «Riprova», senza mandare a cambiare modello`, async ({ app }) => {
    test.setTimeout(120_000);
    const { bolla, riprova } = await disegnoRifiutato(app, [codice, { error: { code: codice, message: 'Provider returned error' } }]);
    await expect(riprova).toHaveCount(1);
    await expect(bolla).toContainText('non sono riuscito a disegnarla');
    await expect(bolla).not.toContainText(/Modelli per azione|black-forest-labs\//);
  });
}

test('r1 descrizione rifiutata da chi fa il modello: niente «Riprova», che manderebbe la stessa descrizione', async ({ app }) => {
  test.setTimeout(120_000);
  const { bolla, riprova } = await disegnoRifiutato(app, [403, { error: { code: 403, message: 'Input was flagged by moderation', metadata: { reasons: ['violence'], flagged_input: 'un gatto', provider_name: 'Black Forest Labs' } } }]);
  await expect(bolla).toContainText('Prova a descriverla in un altro modo');
  await bolla.page().waitForTimeout(500);
  await expect(riprova).toHaveCount(0);
});

test('r1 rifiuto per le impostazioni di privacy dell\'account: la frase non dà la colpa alla descrizione', async ({ app }) => {
  test.setTimeout(120_000);
  const { bolla } = await disegnoRifiutato(app, [404, { error: { code: 404, message: 'No endpoints available matching your guardrail restrictions and data policy. Configure: https://openrouter.ai/settings/privacy' } }]);
  await expect(bolla).toContainText('non sono riuscito a disegnarla');
  await expect(bolla).not.toContainText('descriverla in un altro modo');
});
