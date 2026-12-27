// r6, r7, r10: la pagina Ricorrenti con tanti compiti, la casella del compito nuovo usata per i bonus, le cadenze da tastiera.
import { test, expect } from '../../fixtures/electron.mjs';
import { prepara, copione, chiamate, compito, s, PAGINA } from './aiuto.mjs';

test('r6 con venti compiti, il clic su uno in fondo mostra la sua scheda', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await prepara(app);
  await app.evaluate(async () => { for (let i = 1; i <= 20; i++) await globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: `Compito numero ${i}`, testo: 'Cerca.', cadenza: 'mese' }); });
  const page = await openTab(PAGINA);
  const c = compito(page, 'Compito numero 20');
  await c.scrollIntoViewIfNeeded();
  await c.click();
  await expect(page.locator('#scheda h2')).toHaveText('Compito numero 20');
  await expect(page.locator('#scheda h2')).toBeInViewport();
});

test('r7 chi scrive i suoi dati per i bonus nella casella del compito nuovo: chi scrive il compito sa che c’è il cerca bonus', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await prepara(app);
  const page = await openTab(PAGINA);
  await copione(app, 'scrittura', [[s('compito', { titolo: 'Bonus famiglia', testo: 'Cerca i bonus.', cadenza: 'settimana' })]]);
  await page.locator('#detto').fill('dimmi i bonus che mi spettano: ISEE 12.300 e un figlio disabile');
  await page.locator('#detto').press('Enter');
  await expect.poll(async () => (await chiamate(app, 'scrittura')).length).toBeGreaterThan(0);
  const [c] = await chiamate(app, 'scrittura');
  expect(`${c.messages[0].content} ${JSON.stringify(c.tools)}`).toMatch(/bonus/i);
});

test('r10 le cadenze da tastiera: dopo una freccia il fuoco resta sulla scelta', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await prepara(app);
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Cerca.', cadenza: 'giorno' }));
  const page = await openTab(PAGINA);
  await compito(page, 'Concerti').click();
  await page.locator('.ric-cadenze input').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.ric-cadenze label', { hasText: 'Ogni settimana' }).locator('input')).toBeChecked();
  await expect.poll(async () => (await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.tutti())).find((x) => x.tipo === 'utente').cadenza).toBe('settimana');
  await page.waitForTimeout(500);
  await expect(page.locator('.ric-cadenze label', { hasText: 'Ogni settimana' }).locator('input')).toBeFocused();
});
