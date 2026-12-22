// #2378.2 giro 2 — la bozza del sito arriva tardi al posto del testo di Filo e lo contiene (il messaggio continuato da
// un altro dispositivo): resta intera.
import { test, expect } from '../../fixtures/electron.mjs';
import { pagina, ricarica, scrive, testo } from './aiuti.mjs';

test('r3 una bozza del sito che comincia col testo di Filo non perde quel pezzo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ bozza: 5000 }));
  await scrive(page, app, 'Ciao Marta');
  await page.evaluate(() => localStorage.setItem('bozza', 'Ciao Marta, ci vediamo alle otto da te'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 4800 }).toBe('Ciao Marta');
  await page.waitForTimeout(6000);
  expect(await testo(page)).toBe('Ciao Marta, ci vediamo alle otto da te');
});
