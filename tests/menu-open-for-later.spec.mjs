// Feedback #252: «Aperti per dopo» si raggiunge da un ingresso stabile, non solo digitando l'indirizzo. «Salva per dopo»
// chiude la scheda: senza questa voce nell'elenco del «+» la lista di ciò che hai messo da parte non ha una porta.

import { test, expect } from './fixtures/electron.mjs';
import { elencoDellaBarra } from './helpers/barra.mjs';

test('dall\'elenco del «+» si arriva davvero alla lista "Aperti per dopo"', async ({ app }) => {
  const barra = await elencoDellaBarra(app);
  const voce = barra.locator('#elenco .cosa[data-id="perDopo"]');
  await expect(voce).toHaveAttribute('aria-label', 'Aperti per dopo');
  await expect(voce.locator('svg')).toHaveCount(1);
  await voce.click();

  let page = null;
  await expect.poll(() => {
    page = app.windows().find((w) => { try { return w.url().startsWith('filo://home/home.html'); } catch (_) { return false; } }) || null;
    return Boolean(page);
  }, { timeout: 8000, message: 'la scheda della lista non si è aperta' }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect.poll(() => page.locator('#title').innerText(), { timeout: 8000 }).toContain('Aperti per dopo');
});
