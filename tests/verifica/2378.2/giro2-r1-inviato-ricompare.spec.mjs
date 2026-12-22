// #2378.2 giro 2 — un messaggio già inviato da un editor non deve ricomparirci, né subito né dopo una ricarica.
import { test, expect } from '../../fixtures/electron.mjs';
import { pagina, quanti, ricarica, scrive, testo } from './aiuti.mjs';

test.describe.configure({ mode: 'parallel' });

for (const ms of [0, 900]) {
  test(`r1 la bozza del sito arriva prima (${ms} ms) e si invia senza ritocchi: il messaggio non ricompare`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, pagina({ bozza: ms }));
    await scrive(page, app, 'ci vediamo alle otto');
    await ricarica(page);
    await expect.poll(() => testo(page), { timeout: 8000 }).toBe('ci vediamo alle otto');
    await page.waitForTimeout(3000);
    await page.locator('#box').click();
    await page.keyboard.press('Enter');
    await expect(page.locator('#mandati li')).toHaveText('ci vediamo alle otto');
    await page.waitForTimeout(700);
    await page.locator('#box').click();
    await page.waitForTimeout(5000);
    const subito = await testo(page);
    await ricarica(page);
    await page.waitForTimeout(4500);
    expect({ subito, ricaricata: await testo(page) }).toEqual({ subito: '', ricaricata: '' });
  });
}

test('r1 rimesso da Filo e inviato, il sito conferma dopo due secondi e mezzo: il messaggio non ricompare', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ lento: 2500 }));
  await scrive(page, app, 'bella ricetta');
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 8000 }).toBe('bella ricetta');
  await page.waitForTimeout(1000);
  await page.locator('#invia').click();
  await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
  await page.waitForTimeout(5000);
  expect({ testo: await testo(page), tenuti: await quanti(app) }).toEqual({ testo: '', tenuti: 0 });
});

test('r1 rimesso da Filo e inviato, il sito mette un editor nuovo al posto del vecchio: il messaggio non ricompare', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'rimonta' }));
  await scrive(page, app, 'bella ricetta');
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 8000 }).toBe('bella ricetta');
  await page.waitForTimeout(1000);
  await page.locator('#invia').click();
  await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
  await page.waitForTimeout(5000);
  expect({ testo: await testo(page), tenuti: await quanti(app) }).toEqual({ testo: '', tenuti: 0 });
});

test('r1 scritto e inviato, il sito mette un editor nuovo: dopo la ricarica il messaggio non ricompare', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'rimonta' }));
  await scrive(page, app, 'bella ricetta');
  await page.keyboard.press('Enter');
  await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
  await page.waitForTimeout(2500);
  await ricarica(page);
  await page.waitForTimeout(4500);
  expect(await testo(page)).toBe('');
});

test('r1 il riquadro del commento si chiude all\'invio: riaperto dopo la ricarica è vuoto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'chiude', chiusa: true, lento: 300 }));
  await page.locator('#apri').click();
  await scrive(page, app, 'bella ricetta');
  await page.locator('#invia').click();
  await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
  await page.waitForTimeout(2500);
  await ricarica(page);
  await page.locator('#apri').click();
  await page.waitForTimeout(4500);
  expect(await testo(page)).toBe('');
});
