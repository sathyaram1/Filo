// r2, r3: ciò che si toglie dalla pagina Ricorrenti si ritrova, e un compito rimesso resta usabile.
import { test, expect } from '../../fixtures/electron.mjs';
import { prepara, copione, compiti, fatto, compito, menuSu, s, PAGINA } from './aiuto.mjs';

test('r2 tolti due risultati, si rimettono tutti e due, anche dopo aver ricaricato', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const url = testServer.html(`<html><body><main><h1>Concerti</h1><p>${'Il 3 marzo suona A. '.repeat(20)}</p></main></body></html>`, { pubblico: true });
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Cerca.', cadenza: 'giorno' }));
  const page = await openTab(PAGINA);
  await compito(page, 'Concerti').click();
  const nov = (titolo) => s('novita', { titolo, testo: 'Al palazzetto.', perche: 'Hai chiesto i concerti.', fonte: url });
  await copione(app, 'giro', [[s('leggi', { url })], [nov('A suona'), nov('B suona'), nov('C suona')]]);
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  await expect(page.locator('.ric-risultato')).toHaveCount(3, { timeout: 30_000 });
  await fatto(page);
  for (const [nome, n] of [['A suona', 2], ['B suona', 1]]) {
    await menuSu(app, page, page.locator('.ric-risultato', { hasText: nome }), 'Togli');
    await expect(page.locator('.ric-risultato')).toHaveCount(n);
  }
  await page.reload();
  await expect(page.locator('.ric-risultato')).toHaveCount(1);
  for (const n of [2, 3]) {
    await page.locator('main').getByText(/Rimetti|Tolti/).first().click({ timeout: 5000 });
    if (await page.locator('.ric-risultato').count() < n) await page.getByRole('button', { name: /Rimetti/ }).first().click({ timeout: 5000 });
    await expect(page.locator('.ric-risultato')).toHaveCount(n);
  }
});

test('r3 un compito rimesso accanto a uno con lo stesso nome: la cadenza si cambia ancora', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await prepara(app);
  await app.evaluate(async () => {
    const M = globalThis.SN_COMPITI_RICORRENTI_MAIN;
    const a = await M.crea({ titolo: 'Concerti', testo: 'Cerca.', cadenza: 'giorno' });
    await M.stato(a.compito.id, 'elimina');
    await M.crea({ titolo: 'Concerti', testo: 'Altro.', cadenza: 'giorno' });
  });
  const page = await openTab(PAGINA);
  await page.locator('#eliminati summary').click();
  await page.locator('#eliminati').getByRole('button', { name: 'Rimetti' }).click();
  await expect.poll(async () => (await compiti(app)).filter((c) => c.tipo === 'utente' && !c.tolto).length).toBe(2);
  await page.locator('.ric-cadenze label', { hasText: 'Ogni mese' }).click();
  await expect.poll(async () => (await compiti(app)).filter((c) => c.cadenza === 'mese').length).toBe(1);
  await expect(page.locator('#errore')).toBeHidden();
});
