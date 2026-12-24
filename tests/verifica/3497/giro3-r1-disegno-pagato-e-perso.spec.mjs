// #3497, giro 3, r1: un disegno che Filo non sa mostrare (i modelli Recraft vettoriali consegnano solo SVG, lo dice il
// catalogo) non si paga per perderlo, e «Riprova» non lo fa pagare di nuovo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { accendi, spegni, coiCrediti, stato } from './giro3-finto-openrouter.mjs';

test.beforeAll(accendi);
test.afterAll(spegni);
test.beforeEach(() => { stato.azzera(); });

const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>').toString('base64');

test('r1 un modello che consegna solo SVG: l\'immagine si vede, o Filo dice perché senza spendere', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  stato.risposta = (b) => (b.model.startsWith('recraft/')
    ? [200, { data: [{ b64_json: SVG, media_type: 'image/svg+xml' }], usage: { cost: 0.08 } }, { 'X-Provider-Name': 'Recraft' }] : null);
  const o = await openTab('filo://options/options.html');
  await expect(o.locator('#aggiungiScelta')).toBeVisible({ timeout: 20_000 });
  await o.locator('#aggiungiScelta').selectOption('image_gen');
  await o.locator('.sn-scelta-row[data-action="image_gen"] .sn-chain-input').first().fill('recraft/recraft-v4.1-vector');
  await o.keyboard.press('Tab');
  await o.waitForTimeout(3000);
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  const bolla = h.locator('.dash-bubble-filo').last();
  await expect(bolla).toContainText(/Niente disegno|Ecco il disegno/, { timeout: 40_000 });
  const viste = await h.locator('.dash-bubble-filo .filo-galleria-img[data-generata="1"]').count();
  const pagate = stato.immagini.filter((r) => r.model.startsWith('recraft/')).length;
  expect(viste, `disegni pagati a Recraft: ${pagate}; la risposta: ${await bolla.innerText()}`).toBeGreaterThanOrEqual(pagate);
});
