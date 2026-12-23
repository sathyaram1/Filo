// Giro 1, rilievo 8: il sito scritto a mano come suggerisce la pagina non vale per l'indirizzo vero, col www.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate } from '../../helpers/cassaforte.mjs';

test.setTimeout(120000);

test('r8 una password aggiunta a mano per «esempio.it» vale anche su www.esempio.it, o l’elenco le distingue', async ({ app, openTab }) => {
  await riempi(app);
  const page = await openTab('filo://password/password.html#nuova=accessi');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.fill('input[name="origine"]', 'facebook.com');
  await page.fill('input[name="utente"]', 'anna');
  await page.fill('input[name="password"]', 'Gatto-Blu-47!');
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect.poll(async () => (await salvate(app)).accessi.length).toBe(1);
  const quante = await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const c = M._cache[Object.keys(M._cache).find((x) => /services[\\/]cassaforte\.js$/.test(x))].exports.cassaforte();
    return c.accessiDi('https://www.facebook.com').length;
  });
  expect(quante).toBe(1);
});
