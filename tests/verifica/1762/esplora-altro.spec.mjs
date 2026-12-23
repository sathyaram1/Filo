import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, salvate, righe, tasto } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

test.setTimeout(240000);
const S = 'Gatto-Blu-47!';
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
const pag = (poi, campi) => `<!doctype html><title>Accedi</title><body style="padding:40px"><form id="f" onsubmit="location.href='${poi}';return false">${campi}<button>Entra</button></form></body>`;
const scrivi = async (page, d) => { for (const [id, v] of Object.entries(d)) { await page.click(`#${id}`); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(v); } };

test('altri', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const giro = async (n, html, d, fine = poi) => {
    const prima = (await spia.testi()).length;
    const page = await testServer.openReady(openTab, html);
    await scrivi(page, d);
    await page.keyboard.press('Enter');
    if (fine) await page.waitForURL(fine, { timeout: 8000 }).catch((e) => console.log(n, 'URL', page.url(), String(e).slice(0, 120)));
    await page.waitForTimeout(3500);
    console.log(n, '→', JSON.stringify((await spia.testi()).slice(prima)));
    return page;
  };
  await giro('CONFERMA PASSWORD', pag(poi, '<p>Conferma che sei tu</p><input id="p" type="password" name="password">'), { p: S });
  await giro('REGISTRAZIONE', pag(poi, '<input id="n" name="nome" placeholder="Nome"><input id="c" name="cognome" placeholder="Cognome"><input id="u" name="email" type="email"><input id="p" type="password" name="password"><input id="q" type="password" name="confirm_password">'), { n: 'Zoe', c: 'Neri', u: 'zoe@x.it', p: 'Zeta-88-aa', q: 'Zeta-88-aa' });
  await giro('CAMBIO', pag(poi, '<input id="a" type="password" name="old"><input id="p" type="password" name="new_password"><input id="q" type="password" name="confirm">'), { a: S, p: 'Nuova-99-bb', q: 'Nuova-99-bb' });
  // accesso sbagliato, il modulo torna disegnato da uno script
  const tardi = testServer.html(`<!doctype html><title>Accedi</title><body><div id="x"></div><script>setTimeout(()=>{x.innerHTML='<p>Password errata</p><form><input name=username><input type=password name=password></form>'},1500)</script>`);
  await giro('SBAGLIATO, MODULO TARDI', pag(tardi, '<input id="u" name="username"><input id="p" name="password" type="password">'), { u: 'anna', p: 'sbagliata' }, tardi);
  const attesa = `<!doctype html><title>A</title><body><form id="f" onsubmit="f.style.display='none';setTimeout(()=>{f.style.display='';p.value='';e.textContent='Password errata'},2500);return false"><input id="u" name="username"><input id="p" name="password" type="password"><button>Entra</button></form><p id="e"></p>`;
  await giro('SBAGLIATO, ROTELLA', attesa, { u: 'anna', p: 'sbagliata' }, null);
});

test('due persone sullo stesso sito, col codice fiscale', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(dentro);
  const html = pag(poi, '<label>Codice fiscale <input id="u" name="codiceFiscale"></label><label>Password <input id="p" name="password" type="password"></label>');
  const vista = await avvisi();
  for (const [u, p, b] of [['RSSNNA80A41H501X', S, 'Salva'], ['VRDLCU75B12F205Z', 'Luca-Verdi-3', 'Aggiorna']]) {
    const page = await testServer.openReady(openTab, html);
    await scrivi(page, { u, p }); await page.keyboard.press('Enter');
    await vista.getByRole('button', { name: b, exact: true }).click({ timeout: 15000 });
    await page.waitForTimeout(800);
  }
  const d = await salvate(app);
  console.log('DUE', JSON.stringify(d.accessi), 'cestino', d.cestino.length);
});

test('nome doppio', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, pag(poi, '<label>Nome <input id="n" name="nome"></label><label>Cognome <input id="g" name="cognome"></label><label>Indirizzo <input id="v" name="indirizzo"></label><label>CAP <input id="z" name="cap"></label><label>Città <input id="c" name="citta"></label>'));
  await scrivi(page, { n: 'Maria Grazia', g: 'Rossi', v: 'Via Roma 1', z: '47121', c: 'Forlì' });
  await page.keyboard.press('Enter');
  const vista = await avvisi();
  await vista.getByRole('button', { name: 'Salva', exact: true }).click({ timeout: 15000 });
  await page.waitForTimeout(800);
  console.log('NOME', JSON.stringify((await salvate(app)).indirizzi));
});
