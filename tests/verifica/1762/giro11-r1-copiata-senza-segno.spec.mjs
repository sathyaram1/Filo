// Giro 11 di #1762: la password copiata dalla pagina Password porta il segno con cui le cronologie degli appunti del sistema
// la lasciano fuori. Senza, la cronologia di Windows o di KDE la tiene anche dopo che Filo ha svuotato gli appunti.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';

const S = 'Gatto-Blu-47!';
const riservati = (app) => app.evaluate(() => {
  const M = process.getBuiltinModule('module');
  return M._cache[Object.keys(M._cache).find((x) => /services[\\/]guardiaAppunti\.js$/.test(x))].exports.riservati();
});

test('r1 la password copiata è segnata come da non conservare', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }] });
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.locator('.pw-riga', { hasText: 'banca.example' }).click();
  await page.getByTitle('Copia').last().click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(S);
  await page.waitForTimeout(500);
  expect(await riservati(app)).toBe(true);
});
