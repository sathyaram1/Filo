// Giro 6 di #1762: un modulo che chiede la regione accanto alla provincia salva la provincia, e sulla regione non la propone.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, righe, salvate } from '../../helpers/cassaforte.mjs';

const pag = (poi = '#') => `<!doctype html><title>Cassa</title><body style="padding:20px"><form onsubmit="location.href='${poi}';return false">${[
  ['n', 'Nome', 'nome'], ['g', 'Cognome', 'cognome'], ['e', 'Regione', 'regione'], ['r', 'Provincia', 'provincia'],
  ['c', 'Comune', 'comune'], ['v', 'Indirizzo', 'indirizzo'], ['z', 'CAP', 'cap'],
].map(([id, e, nome]) => `<p><label>${e} <input id="${id}" name="${nome}"></label></p>`).join('')}<button>Continua</button></form></body>`;

test('r2 con Regione e Provincia si salva la provincia', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app, {});
  const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Grazie</h1></body>');
  const page = await testServer.openReady(openTab, pag(poi));
  for (const [id, v] of Object.entries({ n: 'Anna', g: 'Rossi', e: 'Emilia-Romagna', r: 'FC', c: 'Forlì', v: 'Via Roma 1', z: '47121' })) {
    await page.click(`#${id}`);
    await page.keyboard.type(v);
  }
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 12000 });
  await expect.poll(async () => (await salvate(app)).indirizzi.length).toBe(1);
  expect((await salvate(app)).indirizzi[0].provincia).toBe('FC');
});

test('r2 nel campo Regione non si propone la provincia', async ({ app, openTab, testServer }) => {
  await riempi(app, { indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', provincia: 'FC', paese: 'Italia' }] });
  const page = await testServer.openReady(openTab, pag());
  await page.click('#r');
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['FC']);
  await page.click('#e');
  await page.waitForTimeout(1500);
  expect((await righe(app))?.testi || []).not.toContain('FC');
});
