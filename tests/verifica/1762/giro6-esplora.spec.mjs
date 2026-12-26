// Esplorazione del giro 6: da cancellare.
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, impostazioni, riempi, righe, salvate, tasto, mostrata, vistaProposta } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

const S = 'Gatto-Blu-47!';
const LOGIN = '<!doctype html><title>Accedi</title><body style="padding:40px;height:2000px"><form onsubmit="window.inviati=(window.inviati||0)+1;return false"><p><input id="u" name="username" style="width:300px;height:32px"></p><p><input id="p" name="password" type="password" style="width:300px;height:32px"></p><button>Entra</button></form>';

test('nomi strani, tante voci, tema scuro, tempi', async ({ app, openTab, testServer }) => {
  const accessi = [{ utente: '<img src=x onerror=alert(1)>' }, { utente: 'x'.repeat(300) + '@esempio.it' }, { utente: '😀 utente con emoji' }, ...Array.from({ length: 30 }, (_, i) => ({ utente: `utente${i}` }))].map((x, i) => ({ ...x, origine: testServer.origin, password: `Pw-${i}-abc!` }));
  await riempi(app, { accessi });
  const page = await testServer.openReady(openTab, LOGIN);
  const t0 = Date.now();
  await page.click('#u');
  await expect.poll(() => mostrata(app), { timeout: 8000, intervals: [20] }).toBe(true);
  console.log('PRIMA PROPOSTA ms', Date.now() - t0);
  console.log('RIGHE', (await righe(app)).testi.length);
  const v = await vistaProposta(app);
  await v.screenshot({ path: 'tests/.shots/g6-tante.png' });
  console.log('BOUNDS', JSON.stringify(await app.evaluate(({ BrowserWindow }) => { const p = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.propostaEmail; return [p.vista.getBounds(), p.win.getContentSize()]; })));
  await page.click('#p');
  const t1 = Date.now();
  await expect.poll(async () => (await righe(app))?.testi?.length, { timeout: 8000, intervals: [20] }).toBeGreaterThan(5);
  console.log('SECONDA ms', Date.now() - t1);
  // la freccia arriva fino in fondo?
  await ferma(app);
  for (let i = 0; i < 25; i++) await tasto(app, 'Down');
  await page.waitForTimeout(400);
  console.log('EVID', (await righe(app))?.evidenziata);
  await v.screenshot({ path: 'tests/.shots/g6-tante-giu.png' });
  await page.keyboard.press('Escape');
  await impostazioni(app, { theme: 'dark' });
  const pag = await openTab('filo://password/password.html');
  await pag.waitForSelector('body[data-pronto="1"]');
  await pag.screenshot({ path: 'tests/.shots/g6-pagina-scura.png' });
  await pag.locator('.pw-riga').nth(1).click();
  await pag.getByTitle('Mostra').click();
  await pag.waitForTimeout(300);
  await pag.screenshot({ path: 'tests/.shots/g6-pagina-scura-aperta.png' });
});

test('doppio Invio svelto e scelta mentre si scrolla', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const page = await testServer.openReady(openTab, LOGIN);
  await page.click('#u');
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
  await ferma(app);
  await tasto(app, 'Down');
  await tasto(app, 'Return'); await tasto(app, 'Return'); await tasto(app, 'Return');
  await page.waitForTimeout(1500);
  console.log('DOPPIO', JSON.stringify(await page.evaluate(() => ({ u: u.value, p: p.value.length, inv: window.inviati || 0, f: document.activeElement.id }))), JSON.stringify(await righe(app)));
});

test('chat: salva password, dammi la password, e spegni e riaccendi', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const r = await app.evaluate(async () => {
    const out = {};
    for (const [k, v] of [['password', 'no'], ['compilazione_password', 'no'], ['salva_password', 'no'], ['riempi indirizzi', 'no'], ['carte salvate', 'no'], ['gestore di password', 'no'], ['chiedi di salvare le password', 'no'], ['gestore password', 'no'], ['indirizzi', 'no'], ['carte', 'no'], ['password salvate', 'no'], ['salvataggio password', 'no'], ['proporre le password', 'no']]) out[k] = globalThis.SN_PREF.buildPreferencePartial(k, v);
    return out;
  });
  for (const [k, v] of Object.entries(r)) console.log('PREF', k, JSON.stringify(v?.partial || v?.error || v).slice(0, 160));
});

test('foto della pagina con la proposta e i campi riempiti; voce cancellata mentre è a schermo', async ({ app, openTab, testServer }) => {
  const [id] = await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const page = await testServer.openReady(openTab, LOGIN);
  await page.click('#p');
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['anna']);
  await app.evaluate((_e, i) => {
    const M = process.getBuiltinModule('module');
    M._cache[Object.keys(M._cache).find((x) => /services[\\/]cassaforte\.js$/.test(x))].exports.cassaforte().togli('accessi', i);
  }, id);
  await ferma(app);
  await tasto(app, 'Down'); await tasto(app, 'Return');
  await page.waitForTimeout(600);
  console.log('CANCELLATA', await page.evaluate(() => p.value), JSON.stringify(await righe(app)));
});

test('pagina: due schede aperte, modifica del sito, note lunghe, chiudi e riapri in fretta', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://a.example', utente: 'anna', password: S }, { origine: 'https://a.example', utente: 'bea', password: 'Altra-9-cosa' }], indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121' }], carte: [{ nome: 'Anna', numero: '4111111111111111', mese: 7, anno: 2031 }] });
  const p1 = await openTab('filo://password/password.html');
  await p1.waitForSelector('body[data-pronto="1"]');
  await p1.locator('.pw-riga', { hasText: 'bea' }).click();
  await p1.locator('input[name="utente"]').fill('anna');
  await p1.locator('input[name="utente"]').press('Enter');
  await expect(p1.getByRole('alert')).toContainText('stesso nome utente');
  await p1.locator('input[name="utente"]').fill('bea2');
  await p1.locator('input[name="utente"]').press('Enter');
  await expect(p1.locator('.pw-riga', { hasText: 'bea2' })).toBeVisible();
  await p1.locator('textarea[name="note"]').fill('n'.repeat(11000));
  await p1.locator('input[name="utente"]').click();
  await expect(p1.getByRole('alert')).toContainText('11000');
  await p1.screenshot({ path: 'tests/.shots/g6-pagina-chiara.png' });
  await p1.locator('textarea[name="note"]').fill('');
  // Password con spazi in fondo
  await p1.locator('input[name="password"]').fill(' con spazi ');
  await p1.locator('input[name="password"]').press('Enter');
  await expect.poll(async () => (await salvate(app)).accessi.find((x) => x.utente === 'bea2').password).toBe(' con spazi ');
  await p1.locator('.pw-riga', { hasText: '1111' }).click();
  await p1.locator('input[name="scadenza"]').fill('13/99');
  await p1.locator('input[name="scadenza"]').press('Enter');
  console.log('SCAD', await p1.getByRole('alert').innerText());
  const c = (await salvate(app)).carte[0]; console.log('CARTA', c.mese, c.anno);
  await p1.setViewportSize?.({ width: 620, height: 700 }).catch(() => {});
  await p1.screenshot({ path: 'tests/.shots/g6-pagina-stretta.png' });
});
