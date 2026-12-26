// Giro 6 di #1762: le etichette d'indirizzo più comuni in Italia («Indirizzo e numero civico», «Prov.», «C.A.P.») e la
// regione chiesta accanto alla provincia. Il sito non dichiara il tipo dei campi (niente autocomplete).
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, righe, salvate } from '../../helpers/cassaforte.mjs';

const pag = (campi, poi = '#') => `<!doctype html><title>Cassa</title><body style="padding:20px"><form onsubmit="location.href='${poi}';return false">${campi}<button>Continua</button></form></body>`;
const campi = (l) => l.map(([id, e, nome]) => `<p><label>${e} <input id="${id}" name="${nome}"></label></p>`).join('');
const ANNA = { nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', provincia: 'FC', paese: 'Italia' };
const scrivi = async (page, dati) => { for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.type(v); } };

async function salvaIndirizzo({ app, avvisi, page, poi }) {
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 12000 });
  await expect.poll(async () => (await salvate(app)).indirizzi.length).toBe(1);
  return (await salvate(app)).indirizzi[0];
}

for (const [etichetta, nome] of [['Indirizzo e numero civico', 'indirizzo'], ['Indirizzo sede legale', 'company_address']]) {
  test(`r1 «${etichetta}» è la via: l’indirizzo si salva e si propone`, async ({ app, shell, avvisi, openTab, testServer }) => {
    await riempi(app, {});
    const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Grazie</h1></body>');
    const modulo = campi([['n', 'Nome', 'nome'], ['g', 'Cognome', 'cognome'], ['v', etichetta, nome], ['z', 'CAP', 'cap'], ['c', 'Città', 'citta']]);
    const page = await testServer.openReady(openTab, pag(modulo, poi));
    await scrivi(page, { n: 'Anna', g: 'Rossi', v: 'Via Roma 1', z: '47121', c: 'Forlì' });
    expect(await salvaIndirizzo({ app, avvisi, page, poi })).toMatchObject({ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', cap: '47121' });
    const ancora = await testServer.openReady(openTab, pag(modulo));
    await ancora.click('#v');
    await expect.poll(async () => (await righe(app))?.testi, { timeout: 6000 }).toEqual(['Via Roma 1']);
  });
}

test('r1 «Prov.» e «C.A.P.» si propongono', async ({ app, openTab, testServer }) => {
  await riempi(app, { indirizzi: [ANNA] });
  const page = await testServer.openReady(openTab, pag(campi([['n', 'Nome', 'nome'], ['g', 'Cognome', 'cognome'], ['v', 'Indirizzo', 'indirizzo'], ['z', 'C.A.P.', 'campo_5'], ['c', 'Città', 'citta'], ['r', 'Prov.', 'prov']])));
  for (const [id, v] of [['c', 'Forlì'], ['z', '47121'], ['r', 'FC']]) {
    await page.click(`#${id}`);
    await expect.poll(async () => (await righe(app))?.testi, { timeout: 6000, message: id }).toEqual([v]);
  }
});

test('r1 con Regione e Provincia si salva la provincia', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app, {});
  const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Grazie</h1></body>');
  const page = await testServer.openReady(openTab, pag(campi([['n', 'Nome', 'nome'], ['g', 'Cognome', 'cognome'], ['e', 'Regione', 'regione'], ['r', 'Provincia', 'provincia'], ['c', 'Comune', 'comune'], ['v', 'Indirizzo', 'indirizzo'], ['z', 'CAP', 'cap']]), poi));
  await scrivi(page, { n: 'Anna', g: 'Rossi', e: 'Emilia-Romagna', r: 'FC', c: 'Forlì', v: 'Via Roma 1', z: '47121' });
  expect((await salvaIndirizzo({ app, avvisi, page, poi })).provincia).toBe('FC');
});
