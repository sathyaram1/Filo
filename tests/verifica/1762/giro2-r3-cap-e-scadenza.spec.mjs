// #1762, giro 2, rilievo 3: «Codice postale» è il CAP, e la scadenza in due tendine «Mese» e «Anno» è quella della carta.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate } from '../../helpers/cassaforte.mjs';

const riga = (id, testo) => `<p><label>${testo} <input id="${id}" name="${id}"></label></p>`;
const pagina = (campi, poi) => `<!doctype html><title>Cassa</title><body style="padding:40px">
  <form onsubmit="location.href='${poi}';return false">${campi}<button>Avanti</button></form></body>`;
const DOPO = '<!doctype html><title>Ordine</title><body><h1>Grazie</h1></body>';
async function scrivi(page, dati) {
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.type(v); }
}

test('r3 l’indirizzo scritto con «Codice postale» si salva col suo CAP', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(DOPO);
  const page = await testServer.openReady(openTab, pagina(riga('a1', 'Nome') + riga('a2', 'Cognome') + riga('a3', 'Indirizzo') + riga('a4', 'Codice postale') + riga('a5', 'Città'), poi));
  await scrivi(page, { a1: 'Anna', a2: 'Rossi', a3: 'Via Roma 1', a4: '47121', a5: 'Forlì' });
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 20_000 });
  await expect.poll(async () => (await salvate(app)).indirizzi.length).toBe(1);
  expect((await salvate(app)).indirizzi[0]).toMatchObject({ via: 'Via Roma 1', cap: '47121' });
});

test('r3 la carta con la scadenza in tendine «Mese» e «Anno» viene proposta e salvata', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(DOPO);
  const opz = (a) => a.map((x) => `<option>${x}</option>`).join('');
  const page = await testServer.openReady(openTab, pagina(`${riga('b1', 'Numero della carta')}<p>Scadenza <select id="m" aria-label="Mese">${opz(['01', '02', '07'])}</select>
    <select id="y" aria-label="Anno">${opz(['2029', '2030', '2031'])}</select></p>${riga('b2', 'CVV')}`, poi));
  await scrivi(page, { b1: '4111111111111111' });
  await page.selectOption('#m', '07');
  await page.selectOption('#y', '2031');
  await scrivi(page, { b2: '987' });
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 20_000 });
  await expect.poll(async () => (await salvate(app)).carte.length).toBe(1);
  expect((await salvate(app)).carte[0]).toMatchObject({ mese: 7, anno: 2031 });
});
