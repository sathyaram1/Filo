// Verifica #2555 giro 2, rilievo 2: il tasto destro sulla barra laterale è ancora un elenco di voci scritte, mentre la
// linguetta delle schede e il resto del tasto destro di Filo sono a icone.

import { test, expect } from '../../fixtures/electron.mjs';
import { barraPage, comandaBarra, pannelloFermo, menuAperto } from '../../helpers/barra.mjs';

test('r2 il menu di un\'icona della barra laterale è a icone, senza righe di testo', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><html><body><p>pagina</p></body></html>');
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await barra.locator('#fisse .ico[data-comando="history"]').click({ button: 'right' });
  const menu = await menuAperto(app);
  expect(menu, 'il menu di Memorie non si è aperto').toBeTruthy();
  const righe = await menu.evaluate(() => [...document.querySelectorAll('button.item, .item')]
    .filter((b) => b.getClientRects().length && b.innerText.trim()).map((b) => b.innerText.trim()));
  expect(righe, 'voci scritte nel menu della barra laterale').toEqual([]);
});
