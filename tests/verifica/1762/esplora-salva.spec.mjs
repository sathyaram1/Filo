import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

test.setTimeout(240000);
const S = 'Gatto-Blu-47!';
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
const pag = (poi, campi, extra = '') => `<!doctype html><title>Accedi</title><body style="padding:40px"><form id="f" onsubmit="location.href='${poi}';return false">${campi}<button>Entra</button></form>${extra}</body>`;
const CASI = {
  'codice fiscale': '<label>Codice fiscale <input id="u" name="codiceFiscale"></label><label>Password <input id="p" name="password" type="password"></label>',
  'codice utente': '<label>Codice utente <input id="u" name="codiceUtente"></label><input id="p" name="password" type="password">',
  'codice cliente': '<label for="u">Codice cliente</label><input id="u" name="customer_code"><input id="p" name="pwd" type="password">',
  'numero cliente': '<label for="u">Numero cliente</label><input id="u" name="ndg"><input id="p" name="pwd" type="password">',
  telefono: '<label for="u">Numero di telefono</label><input id="u" type="tel" name="phone"><input id="p" name="pwd" type="password">',
  'telefono certo': '<label for="u">Cellulare</label><input id="u" type="tel" autocomplete="tel" name="phone"><input id="p" name="pwd" type="password">',
  matricola: '<label for="u">Matricola</label><input id="u" name="matricola"><input id="p" name="pwd" type="password">',
  account: '<label for="u">Account</label><input id="u" name="account"><input id="p" name="pwd" type="password">',
  'senza nome': '<input id="u" type="text"><input id="p" type="password">',
  'email o telefono': '<input id="u" type="text" name="email" placeholder="Email o numero di telefono"><input id="p" name="pass" type="password">',
};

test('nomi utente', async ({ app, shell, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  for (const [n, campi] of Object.entries(CASI)) {
    const prima = (await spia.testi()).length;
    const page = await testServer.openReady(openTab, pag(poi, campi));
    await page.click('#u'); await page.keyboard.type('RSSNNA80A41H501X');
    await page.click('#p'); await page.keyboard.type(S);
    await page.keyboard.press('Enter');
    await page.waitForURL(poi);
    await page.waitForTimeout(2200);
    console.log('CASO', n, '→', JSON.stringify((await spia.testi()).slice(prima)));
  }
});

test('occhio', async ({ app, shell, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const campi = (aria) => `<input id="u" name="username"><input id="p" name="password" type="password" autocomplete="current-password"><button type="button" id="o" ${aria} onclick="p.type=p.type==='password'?'text':'password'"><svg width="16" height="16"></svg></button>`;
  for (const [n, aria] of [['con nome', 'aria-label="Mostra password"'], ['senza nome', ''], ['vedi', 'aria-label="Visualizza password"']]) {
    let prima = (await spia.testi()).length;
    const page = await testServer.openReady(openTab, pag(poi, campi(aria)));
    await page.click('#u'); await page.keyboard.type('anna');
    await page.click('#p'); await page.keyboard.type('Gatto-');
    await page.click('#o');
    await page.waitForTimeout(3500);
    console.log('OCCHIO', n, 'solo scoperta →', JSON.stringify((await spia.testi()).slice(prima)));
    prima = (await spia.testi()).length;
    await page.click('#p'); await page.keyboard.press('End'); await page.keyboard.type('Blu-47!');
    await page.keyboard.press('Enter');
    await page.waitForURL(poi);
    await page.waitForTimeout(2200);
    console.log('OCCHIO', n, 'inviata scoperta →', JSON.stringify((await spia.testi()).slice(prima)));
  }
});

test('indirizzo italiano e link', async ({ app, shell, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, pag(poi, `<label>Nome <input id="n" name="nome"></label><label>Cognome <input id="g" name="cognome"></label><label>Indirizzo <input id="v" name="indirizzo"></label><label>Numero civico <input id="h" name="civico"></label><label>CAP <input id="z" name="cap"></label><label>Città <input id="c" name="citta"></label><label>Provincia <select id="r" name="provincia"><option value="">Scegli</option><option value="MI">Milano</option><option value="FC">Forlì-Cesena</option></select></label><label>Telefono <input id="t" name="telefono"></label>`));
  for (const [id, v] of Object.entries({ n: 'Anna', g: 'Rossi', v: 'Via Roma', h: '12', z: '47121', c: 'Forlì', t: '3331234567' })) { await page.click(`#${id}`); await page.keyboard.type(v); }
  await page.selectOption('#r', 'FC');
  await page.click('button');
  await page.waitForURL(poi);
  await page.waitForTimeout(2500);
  console.log('INDIRIZZO', JSON.stringify(await spia.testi()));
  for (const testo of ['Recupera la password', 'Password persa?', 'Registrati', 'Privacy']) {
    const prima = (await spia.testi()).length;
    const p2 = await testServer.openReady(openTab, pag(poi, '<input id="u" name="username"><input id="p" name="password" type="password">', `<a id="x" href="${poi}">${testo}</a>`));
    await p2.click('#u'); await p2.keyboard.type('anna');
    await p2.click('#p'); await p2.keyboard.type('mezza');
    await p2.click('#x');
    await p2.waitForURL(poi);
    await p2.waitForTimeout(2200);
    console.log('LINK', testo, '→', JSON.stringify((await spia.testi()).slice(prima)));
  }
  console.log(JSON.stringify((await salvate(app)).accessi));
});
