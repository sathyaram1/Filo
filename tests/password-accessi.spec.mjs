// Di chi è la password che Filo propone di salvare, quale è fra due o tre, e quando invece l'accesso non c'è stato (#1762).
import { test, expect } from './fixtures/electron.mjs';
import { riempi, righe, salvate } from './helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from './helpers/avvisiDellaBarra.mjs';

const S = 'Gatto-Blu-47!';
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
const pag = (campi, invio = 'return false') => `<!doctype html><title>Accedi</title><body style="padding:40px;font-family:sans-serif">
  <form id="f" onsubmit="${invio}">${campi}<button>Entra</button></form><p id="esito"></p></body>`;
const verso = (poi) => `location.href='${poi}';return false`;
const PW = '<p><label>Password <input id="p" name="password" type="password"></label></p>';
const UTENTE = '<p><label>Nome utente <input id="u" name="username"></label></p>';
const CODICE_FISCALE = '<p><label>Codice fiscale <input id="u" name="codiceFiscale"></label></p>';

async function scrivi(page, dati) {
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(v); }
}
async function invia(page, poi, dati) {
  await scrivi(page, dati);
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
}
async function accetta(avvisi, nome) {
  const si = (await avvisi()).getByRole('button', { name: nome, exact: true });
  await si.click({ timeout: 20000 });
  await expect(si).toHaveCount(0);
}
const nomi = async (app) => (await salvate(app)).accessi.map((x) => [x.utente, x.password]).sort();
const domande = async (spia) => (await spia.testi()).filter((t) => /\?$/.test(t));

test('il nome utente si salva comunque lo chiami il sito, e due persone restano due voci', async ({ app, shell, avvisi, openTab, testServer }) => {
  test.setTimeout(150000);
  await riempi(app);
  const poi = testServer.html(dentro);
  const attese = [];
  for (const [i, campo] of [CODICE_FISCALE, CODICE_FISCALE, '<p><label>Numero di telefono <input id="u" type="tel" name="phone"></label></p>', '<p><input id="u" type="text"></p>'].entries()) {
    const chi = `RSSNNA80A41H50${i}X`;
    const page = await testServer.openReady(openTab, pag(campo + PW, verso(poi)));
    await invia(page, poi, { u: chi, p: `${S}${i}` });
    await accetta(avvisi, 'Salva');
    attese.push([chi, `${S}${i}`]);
    await expect.poll(() => nomi(app)).toEqual([...attese].sort());
  }
  // Lo stesso campo, la volta dopo, li propone.
  const page = await testServer.openReady(openTab, pag(CODICE_FISCALE + PW));
  await page.click('#u');
  await expect.poll(async () => (await righe(app))?.testi.length, { timeout: 8000 }).toBe(4);
});

test('una pagina che richiede solo la password già salvata non chiede di salvarla di nuovo', async ({ app, shell, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  await invia(await testServer.openReady(openTab, pag(PW, verso(poi))), poi, { p: S });
  await app.windows().find((w) => w.url() === poi).waitForTimeout(5500);
  expect(await domande(spia)).toEqual([]);
});

const OCCHIO = '<button type="button" id="o" aria-label="Mostra password" onclick="p.type=p.type===\'password\'?\'text\':\'password\'">o</button>';
test('con la password resa visibile dall’occhio del sito Filo la salva e la propone come prima', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, pag(UTENTE + PW + OCCHIO, verso(poi)));
  await scrivi(page, { u: 'anna', p: S });
  await page.click('#o');
  await invia(page, poi, {}).catch(() => {});
  if (page.url() !== poi) { await page.click('#p'); await page.keyboard.press('Enter'); }
  await accetta(avvisi, 'Salva');
  await expect.poll(() => nomi(app)).toEqual([['anna', S]]);

  const dopo = await testServer.openReady(openTab, pag(UTENTE + PW + OCCHIO));
  await dopo.click('#o');
  await dopo.click('#p');
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
});

