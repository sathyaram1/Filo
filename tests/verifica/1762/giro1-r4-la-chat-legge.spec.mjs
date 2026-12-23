// Giro 1, rilievo 4: quello che Filo ha riempito torna al modello quando la chat guarda la scheda.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, righe, tasto } from '../../helpers/cassaforte.mjs';

test.setTimeout(120000);

async function letta(app) {
  return JSON.stringify(await app.evaluate(async ({ webContents }) => {
    const M = process.getBuiltinModule('module');
    const m = M._cache[Object.keys(M._cache).find((x) => /services[\\/]motorePagina\.js$/.test(x))]?.exports || process.mainModule.require('./services/motorePagina');
    return m.leggi(webContents.getAllWebContents().find((w) => /^http:/.test(w.getURL())));
  }));
}
async function scegli(app, page, id) {
  await page.click('body', { position: { x: 5, y: 5 } });
  await page.click(id);
  await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000, message: id }).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  await tasto(app, 'Down'); await page.waitForTimeout(150); await tasto(app, 'Return');
  await expect(page.locator(id)).not.toHaveValue('');
}

test('r4 un indirizzo e un intestatario riempiti da Filo non arrivano al modello', async ({ app, openTab, testServer }) => {
  await riempi(app, {
    indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Segreta 7', citta: 'Forlì', cap: '47121', telefono: '3331234567' }],
    carte: [{ nome: 'Intestataria Rara', numero: '4111111111111111', mese: 7, anno: 2031 }],
  });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Cassa</title><body style="padding:20px"><form onsubmit="return false">
    <p><input id="v" name="street" placeholder="Via"></p><p><input id="z" name="zip" placeholder="CAP"></p><p><input id="t" name="city" placeholder="Città"></p><p><input id="h" autocomplete="tel" placeholder="Telefono"></p></form>
    <form onsubmit="return false"><p><input id="k" autocomplete="cc-number"></p><p><input id="i" name="intestatario" placeholder="Intestatario"></p></form>`);
  for (const id of ['#v', '#z', '#h', '#k', '#i']) await scegli(app, page, id);
  const t = await letta(app);
  expect(t).toContain('Telefono'); // la lettura c'è stata
  for (const v of ['Via Segreta 7', '3331234567', '4111111111111111', 'Intestataria Rara']) expect.soft(t, v).not.toContain(v);
});

test('r4 una password riempita da Filo resta riservata anche se il sito la rende visibile', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: 'gattone' }] });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Entra</title><body style="padding:20px"><form onsubmit="return false">
    <p><input id="p" type="password" placeholder="Segreto"><button type="button" id="o" onclick="p.type='text'">occhio</button></p></form>`);
  await scegli(app, page, '#p');
  await page.click('#o');
  const t = await letta(app);
  expect(t).toContain('occhio');
  expect(t).not.toContain('gattone');
});
