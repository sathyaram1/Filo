// Esplorazione del giro 2 di #1762.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, righe, salvate, tasto, impostazioni } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

const S = 'Gatto-Blu-47!';
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
const pag = (campi, invio = 'return false') => `<!doctype html><title>Accedi</title><body style="padding:40px;font-family:sans-serif">
  <form id="f" onsubmit="${invio}">${campi}<button>Entra</button></form><p id="esito"></p></body>`;
const verso = (poi) => `location.href='${poi}';return false`;
const l = (id, testo, tipo = 'text', x = '') => `<p><label>${testo} <input id="${id}" type="${tipo}" name="${id}" ${x}></label></p>`;
async function scrivi(page, dati) {
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(v); }
}
const domande = async (spia) => (await spia.testi()).filter((t) => /\?$/.test(t));
const letta = async (app) => JSON.stringify(await app.evaluate(async ({ webContents }) => {
  const M = process.getBuiltinModule('module');
  const m = M._cache[Object.keys(M._cache).find((x) => /services[\\/]motorePagina\.js$/.test(x))]?.exports || process.mainModule.require('./services/motorePagina');
  return m.leggi(webContents.getAllWebContents().find((w) => /^http:/.test(w.getURL())));
}));
async function scegli(app, page, id) {
  await page.click('body', { position: { x: 5, y: 5 } });
  await page.click(id);
  await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000, message: id }).toBeGreaterThan(0);
  await tasto(app, 'Down');
  await expect.poll(async () => (await righe(app))?.evidenziata).toBe(0);
  await tasto(app, 'Return');
  await expect(page.locator(id)).not.toHaveValue('');
}

test('A occhio che scambia due campi: il modello non legge la password riempita', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: 'gattone' }] });
  const page = await testServer.openReady(openTab, `<!doctype html><title>x</title><body style="padding:20px"><form onsubmit="return false">
   <p><input id="u" name="username"></p><p id="q"><input id="p" type="password" placeholder="Segreto"></p>
   <button type="button" id="o" onclick="const n=document.createElement('input');n.id='p2';n.placeholder='Segreto';n.value=p.value;p.replaceWith(n)">occhio</button></form>`);
  await scegli(app, page, '#p');
  await page.click('#o');
  const t = await letta(app);
  console.log('A', t.slice(0, 1500));
  expect(t).not.toContain('gattone');
});

test('B indirizzo in una textarea: il correttore lo manda al modello?', async ({ app, openTab, testServer }) => {
  await riempi(app, { indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Segretta 7', citta: 'Forlì', cap: '47121' }] });
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true }, correttore: { modelloErrori: true, automatica: true },
    });
    globalThis.__visti = [];
    const finto = async (a) => { globalThis.__visti.push(JSON.stringify(a.messages)); return { text: 'NIENTE', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} }; };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await testServer.openReady(openTab, `<!doctype html><html lang="it"><title>x</title><body style="padding:20px"><form onsubmit="return false">
   <p><input id="n" autocomplete="name"></p><p><textarea id="v" autocomplete="street-address" rows="4" cols="50"></textarea></p><p><textarea id="k" rows="4" cols="50"></textarea></p></form>`, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.click('#k');
  await page.keyboard.type('Questa è una provva del correttore per vedere. ', { delay: 40 });
  await page.waitForTimeout(5000);
  console.log('B0', (await app.evaluate(() => globalThis.__visti)).length);
  await scegli(app, page, '#v');
  await page.waitForTimeout(6000);
  let v = await app.evaluate(() => globalThis.__visti);
  console.log('B1', v.length, v.some((x) => x.includes('Segretta')));
  await page.click('#v');
  await page.keyboard.press('End');
  await page.keyboard.type(' suonare al citofono prego. ', { delay: 40 });
  await page.waitForTimeout(6000);
  v = await app.evaluate(() => globalThis.__visti);
  console.log('B2', v.length, v.some((x) => x.includes('Segretta')), (v.find((x) => x.includes('Segretta')) || '').slice(-800));
  expect(v.some((x) => x.includes('Segretta'))).toBe(false);
});

test('C codice postale e carta con mese e anno', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  let page = await testServer.openReady(openTab, pag(l('a1', 'Nome') + l('a2', 'Cognome') + l('a3', 'Indirizzo') + l('a4', 'Codice postale') + l('a5', 'Città'), verso(poi)));
  await scrivi(page, { a1: 'Anna', a2: 'Rossi', a3: 'Via Roma 1', a4: '47121', a5: 'Forlì' });
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  const si = (await avvisi()).getByRole('button', { name: 'Salva', exact: true });
  await si.click({ timeout: 20000 });
  await expect.poll(async () => (await salvate(app)).indirizzi.length).toBe(1);
  console.log('C1', JSON.stringify((await salvate(app)).indirizzi));
  const opz = (a) => a.map((x) => `<option>${x}</option>`).join('');
  const n0 = (await domande(spia)).length;
  page = await testServer.openReady(openTab, pag(l('b1', 'Numero della carta') + `<p>Scadenza <select id="m" aria-label="Mese">${opz(['01', '02', '07'])}</select><select id="y" aria-label="Anno">${opz(['2029', '2030', '2031'])}</select></p>` + l('b2', 'CVV'), verso(poi)));
  await scrivi(page, { b1: '4111111111111111' });
  await page.selectOption('#m', '07'); await page.selectOption('#y', '2031');
  await scrivi(page, { b2: '987' });
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await page.waitForTimeout(6000);
  console.log('C2', JSON.stringify((await domande(spia)).slice(n0)));
});

