// Esplorazione del giro 9 (#1762).
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto, vistaProposta, impostazioni } from '../../helpers/cassaforte.mjs';

const S = 'Gatto-Blu-47!';
const apri = async (openTab, a = '') => { const p = await openTab(`filo://password/password.html${a}`); await p.waitForSelector('body[data-pronto="1"]'); return p; };
const riga = (page, t) => page.locator('.pw-riga', { hasText: t });

test('a modifica che non si può salvare, poi un clic su un\'altra riga', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }, { origine: 'https://posta.example', utente: 'bea', password: 'Altra-Cosa-9' }] });
  const page = await apri(openTab);
  await riga(page, 'banca.example').click();
  await page.locator('input[name="origine"]').fill('facebook');
  await riga(page, 'posta.example').click();
  await page.waitForTimeout(800);
  console.log('A flash:', await page.locator('#flash').textContent(), await page.locator('#flash').isVisible(), 'errori:', await page.locator('.pw-errore').allTextContents());
  console.log('A salvate:', (await salvate(app)).accessi.map((x) => x.origine));
  await page.screenshot({ path: 'tests/.shots/g9-a.png' });

  await page.getByRole('button', { name: 'Aggiungi' }).first().click();
  await page.locator('input[name="origine"]').fill('nuovo.example');
  await page.locator('input[name="utente"]').fill('carla');
  await page.locator('input[name="password"]').fill('Password-Nuova-1');
  await page.screenshot({ path: 'tests/.shots/g9-a2.png' });
  await riga(page, 'posta.example').click();
  await page.waitForTimeout(800);
  console.log('A nuova persa? flash:', await page.locator('#flash').isVisible(), (await salvate(app)).accessi.map((x) => x.origine));
});

test('b venti accessi, nomi strani, password coi segni', async ({ app, openTab, testServer }) => {
  const strana = '  pà"\'<b>&amp; 😀\\n${x}  ';
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: '<img src=x onerror=alert(1)>', password: strana },
    ...Array.from({ length: 19 }, (_, i) => ({ origine: testServer.origin, utente: `persona${i}@example.com`, password: `Aa-${i}-xxxx` }))] });
  const page = await testServer.openReady(openTab, '<!doctype html><title>x</title><body style="padding:40px"><form onsubmit="return false"><p><input id="u" name="username" style="width:300px;height:30px"></p><p><input id="p" type="password" style="width:300px;height:30px"></p></form>');
  const t0 = Date.now();
  await page.click('#u');
  await expect.poll(async () => (await righe(app))?.testi.length, { timeout: 8000 }).toBe(20);
  console.log('B ms alla proposta', Date.now() - t0);
  const v = await vistaProposta(app);
  await v.waitForTimeout(700);
  await v.screenshot({ path: 'tests/.shots/g9-b.png' });
  console.log('B misure', await v.evaluate(() => ({ h: innerHeight, sh: document.documentElement.scrollHeight, sb: document.body.scrollHeight, over: getComputedStyle(document.body).overflowY, lista: [...document.querySelectorAll('*')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.className) })));
  for (let i = 0; i < 20; i++) { await tasto(app, 'Down'); await v.waitForTimeout(30); }
  await v.waitForTimeout(300);
  await v.screenshot({ path: 'tests/.shots/g9-b2.png' });
  console.log('B ultima evidenziata', (await righe(app)).evidenziata, await v.evaluate(() => { const e = document.querySelectorAll('.voce'); const u = e[e.length - 1].getBoundingClientRect(); return [u.top, u.bottom, innerHeight]; }));
  await tasto(app, 'Escape');
  await page.click('#u');
  await page.keyboard.type('<img');
  await expect.poll(async () => (await righe(app))?.testi.length, { timeout: 8000 }).toBe(1);
  await ferma(app);
  await tasto(app, 'Down');
  await tasto(app, 'Return');
  await expect.poll(async () => (await righe(app))?.evidenziata, { timeout: 8000 }).toBeGreaterThanOrEqual(0);
  await tasto(app, 'Return');
  await expect.poll(() => page.evaluate(() => document.getElementById('p').value)).toBe(strana);
});

test('c la domanda con un nome utente in HTML, due domande insieme', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app, {});
  const poi = testServer.html('<!doctype html><title>Dentro</title><h1>ok</h1>');
  const page = await testServer.openReady(openTab, `<!doctype html><title>x</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false"><input id="u" name="username"><input id="p" type="password"><button>Entra</button></form>`);
  await page.click('#u'); await page.keyboard.type('<b>anna</b><img src=x onerror=1>' + 'lungo'.repeat(60));
  await page.click('#p'); await page.keyboard.type(S);
  await page.keyboard.press('Enter');
  const v = await avvisi();
  await expect(v.getByRole('button', { name: 'Salva', exact: true })).toBeVisible({ timeout: 20000 });
  await v.screenshot({ path: 'tests/.shots/g9-c.png' });
  console.log('C img nel DOM', await v.evaluate(() => document.querySelectorAll('img[src="x"]').length));
  await v.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect.poll(async () => (await salvate(app)).accessi.length).toBe(1);
  await v.getByRole('button', { name: 'Vedi', exact: true }).click();
  await v.waitForTimeout(1500);
  const p = app.windows().find((w) => w.url().startsWith('filo://password'));
  await p.waitForSelector('body[data-pronto="1"]');
  await p.screenshot({ path: 'tests/.shots/g9-c2.png' });
});

test('d chiusura di Filo con la password negli appunti', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }] });
  const page = await apri(openTab);
  await riga(page, 'banca.example').click();
  await page.getByTitle('Copia').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(S);
  const r = await app.evaluate(async ({ app: a, clipboard }) => {
    let puliti = 0;
    const vero = clipboard.clear.bind(clipboard);
    clipboard.clear = () => { puliti++; vero(); };
    const e = { preventDefault() {} };
    for (const n of ['before-quit', 'will-quit']) { try { a.emit(n, e); } catch (_) {} }
    await new Promise((ok) => setTimeout(ok, 1500));
    return { puliti, resta: (await clipboard.readText()).length };
  }).catch((e) => String(e).slice(0, 200));
  console.log('D', r);
});

test('e viste: chiaro e scuro, preferenze', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }], carte: [{ nome: 'Anna Rossi', numero: '4111111111111111', mese: 7, anno: 2031 }], indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121' }] });
  for (const theme of ['light', 'dark']) {
    await impostazioni(app, { theme });
    const page = await apri(openTab, '');
    await riga(page, 'Visa').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `tests/.shots/g9-e-${theme}.png` });
    const pr = await openTab('filo://preferences/preferences.html');
    await pr.waitForTimeout(1500);
    await pr.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
    const el = pr.locator('[id*="ompila"]').first();
    if (await el.count()) { await el.scrollIntoViewIfNeeded(); await pr.screenshot({ path: `tests/.shots/g9-e-pref-${theme}.png` }); } else console.log('E niente');
  }
});
