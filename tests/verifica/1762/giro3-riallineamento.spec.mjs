// Riallineamento di #1762: le regole nuove della proposta (solo dove si clicca, mezzo secondo da ferma) insieme alla catena
// delle password, sui moduli come li disegnano i siti.
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, mostrata, tasto, vistaProposta } from '../../helpers/cassaforte.mjs';

const S = 'Gatto-Blu-47!';
const EMAIL = 'chi-usa-filo@example.com';
const val = (page, id) => page.evaluate((i) => document.getElementById(i).value, id);
const fuoco = (page) => page.evaluate(() => document.activeElement.id);

async function accountFinto(app) {
  await app.evaluate((_e, email) => {
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isSignedIn = () => true;
    ga.getProfile = () => ({ email, name: 'X', picture: '' });
  }, EMAIL);
}

async function scegliConLaFreccia(app, page, id) {
  await page.click(`#${id}`);
  await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000, message: id }).toBeGreaterThan(0);
  await ferma(app);
  await tasto(app, 'Down');
  await expect.poll(async () => (await righe(app))?.evidenziata).toBe(0);
  await tasto(app, 'Return');
}

const catena = (app, page, id) => expect.poll(async () => ({ f: await fuoco(page), e: (await righe(app))?.evidenziata }), { timeout: 8000 }).toEqual({ f: id, e: 0 });

// Etichette che galleggiano sopra il campo e occhio dentro il campo, come Material e Bootstrap.
const MATERIAL = `<!doctype html><title>Accedi</title><style>body{margin:0;padding:40px;font-family:sans-serif}
  .c{position:relative;width:320px;margin:24px 0}.c input{width:320px;height:52px;box-sizing:border-box;padding:18px 12px 4px;border:1px solid #888;border-radius:4px;background:#fff}
  .c label{position:absolute;left:12px;top:17px;pointer-events:none;color:#666}.c .o{position:absolute;right:8px;top:12px;width:28px;height:28px;background:#eee}
  .c fieldset{position:absolute;inset:0;pointer-events:none;border:1px solid #888;margin:0}</style>
  <form onsubmit="window.inviato=(window.inviato||0)+1;return false"><div class="c"><input id="u" name="username"><label for="u">Nome utente</label><fieldset></fieldset></div>
  <div class="c"><input id="p" name="password" type="password"><label for="p">Password</label><fieldset></fieldset><button type="button" class="o">o</button></div><button>Entra</button></form>`;

test('modulo con etichette dentro i campi: la catena arriva alla password, da tastiera e col mouse', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  let page = await testServer.openReady(openTab, MATERIAL);
  await scegliConLaFreccia(app, page, 'u');
  await catena(app, page, 'p');
  await tasto(app, 'Return');
  await expect.poll(() => val(page, 'p')).toBe(S);
  expect(await page.evaluate(() => window.inviato || 0)).toBe(0);

  page = await testServer.openReady(openTab, MATERIAL);
  await page.click('#u');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await ferma(app);
  const vista = await vistaProposta(app);
  await vista.locator('.voce').first().click();
  await catena(app, page, 'p');
  await ferma(app);
  await vista.locator('.voce').first().click();
  await expect.poll(() => val(page, 'p')).toBe(S);
});