test('registrazione e cambio di password: si salva la nuova, col nome di chi aveva quella vecchia', async ({ app, shell, avvisi, openTab, testServer }) => {
  test.setTimeout(150000);
  await riempi(app);
  const poi = testServer.html(dentro);
  const campo = (id, testo = '') => `<p><label>${testo} <input id="${id}" type="password" name="${id}"></label></p>`;
  const entra = async (campi, dati) => invia(await testServer.openReady(openTab, pag(campi, verso(poi))), poi, dati);

  await entra(UTENTE + campo('a', 'Password') + campo('b', 'Conferma password'), { u: 'anna', a: 'Prima-1!', b: 'Prima-1!' });
  await accetta(avvisi, 'Salva');
  await expect.poll(() => nomi(app)).toEqual([['anna', 'Prima-1!']]);

  await entra(campo('a', 'Password attuale') + campo('b', 'Nuova password') + campo('c', 'Ripeti la nuova password'), { a: 'Prima-1!', b: 'Seconda-2!', c: 'Seconda-2!' });
  await accetta(avvisi, 'Aggiorna');
  await expect.poll(() => nomi(app)).toEqual([['anna', 'Seconda-2!']]);

  // Tre campi che non dicono niente: i due uguali in fondo sono la nuova e la sua conferma.
  await entra(campo('a') + campo('b') + campo('c'), { a: 'Seconda-2!', b: 'Terza-3!', c: 'Terza-3!' });
  await accetta(avvisi, 'Aggiorna');
  await expect.poll(() => nomi(app)).toEqual([['anna', 'Terza-3!']]);

  await entra(campo('a', 'Password attuale') + campo('b', 'Nuova password'), { a: 'Terza-3!', b: 'Quarta-4!' });
  await accetta(avvisi, 'Aggiorna');
  await expect.poll(() => nomi(app)).toEqual([['anna', 'Quarta-4!']]);

  await entra('<p><label>Email <input id="u" type="email"></label></p>' + campo('a') + campo('b'), { u: 'bea@esempio.it', a: 'Di-Bea-5!', b: 'Di-Bea-5!' });
  await accetta(avvisi, 'Salva');
  await expect.poll(() => nomi(app)).toEqual([['anna', 'Quarta-4!'], ['bea@esempio.it', 'Di-Bea-5!']]);
});

test('un clic che non manda il modulo non è un accesso, con la password scritta a metà', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150000);
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html('<!doctype html><title>Altra pagina</title><body><h1>Altro</h1></body>');
  for (const x of [`<a id="x" href="${poi}">Recupera la password</a>`, `<a id="x" href="${poi}">Password persa?</a>`, `<a id="x" href="${poi}">Privacy</a>`,
    `<button type="button" id="x" onclick="location.href='${poi}'">Registrati</button>`,
    '<button type="button" id="x" aria-label="Visualizza password" onclick="p.type=\'text\'">o</button>',
    '<button type="button" id="x" onclick="p.type=\'text\'"><svg width="16" height="16"></svg></button>']) {
    const page = await testServer.openReady(openTab, pag(UTENTE + PW + x));
    await scrivi(page, { u: 'anna', p: 'Gat' });
    await page.click('#x');
    await page.waitForTimeout(5500);
    expect(await domande(spia), x).toEqual([]);
  }
});

test('una password sbagliata non fa chiedere di aggiornare quella giusta, anche se il modulo torna dopo', async ({ app, shell, avvisi, openTab, testServer }) => {
  test.setTimeout(150000);
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const spia = await spiaAvvisiDellaBarra(app);
  const rotella = (ms) => `f.style.display='none';setTimeout(()=>{f.style.display='';p.value='';esito.textContent='Password errata'},${ms});return false`;
  const page = await testServer.openReady(openTab, pag(UTENTE + PW, rotella(2500)));
  await scrivi(page, { u: 'anna', p: 'sbagliata' });
  await page.keyboard.press('Enter');
  await expect(page.locator('#esito')).toHaveText('Password errata');
  await page.waitForTimeout(5000);
  expect(await domande(spia)).toEqual([]);

  // La pagina dopo ridisegna il modulo quando è già caricata.
  const errata = testServer.html(`<!doctype html><title>Accedi</title><body><script>setTimeout(()=>{document.body.innerHTML='<p>Password errata</p><form><input name="username"><input type="password"></form>'},1500)</script></body>`);
  await invia(await testServer.openReady(openTab, pag(UTENTE + PW, verso(errata))), errata, { u: 'anna', p: 'sbagliata' });
  await page.waitForTimeout(6000);
  expect(await domande(spia)).toEqual([]);

  // Più tardi della domanda: la domanda se ne va.
  const lenta = await testServer.openReady(openTab, pag(UTENTE + PW, rotella(8000)));
  await scrivi(lenta, { u: 'anna', p: 'sbagliata' });
  await lenta.keyboard.press('Enter');
  await expect.poll(() => domande(spia), { timeout: 8000 }).toHaveLength(1);
  const si = (await avvisi()).getByRole('button', { name: 'Aggiorna', exact: true });
  await expect(lenta.locator('#esito')).toHaveText('Password errata', { timeout: 10000 });
  await expect(si).toHaveCount(0, { timeout: 5000 });
  expect(await nomi(app)).toEqual([['anna', S]]);
});

test('un sito senza <form>, col pulsante d’accesso premuto: la domanda arriva', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:40px"><div id="f">${UTENTE}${PW}
    <div role="button" id="x" onclick="setTimeout(()=>{f.remove();document.body.append('Ciao')},400)">Accedi</div></div></body>`);
  await scrivi(page, { u: 'anna', p: S });
  await page.click('#x');
  await accetta(avvisi, 'Salva');
  await expect.poll(() => nomi(app)).toEqual([['anna', S]]);
});
