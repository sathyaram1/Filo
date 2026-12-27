import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const S = 'Gatto-Blu-47!';
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
async function scrivi(page, dati) {
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(v); }
}
const domande = async (spia) => (await spia.testi()).filter((t) => /\?$/.test(t));

test('CSV con due righe dello stesso sito e nome, password diverse, su un Filo vuoto', async ({ app, openTab }) => {
  await riempi(app);
  const f = join(cartellaTemporanea('csv-g10-'), 'Password di Chrome.csv');
  writeFileSync(f, 'name,url,username,password,note\nsito,https://sito.example/login,anna,Prima-1,\nsito,https://sito.example/register,anna,Seconda-2,\nsito,https://sito.example/a,bea,Bea-3,\nsito,https://sito.example/b,bea,Bea-3,\n');
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, f);
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.evaluate(() => { window.__c = []; window.SN_CONFIRM_UI.confirm = (o) => { window.__c.push(`${o.title}\n${o.text}\n${o.okLabel}|${o.altroLabel || ''}`); return Promise.resolve(window.__c.length === 1); }; });
  await page.getByRole('button', { name: 'Importa da Chrome' }).click();
  await page.waitForTimeout(1500);
  console.log(JSON.stringify(await page.evaluate(() => window.__c)), '| flash', await page.locator('#flash').innerText());
  const d = await salvate(app);
  console.log(JSON.stringify([d.accessi.map((x) => [x.utente, x.password]), d.cestino.length]));
});

const CASI = {
  'nome già scritto dal sito': '<input id="u" name="username" value="anna@esempio.it"><input id="p" type="password">',
  'nome in sola lettura': '<input id="u" type="email" name="email" value="anna@esempio.it" readonly><input id="p" type="password">',
  'nome spento': '<input id="u" type="email" name="email" value="anna@esempio.it" disabled><input id="p" type="password">',
  'nome nascosto per i gestori': '<input id="u" type="text" name="username" autocomplete="username" value="anna@esempio.it" style="display:none"><p>anna@esempio.it</p><input id="p" type="password">',
};
for (const [nome, campi] of Object.entries(CASI)) {
  test(`si scrive solo la password: ${nome}`, async ({ app, avvisi, openTab, testServer }) => {
    await riempi(app);
    const spia = await spiaAvvisiDellaBarra(app);
    const poi = testServer.html(dentro);
    const page = await testServer.openReady(openTab, `<!doctype html><title>A</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false">${campi}<button id="b">Entra</button></form>`);
    await scrivi(page, { p: S });
    await page.click('#b');
    await expect.poll(async () => (await domande(spia)).length, { timeout: 15000 }).toBe(1);
    console.log(nome, await domande(spia));
  });
}

test('dopo aver scelto il nome sbagliato si corregge: si sceglie un’altra voce e la password segue', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: 'Di-Anna-1' }, { origine: testServer.origin, utente: 'bruno', password: 'Di-Bruno-2' }] });
  const page = await testServer.openReady(openTab, '<!doctype html><title>A</title><body style="padding:40px"><form onsubmit="return false"><input id="u" name="username"><input id="p" type="password"></form>');
  const scegli = async (id, chi) => {
    await page.click('body', { position: { x: 5, y: 5 } });
    await page.click(`#${id}`);
    await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000 }).toBeGreaterThan(0);
    const r = await righe(app);
    await ferma(app);
    for (let i = 0; i <= r.testi.indexOf(chi); i++) { await tasto(app, 'Down'); await page.waitForTimeout(80); }
    await tasto(app, 'Return');
    await page.waitForTimeout(700);
  };
  await scegli('u', 'anna');
  await tasto(app, 'Return');
  await page.waitForTimeout(500);
  console.log('1', await page.inputValue('#u'), await page.inputValue('#p'));
  await page.click('body', { position: { x: 5, y: 5 } });
  await page.click('#u');
  await page.waitForTimeout(1200);
  console.log('campo pieno, clic: proposta', JSON.stringify(await righe(app)));
  await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Delete');
  await page.waitForTimeout(1000);
  console.log('svuotato: proposta', JSON.stringify(await righe(app)));
  await scegli('u', 'bruno');
  console.log('2', await page.inputValue('#u'), await page.inputValue('#p'), JSON.stringify(await righe(app)));
});

test('un modulo dentro un iframe senza origine e uno srcdoc', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const M = '<form><input id=u name=username><input id=p type=password></form>';
  const page = await testServer.openReady(openTab, `<!doctype html><title>A</title><body style="padding:40px"><iframe id="s" sandbox="allow-scripts allow-forms" srcdoc="${M}"></iframe><iframe id="d" srcdoc="${M}"></iframe>`);
  await page.frameLocator('#s').locator('#p').click();
  await page.waitForTimeout(1500);
  console.log('sandbox:', JSON.stringify(await righe(app)));
  await page.frameLocator('#d').locator('#p').click();
  await page.waitForTimeout(1500);
  console.log('srcdoc:', JSON.stringify(await righe(app)));
});
