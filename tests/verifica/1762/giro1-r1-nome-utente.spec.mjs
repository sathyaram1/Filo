// Giro 1, rilievo 1: il nome utente che non si chiama email o utente si perde, e una seconda persona copre la prima.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate, righe } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

test.setTimeout(120000);
const S = 'Gatto-Blu-47!';
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
const pag = (poi, campi) => `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false">${campi}<button>Entra</button></form></body>`;
const PW = '<label>Password <input id="p" name="password" type="password"></label>';
const CAMPI = {
  'codice fiscale': '<label>Codice fiscale <input id="u" name="codiceFiscale"></label>',
  'codice cliente': '<label>Codice cliente <input id="u" name="codiceCliente"></label>',
  telefono: '<label>Numero di telefono <input id="u" type="tel" name="phone"></label>',
  'campo senza nome': '<input id="u" type="text">',
};

async function entra(page, poi, utente, password) {
  await page.click('#u'); await page.keyboard.type(utente);
  await page.click('#p'); await page.keyboard.type(password);
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
}

for (const [nome, campo] of Object.entries(CAMPI)) {
  test(`r1 accesso con ${nome}: la voce salvata porta anche il nome utente`, async ({ app, shell, avvisi, openTab, testServer }) => {
    await riempi(app);
    const poi = testServer.html(dentro);
    const page = await testServer.openReady(openTab, pag(poi, campo + PW));
    await entra(page, poi, '3331234567', S);
    await (await avvisi()).getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 15000 });
    await expect.poll(async () => (await salvate(app)).accessi.map((x) => [x.utente, x.password]), { timeout: 5000 }).toEqual([['3331234567', S]]);
  });
}

test('r1 due persone sullo stesso sito col codice fiscale restano due voci', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(dentro);
  const html = pag(poi, CAMPI['codice fiscale'] + PW);
  for (const [u, p] of [['RSSNNA80A41H501X', S], ['VRDLCU75B12F205Z', 'Luca-Verdi-3']]) {
    const page = await testServer.openReady(openTab, html);
    await entra(page, poi, u, p);
    // La vista degli avvisi nasce col primo avviso.
    const si = (await avvisi()).getByRole('button', { name: /^(Salva|Aggiorna)$/ });
    await si.click({ timeout: 15000 });
    await expect(si).toHaveCount(0);
  }
  expect((await salvate(app)).accessi.map((x) => x.password).sort()).toEqual([S, 'Luca-Verdi-3'].sort());
});

test('r1 «conferma che sei tu» con la password già salvata non chiede di salvarla di nuovo', async ({ app, shell, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, pag(poi, PW));
  await page.click('#p'); await page.keyboard.type(S); await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await page.waitForTimeout(3500);
  expect((await spia.testi()).filter((t) => /password/i.test(t))).toEqual([]);
});

test('r1 sul campo del codice fiscale la voce salvata si propone', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'RSSNNA80A41H501X', password: S }] });
  const page = await testServer.openReady(openTab, pag('#', CAMPI['codice fiscale'] + PW));
  await page.click('#u');
  await expect.poll(async () => JSON.stringify((await righe(app))?.testi || []), { timeout: 5000 }).toContain('RSSNNA80A41H501X');
});
