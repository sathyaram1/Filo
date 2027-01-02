// #4508, rilievo 1: nel documento sulla privacy due voci dell'elenco dei contatori sono diventate una sola.
import { test, expect } from '../../fixtures/electron.mjs';

test('r1 «Cosa fai delle risposte nei riquadri» è una voce sua dell’elenco, nella pagina che si apre dall’interruttore', async ({ openTab }) => {
  const page = await openTab('filo://transparency/transparency.html?doc=privacy-completa#contatori-e-percorsi');
  await expect(page.locator('li', { hasText: 'Cosa fa Filo per la tua sicurezza' }).last()).toBeVisible({ timeout: 15_000 });
  await page.locator('li', { hasText: 'Cosa fai delle risposte nei riquadri' }).last().scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'tests/.shots/v-privacy.png' });
  await expect(page.locator('li').filter({ hasText: /^\s*Cosa fai delle risposte nei riquadri/ })).toHaveCount(1);
});
