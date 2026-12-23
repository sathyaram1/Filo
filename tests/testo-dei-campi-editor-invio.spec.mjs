// #2378.2 — un messaggio inviato da un editor di un sito non ci ricompare, in qualunque modo il sito confermi l'invio; uno
// non inviato (riquadro annullato, bozza che il sito toglie da sé) resta e torna.
import { test, expect } from './fixtures/electron.mjs';
import { pagina, quanti, ricarica, scrive, testo } from './helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });

for (const ms of [0, 900]) {
  test(`la bozza del sito arriva prima (${ms} ms) e si invia senza ritocchi: il messaggio non ricompare`, async ({ app, openTab, testServer }) => {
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
    await page.waitForTimeout(4000);
    const subito = await testo(page);
    await ricarica(page);
    await page.waitForTimeout(4500);
    expect({ subito, ricaricata: await testo(page) }).toEqual({ subito: '', ricaricata: '' });
  });
}

for (const [come, opzioni] of [['conferma dopo due secondi e mezzo', { lento: 2500 }], ['mette un editor nuovo al posto del vecchio', { dopo: 'rimonta' }]]) {
  test(`rimesso da Filo e inviato, il sito ${come}: il messaggio non ricompare`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, pagina(opzioni));
    await scrive(page, app, 'bella ricetta');
    await ricarica(page);
    await expect.poll(() => testo(page), { timeout: 8000 }).toBe('bella ricetta');
    await page.waitForTimeout(1000);
    await page.locator('#invia').click();
    await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
    await page.waitForTimeout(5000);
    expect({ testo: await testo(page), tenuti: await quanti(app) }).toEqual({ testo: '', tenuti: 0 });
  });
}

test('scritto e inviato, il sito mette un editor nuovo e la conversazione prende il suo indirizzo: il testo non resta nella pagina di partenza', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'rimonta', indirizzo: true }));
  await scrive(page, app, 'prima domanda');
  await page.keyboard.press('Enter');
  await expect(page.locator('#mandati li')).toHaveText('prima domanda');
  await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(0);
});

test('il sito ridisegna l\'editor col testo dentro, poi si invia: il messaggio non ricompare', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'svuota', ridisegna: 5000 }));
  await scrive(page, app, 'bella ricetta');
  await page.waitForTimeout(Math.max(0, 8000 - await page.evaluate(() => performance.now())));
  await page.locator('#box').click();
  await page.keyboard.press('Enter');
  await expect(page.locator('#mandati li')).toHaveText('bella ricetta');
  await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(0);
});

test('il riquadro del commento si chiude: inviato resta vuoto, annullato ritrova il testo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'chiude', chiusa: true, lento: 300 }));
  await page.locator('#apri').click();
  await scrive(page, app, 'ci ripenso');
  await page.locator('#annulla').click();
  await page.waitForTimeout(2500);
  expect(await quanti(app)).toBe(1);
  await ricarica(page);
  await page.locator('#apri').click();
  await expect.poll(() => testo(page), { timeout: 9000 }).toBe('ci ripenso');
  await page.locator('#invia').click();
  await expect(page.locator('#mandati li')).toHaveText('ci ripenso');
  await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(0);
  await ricarica(page);
  await page.locator('#apri').click();
  await page.waitForTimeout(4500);
  expect(await testo(page)).toBe('');
});

test('pubblicato, e il sito porta su un\'altra pagina con l\'editor ancora pieno: tornando è vuoto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'pagina' }));
  const partenza = page.url();
  await scrive(page, app, 'discussione nuova');
  await page.locator('#invia').click();
  await expect.poll(() => page.url(), { timeout: 5000 }).toContain('pubblicato=1');
  await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(0);
  await page.goto(partenza);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(3500);
  expect(await testo(page)).toBe('');
});

test('l\'invio non riesce e l\'utente ricarica la pagina: il testo torna', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ dopo: 'niente' }));
  await scrive(page, app, 'discussione nuova');
  await page.locator('#invia').click();
  await page.waitForTimeout(1000);
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 8000 }).toBe('discussione nuova');
});

test('il sito mette e poi toglie da sé un suo testo: quello tenuto torna lo stesso', async ({ app, openTab, testServer }) => {
  const html = pagina().replace('</body>', `<script>if (localStorage.getItem('avviso')) { ed().textContent = 'Caricamento della bozza'; setTimeout(() => { ed().textContent = ''; }, 3000); }</script></body>`);
  const page = await testServer.openReady(openTab, html);
  await scrive(page, app, 'il mio commento');
  await page.evaluate(() => localStorage.setItem('avviso', '1'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 15000 }).toBe('il mio commento');
  expect(await quanti(app)).toBe(1);
});
