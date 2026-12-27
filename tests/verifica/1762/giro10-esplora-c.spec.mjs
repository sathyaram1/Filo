import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto, impostazioni, vistaProposta } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const S = 'Gatto-Blu-47!';
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
async function scrivi(page, dati) {
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(v); }
}
const nomi = async (app) => (await salvate(app)).accessi.map((x) => [x.utente, x.password]).sort();
const quanteRighe = async (app) => (await righe(app))?.testi || [];

test('ripristino dal link nella posta: nuova password e conferma, senza dire di chi', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const spia = await spiaAvvisiDellaBarra(app);
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, `<!doctype html><title>Nuova password</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false"><p><label>Nuova password <input id="p" type="password" name="new_password"></label></p><p><label>Conferma nuova password <input id="q" type="password" name="confirm"></label></p><button id="b">Salva</button></form>`);
  await scrivi(page, { p: 'Nuova-Di-Zecca-1', q: 'Nuova-Di-Zecca-1' });
  await page.click('#b');
  const v = await avvisi();
  await expect.poll(async () => (await spia.testi()).length, { timeout: 15000 }).toBeGreaterThan(0);
  console.log('ripristino:', await spia.testi());
  await v.getByRole('button', { name: /^(Salva|Aggiorna)$/ }).first().click();
  await v.waitForTimeout(800);
  console.log('voci dopo:', JSON.stringify(await nomi(app)));
  const dopo = await testServer.openReady(openTab, '<!doctype html><title>A</title><body style="padding:40px"><form onsubmit="return false"><input id="u" name="username"><input id="p" type="password"></form>');
  await dopo.click('#u');
  await dopo.waitForTimeout(1500);
  console.log('proposta utente:', JSON.stringify(await righe(app)));
  await dopo.click('#p');
  await dopo.waitForTimeout(1500);
  console.log('proposta password:', JSON.stringify(await righe(app)));
});

for (const et of ['Password', 'Conferma la tua password', 'Confirm your password', 'Confirm password']) {
  test(`pagina che richiede la password: «${et}»`, async ({ app, openTab, testServer }) => {
    await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
    const page = await testServer.openReady(openTab, `<!doctype html><title>Conferma</title><body style="padding:40px"><h1>Conferma che sei tu</h1><form onsubmit="return false"><p><label>${et} <input id="p" type="password" name="pw"></label></p><button>Continua</button></form>`);
    await page.click('#p');
    await page.waitForTimeout(1800);
    console.log(et, JSON.stringify(await quanteRighe(app)));
    await page.keyboard.press('Escape');
    await page.click('#p', { button: 'right' });
    await expect(menuDi(page).primaVoce).toBeVisible();
    console.log(et, 'menu', JSON.stringify((await menuDi(page).nomi()).filter((n) => /Inserisci|password/i.test(n))));
  });
}

test('cosa resta della domanda nel racconto e sul disco; bozze con un indirizzo riempito', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app, { indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Segretissima 7', citta: 'Forlì', cap: '47121' }] });
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false"><input id="u" name="username"><input id="p" type="password"><button id="b">Entra</button></form>`);
  await scrivi(page, { u: 'RSSNNA80A41D704X', p: S });
  await page.click('#b');
  await expect((await avvisi()).getByRole('button', { name: 'Salva', exact: true })).toBeVisible({ timeout: 20000 });
  const acc = await app.evaluate(() => globalThis.SN_IL_FILO.accaduti({}));
  console.log('accaduti', JSON.stringify(acc.slice(-3)));
  const due = await testServer.openReady(openTab, '<!doctype html><title>Cassa</title><body style="padding:40px"><form onsubmit="return false"><p><textarea id="v" name="indirizzo" aria-label="Indirizzo" rows="4" cols="50"></textarea></p><p><input id="c" name="citta" aria-label="Città"></p><p><input id="z" name="cap" aria-label="CAP"></p></form>');
  await due.click('#v');
  const t0 = Date.now();
  await expect.poll(() => quanteRighe(app).then((l) => l.length), { timeout: 8000, intervals: [20] }).toBeGreaterThan(0);
  console.log('ms alla proposta', Date.now() - t0);
  await ferma(app); await tasto(app, 'Down');
  await due.screenshot({ path: 'tests/.shots/g10-indirizzo.png' });
  await (await vistaProposta(app)).screenshot({ path: 'tests/.shots/g10-proposta.png' });
  await tasto(app, 'Return');
  await expect(due.locator('#v')).toHaveValue(/Segretissima/);
  await due.waitForTimeout(7000);
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  for (const x of ['Segretissima', 'RSSNNA80A41D704X', S]) {
    console.log(x, 'su disco:', readdirSync(dati, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== 'cassaforte.bin').filter((f) => { try { return readFileSync(join(f.parentPath, f.name)).includes(x); } catch (_) { return false; } }).map((f) => f.name));
  }
  // annulla
  await due.click('#v');
  await due.keyboard.press('ControlOrMeta+z');
  console.log('dopo Ctrl+Z:', JSON.stringify(await due.inputValue('#v')));
});

test('cancella tutti i dati di Filo toglie anche la cassaforte', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }] });
  const page = await openTab('filo://security/security.html');
  await page.waitForTimeout(1500);
  console.log('testo sicurezza', (await page.locator('body').innerText()).split('\n').filter((r) => /cancell|esport|password/i.test(r)).slice(0, 12));
});

test('preferenze e tema scuro', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: S }, { origine: 'https://www.posta.example', utente: 'anna@posta.example', password: 'x-9' }], carte: [{ nome: 'Anna Rossi', numero: '4111111111111111', mese: 7, anno: 2031 }] });
  await impostazioni(app, { theme: 'dark' });
  const pref = await openTab('filo://preferences/preferences.html#sec-compilazione');
  await pref.locator('#sec-compilazione').scrollIntoViewIfNeeded();
  await pref.waitForTimeout(600);
  await pref.screenshot({ path: 'tests/.shots/g10-pref-scure.png' });
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.locator('.pw-riga', { hasText: 'banca' }).click();
  await page.getByTitle('Mostra').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/g10-pagina-scura.png' });
});
