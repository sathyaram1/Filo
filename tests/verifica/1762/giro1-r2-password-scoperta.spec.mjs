// Giro 1, rilievo 2: con la password resa visibile dall'occhio del sito, né salvataggio né riempimento.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, righe } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

test.setTimeout(120000);
const S = 'Gatto-Blu-47!';
const pag = (poi) => `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false">
  <label>Nome utente <input id="u" name="username"></label><label>Password <input id="p" name="password" type="password" autocomplete="current-password"></label>
  <button type="button" id="o" aria-label="Mostra password" onclick="p.type=p.type==='password'?'text':'password'">o</button><button>Entra</button></form></body>`;

test('r2 una password inviata mentre è visibile si propone da salvare', async ({ app, shell, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html('<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>');
  const page = await testServer.openReady(openTab, pag(poi));
  await page.click('#u'); await page.keyboard.type('anna');
  await page.click('#p'); await page.keyboard.type(S);
  await page.click('#o');
  await page.click('#p'); await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await expect.poll(async () => (await spia.testi()).join(' | '), { timeout: 8000 }).toContain('anna');
});

test('r2 su un campo password reso visibile la voce salvata si propone', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const page = await testServer.openReady(openTab, pag('#'));
  await page.click('#o');
  await page.click('#p');
  await expect.poll(async () => JSON.stringify((await righe(app))?.testi || []), { timeout: 5000 }).toContain('anna');
});
