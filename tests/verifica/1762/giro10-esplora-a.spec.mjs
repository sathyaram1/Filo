import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

const S = 'Gatto-Blu-47!';
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
async function scrivi(page, dati) {
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(v); }
}
const nomi = async (app) => (await salvate(app)).accessi.map((x) => [x.origine, x.utente, x.password]).sort();
async function scegli(app, page, id) {
  await page.click(`#${id}`);
  await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000, message: id }).toBeGreaterThan(0);
  await ferma(app);
  await tasto(app, 'Down');
  await expect.poll(async () => (await righe(app))?.evidenziata).toBe(0);
  await tasto(app, 'Return');
}
async function salva(avvisi, nome = 'Salva') {
  const si = (await avvisi()).getByRole('button', { name: nome, exact: true });
  await si.click({ timeout: 20000 });
  await expect(si).toHaveCount(0);
}

test('spa due passi nello stesso documento', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app);
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:40px"><div id="r"></div><script>
  function uno(){r.innerHTML='<form><label>Email <input id="u" type="email" name="identifier"></label><button id="a">Avanti</button></form>';r.firstChild.onsubmit=(e)=>{e.preventDefault();const v=u.value;setTimeout(()=>due(v),300)}}
  function due(v){r.innerHTML='<p>'+v+'</p><form><label>Password <input id="p" type="password"></label><button id="b">Avanti</button></form>';r.querySelector('form').onsubmit=(e)=>{e.preventDefault();setTimeout(()=>{r.innerHTML='<h1>Posta</h1>';history.pushState({},'','#inbox')},500)}}
  uno();</script></body>`);
  await scrivi(page, { u: 'anna@esempio.it' });
  await page.click('#a');
  await page.waitForSelector('#p');
  await scrivi(page, { p: S });
  await page.click('#b');
  await salva(avvisi);
  await expect.poll(() => nomi(app)).toEqual([[testServer.origin, 'anna@esempio.it', S]]);
});

test('accesso su un sito che rimanda a un altro', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(dentro).replace('127.0.0.1', 'localhost');
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false"><input id="u" name="username"><input id="p" type="password"><button id="b">Entra</button></form>`);
  await scrivi(page, { u: 'anna', p: S });
  await page.click('#b');
  await salva(avvisi);
  await expect.poll(() => nomi(app)).toEqual([[testServer.origin, 'anna', S]]);
});

test('codice azienda, utente, password e pin', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(dentro);
  const html = `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false"><p><label>Codice azienda <input id="a" name="azienda"></label></p><p><label>Nome utente <input id="u" name="utente"></label></p><p><label>Password <input id="p" type="password" name="pw"></label></p><p><label>PIN <input id="n" type="password" name="pin" maxlength="6"></label></p><button id="b">Entra</button></form>`;
  const page = await testServer.openReady(openTab, html);
  await scrivi(page, { a: 'ACME', u: 'anna', p: S, n: '123456' });
  await page.click('#b');
  await salva(avvisi);
  await expect.poll(() => nomi(app)).toEqual([[testServer.origin, 'anna', S]]);
});

test('campo controllato alla React, <dialog> modale: il valore resta', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:40px"><dialog id="d"><form onsubmit="return false"><input id="u" name="username"><input id="p" type="password"><button id="b">Entra</button></form></dialog><script>d.showModal();
  const stato={u:'',p:''};
  for(const id of ['u','p']){const el=document.getElementById(id);const pr=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');let tracciato='';
    Object.defineProperty(el,'value',{get(){return pr.get.call(this)},set(v){tracciato=String(v);pr.set.call(this,v)},configurable:true});
    el.addEventListener('input',()=>{const v=pr.get.call(el);if(v===tracciato)return;tracciato=v;stato[id]=v;});
    setInterval(()=>{if(pr.get.call(el)!==stato[id])pr.set.call(el,stato[id])},50);}
  window.stato=stato;</script></body>`);
  await scegli(app, page, 'u');
  await expect.poll(async () => (await righe(app))?.evidenziata, { timeout: 8000 }).toBe(0);
  await page.screenshot({ path: 'tests/.shots/g10-dialog.png' });
  await tasto(app, 'Return');
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.stato)).toEqual({ u: 'anna', p: S });
});

test('utente e password strani: HTML, spazi in fondo, emoji, lunghissimi', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(dentro);
  const html = `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false"><input id="u" name="username"><input id="p" type="password"><button id="b">Entra</button></form>`;
  const page = await testServer.openReady(openTab, html);
  const U = '<img src=x onerror=alert(1)><b>anna</b>';
  const P = ' spazi 😀 in fondo ';
  await page.click('#u'); await page.keyboard.insertText(U);
  await page.click('#p'); await page.keyboard.insertText(P);
  await page.click('#b');
  const v = await avvisi();
  await expect(v.getByRole('button', { name: 'Salva', exact: true })).toBeVisible({ timeout: 20000 });
  await v.screenshot({ path: 'tests/.shots/g10-avviso-html.png' });
  expect(await v.locator('img[src="x"]').count()).toBe(0);
  await salva(avvisi);
  await expect.poll(() => nomi(app)).toEqual([[testServer.origin, U, P]]);
  const due = await testServer.openReady(openTab, html);
  await scegli(app, due, 'p');
  await expect(due.locator('#p')).toHaveValue(P);
  // lunghissimo
  const tre = await testServer.openReady(openTab, html);
  await tre.click('#u'); await tre.keyboard.insertText('x'.repeat(3000));
  await tre.click('#p'); await tre.keyboard.insertText('Lunga-1');
  const spia = await spiaAvvisiDellaBarra(app);
  await tre.click('#b');
  await expect.poll(async () => (await spia.testi()).length, { timeout: 15000 }).toBeGreaterThan(0);
  await (await avvisi()).waitForTimeout(500);
  await (await avvisi()).screenshot({ path: 'tests/.shots/g10-avviso-lungo.png' });
});

test('dopo la password un passo col codice: la domanda arriva per la password, non per il codice', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app);
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const otp = testServer.html(`<!doctype html><title>Verifica</title><body><p>Ti abbiamo inviato un codice</p><form onsubmit="location.href='${poi}';return false"><input id="c" type="password" name="otp" maxlength="6" aria-label="Codice di verifica"><button id="b">Verifica</button></form>`);
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="location.href='${otp}';return false"><input id="u" name="username"><input id="p" type="password"><button id="b">Entra</button></form>`);
  await scrivi(page, { u: 'anna', p: S });
  await page.click('#b');
  await page.waitForURL(otp);
  await scrivi(page, { c: '123456' });
  await page.click('#b');
  await page.waitForURL(poi);
  await salva(avvisi);
  await expect.poll(() => nomi(app)).toEqual([[testServer.origin, 'anna', S]]);
  await page.waitForTimeout(5000);
  expect((await spia.testi()).filter((t) => /\?$/.test(t))).toHaveLength(1);
});

test('la domanda persa: dopo trenta secondi si ritrova da qualche parte?', async ({ app, shell, avvisi, openTab, testServer }) => {
  await riempi(app);
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false"><input id="u" name="username"><input id="p" type="password"><button id="b">Entra</button></form>`);
  await scrivi(page, { u: 'anna', p: S });
  await page.click('#b');
  const v = await avvisi();
  await expect(v.getByRole('button', { name: 'Salva', exact: true })).toBeVisible({ timeout: 20000 });
  await v.screenshot({ path: 'tests/.shots/g10-avviso.png' });
  await shell.screenshot({ path: 'tests/.shots/g10-shell.png' });
});
