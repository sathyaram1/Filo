import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, righe, tasto } from '../../helpers/cassaforte.mjs';

test.setTimeout(120000);
test('cosa legge la chat dopo', async ({ app, openTab, testServer }) => {
  await riempi(app, {
    accessi: [{ origine: testServer.origin, utente: 'RSSNNA80A41H501X', password: 'gattone' }],
    indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Segreta 7', citta: 'Forlì', cap: '47121', telefono: '3331234567' }],
    carte: [{ nome: 'Intestataria Rara', numero: '4111111111111111', mese: 7, anno: 2031 }],
  });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Cassa</title><body style="padding:20px"><form onsubmit="return false">
    <p><input id="v" name="street" placeholder="Via"></p><p><input id="z" name="zip" placeholder="CAP"></p><p><input id="t" name="city" placeholder="Città"></p><p><input id="h" autocomplete="tel" placeholder="Telefono"></p></form>
    <form onsubmit="return false"><p><input id="k" autocomplete="cc-number"></p><p><input id="i" name="intestatario" placeholder="Intestatario"></p><p><input id="e" name="exp" placeholder="MM/AA" autocomplete="cc-exp" maxlength="5"></p></form>
    <form onsubmit="return false"><p><input id="p" type="password" placeholder="Segreto"><button type="button" onclick="p.type='text'">occhio</button></p></form>`);
  for (const id of ['v', 'z', 't', 'h', 'k', 'i', 'e', 'p']) {
    await page.click('body', { position: { x: 5, y: 5 } });
    await page.click(`#${id}`);
    await expect.poll(async () => (await righe(app))?.testi?.length, { timeout: 8000, message: id }).toBeTruthy();
    await page.waitForTimeout(500);
    await tasto(app, 'Down'); await page.waitForTimeout(150); await tasto(app, 'Return'); await page.waitForTimeout(500);
  }
  await page.getByText('occhio').click();
  const r = await app.evaluate(async ({ webContents }) => {
    const M = process.getBuiltinModule('module');
    const m = M._cache[Object.keys(M._cache).find((x) => /services[\\/]motorePagina\.js$/.test(x))]?.exports || process.mainModule.require('./services/motorePagina');
    const wc = webContents.getAllWebContents().find((w) => /^http:/.test(w.getURL()));
    return m.leggi(wc);
  });
  console.log('LEGGE', JSON.stringify(r).slice(0, 3000));
});
