// Giro 10 di #1762: la password salvata resta senza nome utente anche quando si può sapere di chi è, la pagina che la
// richiede non la propone, e cambiando nome utente resta quella di un altro.
import { test, expect } from '../../fixtures/electron.mjs';
import { ferma, riempi, righe, salvate, tasto } from '../../helpers/cassaforte.mjs';

const S = 'Gatto-Blu-47!';
const NUOVA = ['Nuova', 'Di', 'Zecca', '1'].join('-');
const dentro = '<!doctype html><title>Dentro</title><body><h1>Ciao</h1></body>';
const modulo = (campi, invio = 'return false') => `<!doctype html><title>Accedi</title><body style="padding:40px"><form onsubmit="${invio}">${campi}<button id="b">Continua</button></form></body>`;
async function scrivi(page, dati) {
  for (const [id, v] of Object.entries(dati)) { await page.click(`#${id}`); await page.keyboard.type(v); }
}
const nomi = async (app) => (await salvate(app)).accessi.map((x) => [x.utente, x.password]).sort();
const siSalva = async (avvisi) => {
  const si = (await avvisi()).getByRole('button', { name: /^(Salva|Aggiorna)$/ });
  await si.first().click({ timeout: 20000 });
  await expect(si).toHaveCount(0);
};

test('r2 password rifatta dal link della posta: si aggiorna l’unica voce del sito, non ne nasce una senza nome', async ({ app, avvisi, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  const poi = testServer.html(dentro);
  const page = await testServer.openReady(openTab, modulo('<p><label>Nuova password <input id="p" type="password" name="new_password"></label></p><p><label>Conferma nuova password <input id="q" type="password" name="confirm"></label></p>', `location.href='${poi}';return false`));
  await scrivi(page, { p: NUOVA, q: NUOVA });
  await page.click('#b');
  await siSalva(avvisi);
  await expect.poll(() => nomi(app)).toEqual([['anna', NUOVA]]);
});

for (const come of ['readonly', 'disabled']) {
  test(`r2 col nome utente mostrato ma non modificabile (${come}) la password si salva col suo nome`, async ({ app, avvisi, openTab, testServer }) => {
    await riempi(app, {});
    const poi = testServer.html(dentro);
    const page = await testServer.openReady(openTab, modulo(`<p><label>Email <input id="u" type="email" name="email" value="anna@esempio.it" ${come}></label></p><p><label>Password <input id="p" type="password"></label></p>`, `location.href='${poi}';return false`));
    await scrivi(page, { p: S });
    await page.click('#b');
    await siSalva(avvisi);
    await expect.poll(() => nomi(app)).toEqual([['anna@esempio.it', S]]);
  });
}

test('r3 una pagina che chiede di confermare la propria password la propone', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: S }] });
  for (const et of ['Conferma la tua password', 'Confirm your password', 'Confirm password']) {
    const page = await testServer.openReady(openTab, modulo(`<h1>Prima di continuare, conferma che sei tu</h1><p><label>${et} <input id="p" type="password" name="pw"></label></p>`));
    await page.click('#p');
    await expect.poll(async () => (await righe(app))?.testi || [], { timeout: 6000, message: et }).toEqual(['anna']);
  }
});

test('r4 cambiato il nome utente con un’altra voce, la password di prima non resta lì muta', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: 'Di-Anna-1' }, { origine: testServer.origin, utente: 'bruno', password: 'Di-Bruno-2' }] });
  const page = await testServer.openReady(openTab, modulo('<p><input id="u" name="username"></p><p><input id="p" type="password"></p>'));
  const scegli = async (chi) => {
    await page.click('body', { position: { x: 5, y: 5 } });
    await page.click('#u');
    await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000 }).toBeGreaterThan(0);
    const posto = (await righe(app)).testi.indexOf(chi);
    await ferma(app);
    for (let i = 0; i <= posto; i++) { await tasto(app, 'Down'); await expect.poll(async () => (await righe(app))?.evidenziata).toBe(i); }
    await tasto(app, 'Return');
    await expect(page.locator('#u')).toHaveValue(chi);
  };
  await scegli('anna');
  await expect.poll(async () => (await righe(app))?.evidenziata, { timeout: 8000 }).toBe(0);
  await tasto(app, 'Return');
  await expect(page.locator('#p')).toHaveValue('Di-Anna-1');
  await page.click('#u');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await scegli('bruno');
  // O la password segue la voce scelta, o Filo la propone lì accanto.
  await expect.poll(async () => (await page.inputValue('#p')) === 'Di-Bruno-2' || ((await righe(app))?.testi || []).includes('bruno'), { timeout: 6000 }).toBe(true);
});
