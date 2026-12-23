import { test } from './fixtures/electron.mjs';
import { riempi } from './helpers/cassaforte.mjs';

test('debug', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: 'Gatto-Blu-47!' }] });
  app.process().stdout.on('data', (d) => console.log('OUT', String(d).slice(0, 400)));
  app.process().stderr.on('data', (d) => console.log('ERR', String(d).slice(0, 400)));
  const page = await testServer.openReady(openTab, '<title>Accedi</title><body style="padding:40px"><form><input id="u" name="username"><input id="p" name="password" type="password"></form>');
  page.on('console', (m) => console.log('PAG', m.text()));
  await page.click('#u');
  await page.waitForTimeout(2000);
  const r = await app.evaluate(({ BrowserWindow }) => {
    const p = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.propostaEmail;
    const c = p.c;
    const M = process.getBuiltinModule('module');
    const R = M._cache[Object.keys(M._cache).find((x) => /proposteCredenziali\.js$/.test(x))].exports;
    return { c: c && { righe: c.righe, tipo: c.tipo, origine: c.origine, amm: R.origineAmmessa(c.frame), chiusa: c.chiusa, w: c.w }, area: c && p.area(c.wc), giro: p.giro, mis: p.misurato, pronta: p.pronta };
  });
  console.log(JSON.stringify(r));
});
