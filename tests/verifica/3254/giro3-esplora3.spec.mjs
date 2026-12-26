// Giro 3 di #3254: esplorazione (esce prima della critica).
import { test, expect } from '../../fixtures/electron.mjs';
import { RETE, NEGOZIO, su, modello, domande, schede, BOTTONE } from './aiuti.mjs';

test.use({ hostInPiu: [RETE, NEGOZIO] });

test('la pagina occupata quattro secondi dopo il clic resta viva', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', 300);
  const ad = su(testServer.html('<title>AD</title>'), RETE);
  const page = await openTab(testServer.html(BOTTONE(`window.open('${ad}');var f=performance.now()+4500;while(performance.now()<f){};window.__fatto=1`), { pubblico: true }));
  await page.click('#b', { noWaitAfter: true, timeout: 9000 }).catch(() => {});
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: RETE })).toBeVisible({ timeout: 10000 });
  await expect.poll(() => Promise.race([page.evaluate(() => window.__fatto), new Promise((ok) => setTimeout(() => ok('muta'), 1500))]), { timeout: 12000 }).toBe(1);
  expect(await page.evaluate(() => new Promise((ok) => setTimeout(() => ok('viva'), 100)))).toBe('viva');
});

test('«Consenti sempre su questo sito»: la volta dopo si apre e non si chiede', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', 100);
  const ad = su(testServer.html('<title>AD</title>'), RETE);
  const altro = su(testServer.html('<title>ALTRO</title>'), NEGOZIO);
  const page = await openTab(testServer.html(`<title>Film</title><button id="b" style="width:200px;height:60px" onclick="window.open('${ad}')">Play</button><button id="c" style="width:200px;height:60px" onclick="window.open('${altro}')">Due</button>`, { pubblico: true }));
  await page.click('#b');
  const c = (await avvisi()).locator('.shell-notif.show', { hasText: RETE });
  await c.locator('.shell-notif-action', { hasText: 'Consenti sempre' }).click();
  await page.waitForTimeout(1500);
  console.log('ESITO', JSON.stringify(await schede(app)));
  await app.evaluate(({ BrowserWindow }, u) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.activate(tm.tabs.find((t) => t.view.webContents.getURL() === u).id); }, page.url());
  await page.waitForTimeout(1100);
  await page.click('#c');
  await expect.poll(() => schede(app), { timeout: 5000 }).toContain(altro);
  expect(await domande(app)).toBe(1);
});

test('dieci clic in fretta su una pagina che apre pubblicità: niente schede, un avviso, la pagina è viva', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', 700);
  const ad = su(testServer.html('<title>AD</title>'), RETE);
  const page = await openTab(testServer.html(BOTTONE(`window.__n=(window.__n||0)+1;window.open('${ad}?'+window.__n)`), { pubblico: true }));
  for (let i = 0; i < 10; i++) { await page.click('#b'); await page.waitForTimeout(120); }
  await page.waitForTimeout(2500);
  const n = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.inGiudizio.length);
  console.log('ESITO', JSON.stringify({ s: await schede(app), n, d: await domande(app), a: await (await avvisi()).locator('.shell-notif.show').count() }));
  expect((await schede(app)).filter((u) => u.includes(RETE))).toEqual([]);
  expect(n).toBe(0);
  expect(await domande(app)).toBe(1);
  expect(await page.evaluate(() => window.__n)).toBe(10);
});

test('la pagina che apre naviga altrove durante il giudizio', async ({ app, openTab, testServer, avvisi }) => {
  await modello(app, 'pubblicita', 900);
  const ad = su(testServer.html('<title>AD</title>'), RETE);
  const dopo = testServer.html('<title>DOPO</title>', { pubblico: true });
  const page = await openTab(testServer.html(BOTTONE(`window.open('${ad}');location.href='${dopo}'`), { pubblico: true }));
  await page.click('#b');
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: RETE })).toBeVisible({ timeout: 8000 });
  await expect.poll(() => schede(app)).toContain(dopo);
  expect((await schede(app)).filter((u) => u.includes(RETE))).toEqual([]);
});