test('D codice di sicurezza coperto alla cassa', async ({ app, shell, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(dentro);
  const spia = await spiaAvvisiDellaBarra(app);
  for (const et of ['', 'Cod. sicurezza', '3 cifre sul retro', 'Cod. di controllo', 'CV2', 'Security number']) {
    const n0 = (await domande(spia)).length;
    const page = await testServer.openReady(openTab, pag(l('b1', 'Numero della carta') + l('b3', 'Scadenza', 'text', 'placeholder="MM/AA"') + l('b2', et, 'password', 'maxlength="4"'), verso(poi)));
    await scrivi(page, { b1: '4111111111111111', b3: '07/31', b2: '987' });
    await page.keyboard.press('Enter');
    await page.waitForURL(poi);
    await page.waitForTimeout(6000);
    console.log('D', et, JSON.stringify((await domande(spia)).slice(n0)));
  }
});

test('E accesso a due passi in una pagina sola, nome con HTML', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const page = await testServer.openReady(openTab, `<!doctype html><title>x</title><body style="padding:40px"><div id="w"><h1>Accedi</h1><input id="u" type="email" name="identifier"><button id="a">Avanti</button></div>
   <script>a.onclick=()=>{const v=u.value;w.innerHTML='<h1>Ciao</h1><p id=chi></p><input id="p" type="password" name="Passwd"><button id="b">Avanti</button>';chi.textContent=v;b.onclick=()=>{w.innerHTML='<h1>Dentro</h1>'}}</script>`);
  await scrivi(page, { u: 'anna@esempio.it' });
  await page.click('#a');
  await scrivi(page, { p: S });
  await page.click('#b');
  await page.waitForTimeout(6000);
  console.log('E', JSON.stringify(await domande(spia)));
  const poi = testServer.html(dentro);
  const p2 = await testServer.openReady(openTab, pag(l('u', 'Nome utente') + l('p', 'Password', 'password'), verso(poi)));
  await scrivi(p2, { u: '<img src=x onerror=alert(1)>' + 'lungo'.repeat(60), p: S });
  await p2.keyboard.press('Enter');
  await p2.waitForURL(poi);
  await p2.waitForTimeout(6000);
  const v = await avvisi();
  await v.screenshot({ path: 'tests/.shots/v-nome-lungo.png' });
  console.log('E2', JSON.stringify((await domande(spia)).slice(1)).slice(0, 200), await v.locator('img[src="x"]').count());
});

test('F ordine: registrazione con indirizzo e codice fiscale, accesso che finisce su una pagina con password', async ({ app, shell, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, pag(l('n', 'Nome') + l('c', 'Cognome') + l('cf', 'Codice fiscale') + l('i', 'Indirizzo') + l('z', 'CAP') + l('t', 'Città') + l('p', 'Password', 'password'), verso(poi)));
  await scrivi(page, { n: 'Anna', c: 'Rossi', cf: 'RSSNNA80A41H501X', i: 'Via Roma 1', z: '47121', t: 'Forlì', p: S });
  await page.keyboard.press('Enter');
  await page.waitForURL(poi);
  await page.waitForTimeout(6000);
  console.log('F1', JSON.stringify(await domande(spia)));
  const n0 = (await domande(spia)).length;
  const conto = testServer.html('<!doctype html><title>Il mio conto</title><body><h1>Ciao Anna</h1><h2>Cambia password</h2><form><label>Password attuale <input type="password"></label><label>Nuova password <input type="password"></label></form>');
  const p2 = await testServer.openReady(openTab, pag(l('u', 'Nome utente') + l('p', 'Password', 'password'), verso(conto)));
  await scrivi(p2, { u: 'bea', p: 'Altra-77!x' });
  await p2.keyboard.press('Enter');
  await p2.waitForURL(conto);
  await p2.waitForTimeout(7000);
  console.log('F2', JSON.stringify((await domande(spia)).slice(n0)));
});

test('G immagini della pagina e dei temi', async ({ app, openTab }) => {
  await riempi(app, {
    accessi: [{ origine: 'https://www.banca.example', utente: 'anna', password: S }, { origine: 'https://facebook.com', utente: 'anna@esempio.it', password: S }, { origine: 'http://router.local', utente: '', password: 'xx' }],
    indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', paese: 'Italia' }],
    carte: [{ nome: 'Anna Rossi', numero: '4111111111111111', mese: 7, anno: 2031 }],
  });
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.screenshot({ path: 'tests/.shots/v-pagina.png' });
  await page.locator('.pw-riga', { hasText: 'facebook' }).click();
  await page.screenshot({ path: 'tests/.shots/v-pagina-aperta.png' });
  await page.getByRole('button', { name: 'Aggiungi' }).first().click();
  await page.locator('input[name="origine"]').fill('facebook.com');
  await page.screenshot({ path: 'tests/.shots/v-pagina-nuova.png' });
  await impostazioni(app, { theme: 'dark' });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tests/.shots/v-pagina-scura.png' });
});
