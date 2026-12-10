// #1381.1 giro 1, rilievo 2: la memoria di Filo si dà a una conversazione solo dal tasto destro, e mai prima della
// prima domanda.

import { test, expect } from '../../fixtures/electron.mjs';
import { configura, conversazione, apriPronta, chiedi, chiamate } from './aiuto.mjs';

const comando = (page) => page.getByRole('button', { name: /memoria/i })
  .or(page.getByRole('switch', { name: /memoria/i }))
  .or(page.getByRole('checkbox', { name: /memoria/i }));

test('r2 la memoria di Filo si accende da un posto fisso della pagina, anche per una conversazione nuova', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const id = await conversazione(app, 'Con memoria', [['Ciao', 'Ciao a te']]);
  const page = await apriPronta(openTab, id);
  console.log('DEBUG', await comando(page).evaluateAll((xs) => xs.map((x) => x.outerHTML.slice(0, 300))));
  await expect(comando(page).first()).toBeVisible();
  await comando(page).first().click();
  await expect.poll(() => app.evaluate(async (_e, cid) => (await globalThis.SN_CHAT_PURA_SVC.leggi(cid)).memoria, id)).toBe(true);

  // Una conversazione nuova: la memoria si dà prima della prima domanda, e la prima domanda la porta già.
  await page.locator('#nuova').click();
  await expect(comando(page).first()).toBeVisible();
  await comando(page).first().click();
  await chiedi(page, 'Come mi chiamo?');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(1);
  expect(JSON.stringify((await chiamate(app)).at(-1).messages)).toContain('Zorro');
});
