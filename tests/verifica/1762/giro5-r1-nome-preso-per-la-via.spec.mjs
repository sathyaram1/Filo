// #1762 giro 5: i siti che raggruppano i campi sotto «address» (order[address][first_name], shippingAddress.lastName)
// hanno etichette chiare, e nome, cognome e telefono non sono la via.
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto } from '../../helpers/cassaforte.mjs';

const CAMPI = [['n', 'Nome'], ['g', 'Cognome'], ['t', 'Telefono'], ['v', 'Indirizzo'], ['z', 'CAP'], ['c', 'Città']];
const FORME = {
  'order[address][…]': ['order[address][first_name]', 'order[address][last_name]', 'order[address][phone]', 'order[address][line1]', 'order[address][zip]', 'order[address][city]'],
  'shippingAddress.…': ['shippingAddress.firstName', 'shippingAddress.lastName', 'shippingAddress.phone', 'shippingAddress.street', 'shippingAddress.zipCode', 'shippingAddress.city'],
};
const pag = (nomi, poi = '#') => `<!doctype html><title>Cassa</title><body style="padding:20px"><form onsubmit="location.href='${poi}';return false">${
  CAMPI.map(([id, e], i) => `<p><label>${e} <input id="${id}" name="${nomi[i]}"></label></p>`).join('')}<button>Continua</button></form></body>`;
const ANNA = { nome: 'Anna', cognome: 'Rossi', telefono: '3331234567', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', paese: 'Italia' };

test('r1 con «Comune di nascita» nel modulo, l’indirizzo si salva col comune di residenza', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Grazie</h1></body>');
  const campi = [['n', 'Nome', 'Maria'], ['g', 'Cognome', 'Bianchi'], ['cn', 'Comune di nascita', 'Napoli'], ['pn', 'Provincia di nascita', 'NA'],
    ['v', 'Indirizzo di residenza', 'Via Roma 128'], ['z', 'CAP', '47121'], ['c', 'Comune di residenza', 'Forlì'], ['p', 'Provincia di residenza', 'FC']];
  const page = await testServer.openReady(openTab, `<!doctype html><title>Iscriviti</title><body style="padding:20px"><form onsubmit="location.href='${poi}';return false">${
    campi.map(([id, e]) => `<p><label>${e} <input id="${id}" name="campo_${id}"></label></p>`).join('')}<button>Continua</button></form></body>`);
  for (const [id, , v] of campi) { await page.click(`#${id}`); await page.keyboard.type(v); }
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 20000 });
  await expect.poll(async () => (await salvate(app)).indirizzi.length).toBe(1);
  expect((await salvate(app)).indirizzi[0]).toMatchObject({ via: 'Via Roma 128', cap: '47121', citta: 'Forlì', provincia: 'FC' });
});

for (const [forma, nomi] of Object.entries(FORME)) {
  test(`r1 con i campi ${forma} nel campo «Nome» entra il nome, non la via`, async ({ app, shell, openTab, testServer }) => {
    await riempi(app, { indirizzi: [ANNA] });
    const page = await testServer.openReady(openTab, pag(nomi));
    const scritto = async (id) => {
      await page.click(`#${id}`);
      await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000, message: id }).toBeGreaterThan(0);
      await ferma(app);
      if ((await righe(app)).evidenziata !== 0) await tasto(app, 'Down');
      await expect.poll(async () => (await righe(app))?.evidenziata).toBe(0);
      await tasto(app, 'Return');
      await expect.poll(() => page.inputValue(`#${id}`)).not.toBe('');
      return page.inputValue(`#${id}`);
    };
    expect(await scritto('n')).toBe('Anna');
  });

  test(`r1 con i campi ${forma} l’indirizzo scritto a mano si salva col nome e il telefono giusti`, async ({ app, shell, avvisi, openTab, testServer }) => {
    await riempi(app);
    const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Grazie</h1></body>');
    const page = await testServer.openReady(openTab, pag(nomi, poi));
    for (const [id, v] of Object.entries({ n: 'Maria', g: 'Bianchi', t: '3331234567', v: 'Via Roma 128', z: '47121', c: 'Forlì' })) { await page.click(`#${id}`); await page.keyboard.type(v); }
    await page.keyboard.press('Enter');
    await page.waitForURL(poi);
    await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 20000 });
    await expect.poll(async () => (await salvate(app)).indirizzi.length).toBe(1);
    expect((await salvate(app)).indirizzi[0]).toMatchObject({ nome: 'Maria', cognome: 'Bianchi', telefono: '3331234567', via: 'Via Roma 128' });
  });
}
