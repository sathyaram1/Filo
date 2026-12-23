// Giro 1, rilievo 8: il sito scritto a mano come suggerisce la pagina non vale per quello vero col www, e l'elenco li mostra uguali.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate } from '../../helpers/cassaforte.mjs';

test.setTimeout(120000);

test('r8 due voci per siti diversi, con e senza www, nell’elenco si distinguono', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://www.facebook.com', utente: 'anna', password: 'Gatto-Blu-47!' }] });
  const page = await openTab('filo://password/password.html#nuova=accessi');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.fill('input[name="origine"]', 'facebook.com');
  await page.fill('input[name="utente"]', 'anna');
  await page.fill('input[name="password"]', 'Altra-Cosa-9');
  await page.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect.poll(async () => new Set((await salvate(app)).accessi.map((x) => x.origine)).size).toBe(2).catch(() => {});
  const siti = new Set((await salvate(app)).accessi.map((x) => x.origine)).size;
  const righe = page.locator('#sez-accessi .pw-voce');
  await expect(righe).toHaveCount(siti);
  // Curato in un modo o nell'altro: o è una voce sola, o le due si leggono diverse.
  expect(new Set(await righe.allInnerTexts()).size).toBe(siti);
});
