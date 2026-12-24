// #3497, giro 2, r2: la stima accanto a «Crea immagini in chat» è quella del modello che disegna davvero.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { accendi, spegni, coiCrediti, stato, KLEIN } from './giro2-finto-openrouter.mjs';

test.beforeAll(accendi);
test.afterAll(spegni);
test.beforeEach(() => { stato.azzera(); });

test('r2 con «solo modelli a pesi aperti» disegna Klein, e la stima delle Preferenze è la sua', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await coiCrediti(app);
  const h = await home(app);
  const pref = await openTab('filo://preferences/preferences.html');
  const stima = pref.locator('#creaImmaginiStima');
  await expect(stima).toHaveText(/circa [\d.]+ crediti al mese/, { timeout: 15_000 });
  const crediti = async () => Number(/circa ([\d.]+) crediti/.exec(await stima.textContent())?.[1].replace('.', '') || NaN);
  const flux = await crediti();
  await h.evaluate(() => window.filo.message({ type: 'update_settings', settings: { openWeightsOnly: true } }));
  await chiedi(h, 'disegnami un gatto');
  await expect(h.locator('.dash-bubble-filo .filo-galleria-img[data-generata="1"]')).toHaveCount(1, { timeout: 40_000 });
  expect(stato.immagini.map((r) => r.model), 'chi ha disegnato').toEqual([KLEIN]);
  // Klein costa 0,009 $ a immagine contro 0,01125 $: la cifra scende dello stesso rapporto.
  await expect.poll(crediti, { timeout: 15_000 }).toBeLessThan(flux * 0.85);
});
