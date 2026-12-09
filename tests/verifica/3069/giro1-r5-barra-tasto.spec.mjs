// Verifica #3069, giro 1: passando su «Chiedi a Filo» nella barra laterale il suggerimento dice ancora la sua
// combinazione di tasti, come prima che prendesse la f del logo.
import { test, expect } from '../../fixtures/electron.mjs';
import { barraPage, comandaBarra } from '../../helpers/barra.mjs';

test('r5 l\'icona «Chiedi a Filo» della barra laterale dice la sua combinazione di tasti', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Sito</title><body style="padding:40px"><h1>Un sito</h1></body>');
  await comandaBarra(app, 'clic');
  const barra = await barraPage(app);
  const icona = barra.locator('#nav .ico[data-id="help"]');
  await expect(icona).toBeAttached({ timeout: 8000 });
  await barra.screenshot({ path: 'tests/.shots/v3069-r4-barra.png' }).catch(() => {});
  // Il suggerimento al passaggio: «nome (tasti)», come Indietro o Ricarica.
  await expect.poll(() => icona.getAttribute('data-sugg'), { timeout: 8000 }).toMatch(/^Chiedi a Filo \(.+\)$/);
});
