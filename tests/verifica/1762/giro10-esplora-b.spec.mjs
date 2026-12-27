import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto, impostazioni, mostrata } from '../../helpers/cassaforte.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const S = 'Gatto-Blu-47!';
async function apri(openTab, ancora = '') {
  const page = await openTab(`filo://password/password.html${ancora}`);
  await page.waitForSelector('body[data-pronto="1"]');
  return page;
}
const catturaConferme = (page, risposta = true) => page.evaluate((r) => {
  window.__conferme = [];
  window.SN_CONFIRM_UI.confirm = (o) => { window.__conferme.push(`${o.title}\n${o.text}\n${o.okLabel}|${o.altroLabel || ''}`); return Promise.resolve(window.__conferme.length === 1 ? r : false); };
}, risposta);

test('CSV: punto e virgola con BOM, Firefox, Bitwarden, file sbagliato, vuoto; tremila voci', async ({ app, openTab }) => {
  test.setTimeout(150000);
  await riempi(app);
  const cartella = cartellaTemporanea('csv-g10-');
  const casi = {
    'excel.csv': '\ufeffname;url;username;password;note\r\nuno;https://uno.example/;anna;"A;B";\r\n',
    'firefox.csv': '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated"\n"https://due.example","bea","Due-Due-2","","https://due.example","{x}","1"\n',
    'bitwarden.csv': 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,,login,tre,nota tre,,0,https://tre.example/login,carla,Tre-Tre-3,\n,,note,appunto,ciao,,0,,,,\n',
    'sbagliato.csv': 'data,importo\n2026,12\n', 'vuoto.csv': '',
    'grande.csv': `name,url,username,password,note\n${Array.from({ length: 3000 }, (_, i) => `s${i},https://s${i}.example/,utente${i},Pw-${i}-x,`).join('\n')}\n`,
  };
  const page = await apri(openTab);
  for (const [nome, testo] of Object.entries(casi)) {
    const f = join(cartella, nome); writeFileSync(f, testo);
    await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, f);
    await catturaConferme(page);
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Importa da Chrome' }).click();
    await page.waitForTimeout(nome === 'grande.csv' ? 6000 : 1200);
    console.log(nome, Date.now() - t0, JSON.stringify(await page.evaluate(() => window.__conferme)), '| flash:', await page.locator('#flash').innerText().catch(() => ''), '|', (await salvate(app)).accessi.length);
  }
  const t1 = Date.now();
  const p2 = await apri(openTab);
  console.log('apertura con 3000', Date.now() - t1, await p2.locator('.pw-riga').count());
  const t2 = Date.now();
  await p2.fill('#cerca', 's2999');
  await expect(p2.locator('.pw-riga:visible')).toHaveCount(1);
  console.log('ricerca', Date.now() - t2);
  await p2.fill('#cerca', '');
  await p2.screenshot({ path: 'tests/.shots/g10-tremila.png' });
});

test('stretta e con testo lungo; HTML non diventa markup', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://un-sito-dal-nome-davvero-molto-lungo.sottodominio.esempio-lunghissimo.example', utente: `<b>grassetto</b> ${'lungo '.repeat(40)}`, password: S, note: 'x' }, { origine: 'http://192.168.1.1:8080', utente: '', password: 'admin' }],
    indirizzi: [{ nome: '😀', via: '<script>alert(1)</script>' }], carte: [{ nome: 'Anna', numero: '378282246310005', mese: 1, anno: 2020 }] });
  const page = await apri(openTab);
  await page.screenshot({ path: 'tests/.shots/g10-lunghi.png' });
  expect(await page.locator('.pw-riga b, .pw-riga script').count()).toBe(0);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setMinimumSize(300, 300); w.setSize(520, 700); });
  await page.waitForTimeout(800);
  await page.locator('.pw-riga', { hasText: '192.168' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/g10-stretta.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('chiedendo a Filo: spegne e riaccende, apre la pagina; il modello non ha una strada per i valori', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna-segreta', password: 'gattonero' }] });
  const nomi = await app.evaluate(() => Object.keys(globalThis.SN_ACTION_LEVELS || {}).slice(0, 5));
  console.log('livelli', nomi);
  const r = [];
  for (const [k, v] of [['compilazione_password', 'no'], ['autocompila password', 'spento'], ['compilazione_salva', 'no'], ['compilazione_carte', false]]) {
    r.push([k, await app.evaluate(async (_e, a) => { try { return JSON.stringify(await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: a[0], valore: a[1] }, {})).slice(0, 400); } catch (e) { return String(e); } }, [k, v])]);
  }
  console.log(JSON.stringify(r, null, 1));
  console.log(JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).compilazione)));
});

test('indirizzo riempito da Filo: cosa resta nelle bozze dei moduli e nella chat accanto', async ({ app, openTab, testServer }) => {
  await riempi(app, { indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Segretissima 7', citta: 'Forlì', cap: '47121' }] });
  const page = await testServer.openReady(openTab, '<!doctype html><title>Cassa</title><body style="padding:40px"><form onsubmit="return false"><p><textarea id="v" name="indirizzo" aria-label="Indirizzo" rows="4" cols="50"></textarea></p><p><input id="c" name="citta" aria-label="Città"></p></form>');
  await page.click('#v');
  await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000 }).toBeGreaterThan(0);
  await ferma(app); await tasto(app, 'Down'); await tasto(app, 'Return');
  await expect(page.locator('#v')).toHaveValue(/Segretissima/);
  await page.waitForTimeout(6000);
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  const { readdirSync, readFileSync } = await import('node:fs');
  const con = readdirSync(dati, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).filter((f) => { try { return readFileSync(join(f.parentPath, f.name)).includes('Segretissima'); } catch (_) { return false; } }).map((f) => f.name);
  console.log('file col valore', con);
});

test('interruttore spento mentre una proposta è a schermo; sito escluso non propone di salvare ma riempie', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const page = await testServer.openReady(openTab, '<!doctype html><title>A</title><body style="padding:40px"><form onsubmit="return false"><input id="u" name="username"><input id="p" type="password"></form>');
  await page.click('#u');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await impostazioni(app, { compilazione: { password: false } });
  await page.waitForTimeout(800);
  console.log('ancora a schermo?', await mostrata(app));
  await ferma(app).catch(() => {});
  await tasto(app, 'Down'); await tasto(app, 'Return');
  await page.waitForTimeout(500);
  console.log('valore', await page.inputValue('#u'));
});
