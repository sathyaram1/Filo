// Giro 10 di #1762: chi sei e dove abiti, letti dalla domanda di salvare, non devono arrivare al modello della chat né
// restare in chiaro nel registro delle cose successe.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';

const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
async function scrivi(page, dati) {
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.type(v); }
}

const CASI = {
  'nome utente': {
    campi: '<p><label>Codice fiscale <input id="u" name="cf"></label></p><p><label>Password <input id="p" type="password"></label></p>',
    dati: { u: 'RSSNNA80A41D704X', p: 'Gatto-Blu-47!' }, mai: ['RSSNNA80A41D704X', 'Gatto-Blu-47!'],
  },
  indirizzo: {
    campi: '<p><label>Nome <input id="n" name="nome"></label></p><p><label>Cognome <input id="g" name="cognome"></label></p><p><label>Indirizzo <input id="v" name="indirizzo"></label></p><p><label>CAP <input id="z" name="cap"></label></p><p><label>Città <input id="c" name="citta"></label></p>',
    dati: { n: 'Anna', g: 'Rossi', v: 'Via Segretissima 7', z: '47121', c: 'Forlì' }, mai: ['Via Segretissima 7'],
  },
  carta: {
    campi: '<p><input id="k" autocomplete="cc-number"></p><p><input id="e" autocomplete="cc-exp" placeholder="MM/AA"></p>',
    dati: { k: '4111111111111111', e: '07/31' }, mai: ['•••• 1111', '4111111111111111'],
  },
};

for (const [nome, c] of Object.entries(CASI)) {
  test(`r1 dopo la domanda di salvare la chat non riceve i dati: ${nome}`, async ({ app, avvisi, openTab, testServer }) => {
    await riempi(app, {});
    const poi = testServer.html(dentro);
    const page = await testServer.openReady(openTab, `<!doctype html><title>Modulo</title><body style="padding:40px"><form onsubmit="location.href='${poi}';return false">${c.campi}<button id="b">Continua</button></form>`);
    await scrivi(page, c.dati);
    await page.click('#b');
    await expect((await avvisi()).getByRole('button', { name: 'Salva', exact: true })).toBeVisible({ timeout: 20000 });
    await openTab('filo://newtab/');
    const h = await home(app);
    await modelloFinto(app, [{ text: 'Ciao.' }]);
    await chiedi(h, 'che cosa è successo poco fa?');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20000 }).toBeGreaterThan(0);
    const tutto = JSON.stringify(await chiamateAlModello(app));
    const i = tutto.search(/Salvo |salvare/);
    console.log(nome, '→', tutto.slice(Math.max(0, tutto.indexOf('avviso di Filo') - 100), tutto.indexOf('avviso di Filo') + 300), i);
    for (const x of c.mai) expect.soft(tutto.includes(x), `al modello: ${x}`).toBe(false);
    const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
    const file = (x) => readdirSync(dati, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== 'cassaforte.bin')
      .filter((f) => { try { return readFileSync(join(f.parentPath, f.name)).includes(x); } catch (_) { return false; } }).map((f) => f.name);
    for (const x of c.mai) expect.soft(file(x), `sul disco in chiaro: ${x}`).toEqual([]);
  });
}
