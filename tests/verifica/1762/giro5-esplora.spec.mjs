// Esplorazione del giro 5 di #1762: si cancella prima di registrare.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto, impostazioni } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const S = 'Gatto-Blu-47!';
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
const domande = async (spia) => (await spia.testi()).filter((t) => /\?$/.test(t));

test('spa a due passi', async ({ app, shell, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const page = await testServer.openReady(openTab, `<!doctype html><title>x</title><body style="padding:40px"><div id="r"></div><script>
    const r=document.getElementById('r');
    r.innerHTML='<div><input id="u" type="email" name="identifier" style="width:300px;height:30px"><button id="b">Avanti</button></div>';
    b.onclick=()=>{const v=u.value;r.innerHTML='<div><p>'+v+'</p><input id="p" type="password" name="pw" style="width:300px;height:30px"><button id="c">Accedi</button></div>';c.onclick=()=>setTimeout(()=>{r.innerHTML='<h1>Ciao</h1>'},300)};
  </script>`);
  await page.click('#u'); await page.keyboard.type('anna@x.it'); await page.click('#b');
  await page.click('#p'); await page.keyboard.type(S); await page.click('#c');
  await expect.poll(() => domande(spia), { timeout: 15000 }).toHaveLength(1);
  console.log('SPA2', await domande(spia));
});

test('login che porta su un altro sito', async ({ app, shell, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro).replace('127.0.0.1', 'localhost');
  const page = await testServer.openReady(openTab, `<!doctype html><title>x</title><body><form onsubmit="location.href='${poi}';return false"><input id="u" name="username"><input id="p" type="password" name="pw"><button>Entra</button></form>`);
  await page.click('#u'); await page.keyboard.type('anna'); await page.click('#p'); await page.keyboard.type(S); await page.keyboard.press('Enter');
  await expect.poll(() => domande(spia), { timeout: 15000 }).toHaveLength(1);
  console.log('ALTROSITO', await domande(spia));
});

test('finestrella di accesso: proposta e salvataggio', async ({ app, shell, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const login = testServer.html(`<!doctype html><title>Login</title><body style="padding:30px"><form onsubmit="location.href='${poi}';return false"><p><input id="u" name="username" style="width:280px;height:30px"><p><input id="p" type="password" name="pw" style="width:280px;height:30px"><button>Entra</button></form>`);
  const page = await testServer.openReady(openTab, `<button id="b" onclick="window.open('${login}','x','width=500,height=500')">apri</button>`);
  const att = app.waitForEvent('window', { timeout: 15000 }).catch(() => null);
  await page.click('#b');
  await att;
  await page.waitForTimeout(2500);
  const w = app.windows().find((x) => x.url() === login);
  console.log('FINESTRELLA', !!w);
  await w.click('#u');
  await w.waitForTimeout(2000);
  const st = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((x) => ({ u: x.webContents.getURL(), t: !!x._filoTabs })));
  console.log(JSON.stringify(st), JSON.stringify(await righe(app)));
  await w.screenshot({ path: 'tests/.shots/g5-finestrella.png' });
  await w.keyboard.type('bea'); await w.click('#p'); await w.keyboard.type('Altra-Cosa-9'); await w.keyboard.press('Enter');
  await page.waitForTimeout(7000);
  console.log('DOMANDE', await domande(spia));
});

test('importare tremila password e la pagina', async ({ app, openTab }) => {
  test.setTimeout(180000);
  await riempi(app);
  const file = join(cartellaTemporanea('csv-tante-'), 'tante.csv');
  const l = ['name,url,username,password,note'];
  for (let i = 0; i < 3000; i++) l.push(`s${i},https://sito${i}.example/login,utente${i}@posta.example,Parola-${i}-x,`);
  writeFileSync(file, l.join('\r\n'));
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, file);
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  const r = await page.evaluate(async () => {
    const t0 = performance.now();
    const f = await chrome.runtime.sendMessage({ type: 'password_pagina', op: 'importaScegli' });
    const t1 = performance.now();
    const g = await chrome.runtime.sendMessage({ type: 'password_pagina', op: 'importa', gettone: f.gettone });
    const t2 = performance.now();
    return { prova: t1 - t0, importa: t2 - t1, f, g };
  });
  console.log('IMPORT', JSON.stringify(r));
  await page.waitForTimeout(3000);
  console.log('RIGHE', await page.locator('.pw-riga').count());
  const t = await page.evaluate(async () => { const c = document.getElementById('cerca'); const t0 = performance.now(); c.value = 'sito29'; c.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(q))); return performance.now() - t0; });
  console.log('CERCA ms', t);
  await page.screenshot({ path: 'tests/.shots/g5-tante.png' });
});

test('pagina chiara e scura', async ({ app, openTab }) => {
  await riempi(app, {
    accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S, note: 'x' }, { origine: 'http://router.casa.example', utente: '', password: 'Altra-9-x' }],
    indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', paese: 'Italia' }],
    carte: [{ nome: 'Anna Rossi', numero: '4111111111111111', mese: 7, anno: 2031 }],
  });
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.screenshot({ path: 'tests/.shots/g5-chiara.png' });
  await page.locator('.pw-riga', { hasText: 'banca.example' }).click();
  await page.screenshot({ path: 'tests/.shots/g5-aperta.png' });
  await impostazioni(app, { theme: 'dark' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/g5-scura.png' });
  await page.setViewportSize({ width: 520, height: 700 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/g5-stretta.png' });
});

test('due voci e una modifica in un\'altra scheda, mentre la prima ha il modulo aperto', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }] });
  const a = await openTab('filo://password/password.html'); await a.waitForSelector('body[data-pronto="1"]');
  await a.locator('.pw-riga', { hasText: 'banca.example' }).click();
  await a.locator('input[name="utente"]').fill('anna-nuova');
  // un salvataggio da un sito nel mezzo
  await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const c = M._cache[Object.keys(M._cache).find((x) => /services[\\/]cassaforte\.js$/.test(x))].exports.cassaforte();
    return c.salva('accessi', { origine: 'https://altro.example', utente: 'b', password: 'Zz-77-kk' });
  });
  await expect(a.locator('.pw-riga', { hasText: 'altro.example' })).toBeVisible();
  await expect(a.locator('input[name="utente"]')).toHaveValue('anna-nuova');
  await a.locator('input[name="utente"]').press('Enter');
  await expect.poll(async () => (await salvate(app)).accessi.map((x) => x.utente).sort()).toEqual(['anna-nuova', 'b']);
});
