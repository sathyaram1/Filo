import { test, expect } from './fixtures/electron.mjs';
import { ferma, riempi, righe, tasto } from './helpers/cassaforte.mjs';

const NOMI = '<p><label>Nome <input id="n" name="nome"></label></p><p><label>Cognome <input id="g" name="cognome"></label></p><p><label>Indirizzo <input id="v" name="indirizzo"></label></p><p><label>CAP <input id="z" name="cap"></label></p>';
test('traccia', async ({ app, openTab, testServer }) => {
  await riempi(app, { indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', provincia: 'FC', paese: 'Italia' }] });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Cassa</title><body style="padding:20px"><form>${NOMI}</form>`);
  await app.evaluate(({ BrowserWindow }) => {
    const p = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.propostaEmail;
    globalThis.__t = [];
    const t0 = Date.now();
    for (const k of ['campo', 'via', 'tasto', '_mostra', '_arma', '_nascondi', '_finestraSpostata', '_scegli', 'fine']) {
      const f = p[k].bind(p);
      p[k] = (...a) => {
        const r0 = p.c && `${p.c.evidenziata}/${p.c.scia}/${p._armata()}`;
        const r = f(...a);
        const arg = k === 'campo' ? JSON.stringify(a[2]) : k === 'tasto' ? JSON.stringify(a[1]) : k === 'via' ? 'via' : JSON.stringify(a);
        globalThis.__t.push(`${Date.now() - t0} ${k} ${arg} ${r0} -> ${p.c && `${p.c.evidenziata}/${p.c.scia}`} ${r}`);
        return r;
      };
    }
  });
  await page.click('#n');
  await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 4000 }).toBeGreaterThan(0).catch(() => console.log('MAI'));
  await ferma(app).catch(() => {});
  await tasto(app, 'Down');
  await page.waitForTimeout(800);
  await tasto(app, 'Return');
  await page.waitForTimeout(800);
  console.log((await app.evaluate(() => globalThis.__t)).join('\n'));
});
