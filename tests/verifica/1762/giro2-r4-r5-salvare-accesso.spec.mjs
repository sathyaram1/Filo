// #1762, giro 2, rilievi 4 e 5: la password si salva col codice fiscale con cui ci si registra, e la domanda arriva anche
// quando l'accesso porta a una pagina che ha un altro campo password.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate } from '../../helpers/cassaforte.mjs';

const S = 'Gatto-Blu-47!';
const riga = (id, testo, tipo = 'text') => `<p><label>${testo} <input id="${id}" type="${tipo}" name="${id}"></label></p>`;
const pagina = (campi, poi) => `<!doctype html><title>Accedi</title><body style="padding:40px">
  <form onsubmit="location.href='${poi}';return false">${campi}<button>Avanti</button></form></body>`;
async function scrivi(page, dati) {
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.type(v); }
}

test('r4 registrazione con codice fiscale e indirizzo: la password si salva col codice fiscale', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>');
  const page = await testServer.openReady(openTab, pagina(riga('n', 'Nome') + riga('c', 'Cognome') + riga('cf', 'Codice fiscale')
    + riga('i', 'Indirizzo') + riga('z', 'CAP') + riga('t', 'Città') + riga('p', 'Password', 'password'), poi));
  await scrivi(page, { n: 'Anna', c: 'Rossi', cf: 'RSSNNA80A41H501X', i: 'Via Roma 1', z: '47121', t: 'Forlì', p: S });
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).first().click({ timeout: 20_000 });
  await expect.poll(async () => (await salvate(app)).accessi.length).toBe(1);
  expect((await salvate(app)).accessi[0].utente).toBe('RSSNNA80A41H501X');
});

test('r5 accesso riuscito che porta a «Il mio conto» con «Cambia password»: Filo chiede di salvare', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const conto = testServer.html(`<!doctype html><title>Il mio conto</title><body><h1>Ciao Bea</h1><h2>Cambia password</h2>
    <form><label>Password attuale <input type="password"></label><label>Nuova password <input type="password"></label></form>`);
  const page = await testServer.openReady(openTab, pagina(riga('u', 'Nome utente') + riga('p', 'Password', 'password'), conto));
  await scrivi(page, { u: 'bea', p: S });
  await page.keyboard.press('Enter');
  await page.waitForURL(conto);
  await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 20_000 });
  await expect.poll(async () => (await salvate(app)).accessi.map((a) => a.utente)).toEqual(['bea']);
});
