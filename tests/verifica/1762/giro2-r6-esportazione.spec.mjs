// #1762, giro 2, rilievo 6: le password non entrano nell'archivio esportato, e chi esporta (o cancella tutto fidandosi
// dell'archivio) lo legge prima.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';

test('r6 «Esporta dati» dice che le password restano fuori', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://sito.example', utente: 'anna', password: 'Gatto-Blu-47!' }] });
  const page = await openTab('filo://security/security.html');
  await expect(page.locator('#sec-export-desc')).toContainText('Salva tutti i tuoi dati', { timeout: 10_000 });
  await expect(page.locator('#sec-export-desc')).toContainText(/password/i);
});

test('r6 «Cancella tutti i dati» dice che le password non tornano con l’archivio', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://sito.example', utente: 'anna', password: 'Gatto-Blu-47!' }] });
  const page = await openTab('filo://security/security.html');
  await page.click('#sec-wipe-btn');
  await expect(page.locator('#sec-wipe-export-text')).toBeVisible();
  const testo = `${await page.locator('#sec-wipe-export-text').innerText()} ${await page.locator('#sec-wipe-list').innerText()}`;
  expect(testo).toMatch(/password/i);
});