test('modulo dentro uno shadow root: la catena funziona', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:40px"><div id="h"></div><script>
    const r=h.attachShadow({mode:'open'});r.innerHTML='<form onsubmit="return false"><p><input id="u" name="username" style="width:300px;height:32px"></p><p><input id="p" name="password" type="password" style="width:300px;height:32px"></p></form>';</script>`);
  await page.locator('#u').click();
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
  await ferma(app);
  await tasto(app, 'Down');
  await tasto(app, 'Return');
  await expect.poll(async () => (await righe(app))?.evidenziata, { timeout: 8000 }).toBe(0);
  await expect.poll(() => page.evaluate(() => h.shadowRoot.activeElement.id)).toBe('p');
  await tasto(app, 'Return');
  await expect.poll(() => page.evaluate(() => h.shadowRoot.getElementById('p').value)).toBe(S);
});

test('campo a fuoco da solo o con Tab: niente finché non ci si clicca; poi sì, e l’email sta nella stessa lista', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const page = await testServer.openReady(openTab, '<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="return false"><p><input id="u" name="email" type="email" autofocus style="width:320px;height:32px"></p><p><input id="p" name="password" type="password" style="width:320px;height:32px"></p></form>');
  await page.waitForTimeout(1200);
  expect(await mostrata(app)).toBe(false);
  await tasto(app, 'Tab');
  await page.waitForTimeout(1200);
  expect(await mostrata(app)).toBe(false);
  await page.click('#u');
  await expect.poll(async () => (await righe(app))?.testi.slice().sort(), { timeout: 8000 }).toEqual(['anna', EMAIL].sort());
  const vista = await vistaProposta(app);
  await ferma(app);
  await vista.locator('.voce', { hasText: EMAIL }).click();
  await expect.poll(() => val(page, 'u')).toBe(EMAIL);
  expect(await val(page, 'p')).toBe('');
  await page.click('#p');
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
});

test('una password coperta, trasparente o spostata dalla pagina dopo la scelta non riceve un Invio al volo', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const modulo = (extra, stile = '') => `<!doctype html><title>Accedi</title><body style="margin:0;padding:40px"><form onsubmit="window.inviato=1;return false"><p style="margin:16px 0"><input id="u" name="username" style="width:320px;height:32px"></p><p style="margin:16px 0" id="riga"><input id="p" name="password" type="password" style="width:320px;height:32px;${stile}"></p><button>Entra</button></form>${extra}`;
  const NASCOSTI = {
    'sotto un riquadro': modulo('<div style="position:absolute;left:0;top:95px;width:600px;height:70px;background:#fff">Ciao</div>'),
    'sotto un velo che lascia passare': modulo('<div style="position:absolute;left:0;top:95px;width:600px;height:70px;background:#fff;pointer-events:none">Ciao</div>'),
    trasparente: modulo('', 'opacity:0.02'),
  };
  for (const [nome, html] of Object.entries(NASCOSTI)) {
    const page = await testServer.openReady(openTab, html);
    await scegliConLaFreccia(app, page, 'u');
    await expect.poll(() => val(page, 'u')).toBe('anna');
    await page.waitForTimeout(1500);
    expect(await mostrata(app), nome).toBe(false);
    expect(await val(page, 'p'), nome).toBe('');
  }

  const page = await testServer.openReady(openTab, modulo(''));
  await scegliConLaFreccia(app, page, 'u');
  await catena(app, page, 'p');
  await page.evaluate(() => { document.getElementById('riga').style.marginTop = '90px'; });
  await page.waitForTimeout(350);
  await tasto(app, 'Return');
  await page.waitForTimeout(60);
  expect(await page.evaluate(() => window.inviato || 0), 'il modulo non parte a metà').toBe(0);
  await ferma(app);
  await tasto(app, 'Return');
  await expect.poll(() => val(page, 'p')).toBe(S);
});

test('la pagina che sposta il fuoco su un altro campo dopo la scelta non fa comparire niente lì', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="return false"><p><input id="u" name="username" style="width:320px;height:32px"></p><p><input id="p" name="password" type="password" style="width:320px;height:32px"></p></form>
    <form onsubmit="return false"><p><input id="q" name="password" type="password" style="width:320px;height:32px"></p></form><script>p.addEventListener('focus',()=>q.focus());</script>`);
  await scegliConLaFreccia(app, page, 'u');
  await expect.poll(() => fuoco(page)).toBe('q');
  await page.waitForTimeout(1200);
  expect(await mostrata(app)).toBe(false);
  await page.click('#q');
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
});

test('in un riquadro della stessa origine la catena funziona', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const dentro = testServer.html(MATERIAL);
  const page = await testServer.openReady(openTab, `<!doctype html><title>Fuori</title><body style="margin:30px"><iframe id="r" src="${dentro}" style="width:600px;height:360px"></iframe>`);
  const r = page.frameLocator('#r');
  await r.locator('#u').click();
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
  await ferma(app);
  await tasto(app, 'Down');
  await tasto(app, 'Return');
  await expect.poll(async () => (await righe(app))?.evidenziata, { timeout: 8000 }).toBe(0);
  await tasto(app, 'Return');
  await expect(r.locator('#p')).toHaveValue(S);
});

test('più voci: la freccia scorre, Esc chiude, ricliccare la riporta', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: ['anna', 'bruno', 'carla'].map((utente) => ({ origine: testServer.origin, utente, password: `${S}${utente}` })) });
  const page = await testServer.openReady(openTab, MATERIAL);
  await page.click('#u');
  await expect.poll(async () => (await righe(app))?.testi.length, { timeout: 8000 }).toBe(3);
  await ferma(app);
  for (const i of [0, 1, 2]) {
    await tasto(app, 'Down');
    await expect.poll(async () => (await righe(app))?.evidenziata).toBe(i);
  }
  await tasto(app, 'Up');
  await expect.poll(async () => (await righe(app))?.evidenziata).toBe(1);
  const chi = (await righe(app)).testi[1];
  await tasto(app, 'Escape');
  await expect.poll(() => mostrata(app)).toBe(false);
  await page.click('#u');
  await expect.poll(() => mostrata(app)).toBe(true);
  await ferma(app);
  await tasto(app, 'Down');
  await tasto(app, 'Down');
  await tasto(app, 'Return');
  await expect.poll(() => val(page, 'u')).toBe(chi);
  await catena(app, page, 'p').catch(() => {});
  await expect.poll(async () => { const x = await righe(app); return x && x.testi[x.evidenziata]; }, { timeout: 8000 }).toBe(chi);
  await tasto(app, 'Return');
  await expect.poll(() => val(page, 'p')).toBe(`${S}${chi}`);
});
