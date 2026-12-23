import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate, righe, tasto, mostrata } from '../../helpers/cassaforte.mjs';

test.setTimeout(240000);
const S = 'Gatto-Blu-47!';
const valori = (page, ids) => page.evaluate((l) => Object.fromEntries(l.map((i) => [i, document.getElementById(i).value])), ids);
const dopo = async (page, f, ms = 1500) => { await page.waitForTimeout(ms); return f(); };

test('campi strani', async ({ app, openTab, testServer }) => {
  const o = testServer.origin;
  await riempi(app, {
    accessi: [{ origine: o, utente: 'RSSNNA80A41H501X', password: S }],
    indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', paese: 'Italia', provincia: 'FC', telefono: '3331234567', email: 'anna@x.it' }],
    carte: [{ nome: 'Anna Rossi', numero: '4111111111111111', mese: 7, anno: 2031 }],
  });
  const CASI = {
    'codice fiscale': '<label>Codice fiscale <input id="u" name="codiceFiscale"></label><input id="p" type="password">',
    'codice utente': '<label>Codice utente <input id="u" name="codiceUtente"></label><input id="p" type="password">',
    telefono: '<label>Telefono <input id="u" type="tel" name="phone"></label><input id="p" type="password">',
    'senza nome': '<input id="u"><input id="p" type="password">',
    account: '<label>Account <input id="u" name="account"></label><input id="p" type="password">',
  };
  for (const [n, c] of Object.entries(CASI)) {
    const page = await testServer.openReady(openTab, `<!doctype html><title>A</title><body style="padding:40px"><form onsubmit="return false">${c}</form>`);
    await page.click('#u');
    const a = await dopo(page, () => righe(app));
    await page.click('#p');
    const b = await dopo(page, () => righe(app));
    await tasto(app, 'Down'); await page.waitForTimeout(200); await tasto(app, 'Return'); await page.waitForTimeout(600);
    console.log('CASO', n, 'utente:', JSON.stringify(a), 'password:', JSON.stringify(b), JSON.stringify(await valori(page, ['u', 'p'])));
  }
  // password scoperta (type=text), corta (maxlength), riscritta dal sito
  for (const [n, c] of Object.entries({
    scoperta: '<input id="p" type="text" name="password" autocomplete="current-password">',
    'scoperta senza ac': '<input id="p" type="text" name="password">',
    corta: '<input id="p" type="password" maxlength="8">',
    riscritta: '<input id="p" type="password" oninput="this.value=this.value.slice(0,5)">',
    'autocomplete off': '<input id="p" type="password" autocomplete="off">',
    'nuova': '<input id="p" type="password" autocomplete="new-password">',
  })) {
    const page = await testServer.openReady(openTab, `<!doctype html><title>A</title><body style="padding:40px"><form onsubmit="return false"><input id="u" name="username">${c}</form>`);
    await page.click('#p');
    const b = await dopo(page, () => righe(app));
    await tasto(app, 'Down'); await page.waitForTimeout(200); await tasto(app, 'Return'); await page.waitForTimeout(800);
    console.log('PW', n, JSON.stringify(b), JSON.stringify(await valori(page, ['p'])), 'proposta ancora:', await mostrata(app));
  }
  const page = await testServer.openReady(openTab, `<!doctype html><title>Cassa</title><body style="padding:20px"><form>
    <p><label>Nome <input id="n" name="nome"></label></p><p><label>Cognome <input id="g" name="cognome"></label></p><p><label>Indirizzo <input id="v" name="indirizzo"></label></p>
    <p><label>CAP <input id="z" name="cap"></label></p><p><label>Città <input id="c" name="citta"></label></p>
    <p><label>Provincia <select id="r" name="provincia"><option value="">Scegli</option><option value="12">Milano</option><option value="13">Forlì-Cesena</option></select></label></p>
    <p><label>Telefono <input id="t" name="telefono"></label></p><p><label>Email <input id="e" name="email" type="email"></label></p></form>`);
  await page.click('#n');
  await expect.poll(() => righe(app), { timeout: 8000 }).toBeTruthy();
  await tasto(app, 'Down');
  for (let i = 0; i < 9; i++) { await page.waitForTimeout(600); console.log('  passo', i, await page.evaluate(() => document.activeElement.id), JSON.stringify(await righe(app))); await tasto(app, 'Return'); }
  await page.waitForTimeout(400);
  console.log('INDIRIZZO', JSON.stringify(await valori(page, ['n', 'g', 'v', 'z', 'c', 'r', 't', 'e'])));
});

test('scritta a mano senza www', async ({ app, openTab, testServer }) => {
  await riempi(app);
  const page = await openTab('filo://password/password.html#nuova=accessi');
  await page.waitForSelector('body[data-pronto="1"]');
  for (const v of ['127.0.0.1', testServer.origin.replace('http://', ''), 'facebook.com', 'www.facebook.com/login', 'facebook']) {
    if (!(await page.locator('form.pw-modulo').count())) await page.locator('#sez-accessi').getByRole('button', { name: 'Aggiungi' }).click();
    await page.fill('input[name="origine"]', v); await page.fill('input[name="utente"]', `x${v}`); await page.fill('input[name="password"]', S);
    await page.getByRole('button', { name: 'Salva', exact: true }).click();
    await page.waitForTimeout(500);
  }
  console.log('SCRITTE', JSON.stringify((await salvate(app)).accessi.map((x) => [x.utente, x.origine])));
  await page.screenshot({ path: 'tests/.shots/v-pagina.png' });
  const p2 = await testServer.openReady(openTab, '<!doctype html><title>A</title><body style="padding:40px"><form><input id="u" name="username"><input id="p" type="password"></form>');
  await p2.click('#u'); await p2.waitForTimeout(1500);
  console.log('SUL SITO', JSON.stringify(await righe(app)));
});
