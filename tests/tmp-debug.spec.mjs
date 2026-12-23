import { test } from './fixtures/electron.mjs';
import { menuAperto } from './helpers/barra.mjs';
import { batti, CTRL_L, paginaBarraIndirizzo, statoBarraIndirizzo as stato, tastieraAllaPagina } from './helpers/barraIndirizzo.mjs';

const dormi = (ms) => new Promise((r) => setTimeout(r, ms));
const con = async (nome, p) => { const r = await Promise.race([p.catch((e) => `ERR ${e}`), dormi(5000).then(() => 'APPESO')]); console.log(nome, String(r).slice(0, 1500)); return r; };
test('debug', async ({ app, openTab, testServer }) => {
  await openTab(testServer.html('<h1>x</h1>'));
  if (process.env.ASPETTA) await dormi(1500);
  await con('niente', app.evaluate(() => 1));
  await con('fuoco',tastieraAllaPagina(app));
  await con('patch', app.evaluate(({ BrowserWindow }) => {
    const b = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.barraIndirizzo;
    globalThis.__k = [];
    const o = b._tasto;
    b._tasto = function (e, i) { globalThis.__k.push([i.type, i.key, i.code, !!b.trattenuti]); return o.call(b, e, i); };
    let n = 0;
    setInterval(() => { if (n++ < 40) console.error('KK battito', n, !!b.aperta, b.pronta, !!b.tema, b.trattenuti && b.trattenuti.length); }, 50);
    for (const m of ['_rilascia', '_fuoco', '_perso', 'apri', 'chiudi', '_invia', 'posa', 'aggiorna']) {
      const f = b[m]; let c = 0;
      b[m] = function (...a) { if (m === '_rilascia') { console.error('KK', JSON.stringify(b.trattenuti)); const wc = b.vista.webContents; const s = wc.sendInputEvent.bind(wc); wc.sendInputEvent = (e) => { console.error('KK invio', JSON.stringify(e)); s(e); }; } if (c++ < 30) console.error('KK >', m); const r = f.apply(b, a); if (c < 30) console.error('KK <', m); return r; };
    }
    const v = b._vai;
    b._vai = function (t) { globalThis.__k.push(['VAI', t]); console.error('KK', JSON.stringify(globalThis.__k)); const r = v.call(b, t); console.error('KK dopo'); setTimeout(() => console.error('KK vivo'), 300); return r; };
  }));
  await con('batti', batti(app, [CTRL_L, ...'127.0.0.1:80/1', 'Return']));
  await dormi(2500);
  console.log(JSON.stringify(await con('k', app.evaluate(() => JSON.stringify(globalThis.__k)))));
  console.log(JSON.stringify(await con('stato', stato(app))));
  const barra = await paginaBarraIndirizzo(app);
  await tastieraAllaPagina(app);
  await batti(app, [CTRL_L]);
  await dormi(500);
  await barra.locator('#indirizzo').click({ button: 'right', position: { x: 60, y: 20 } });
  const menu = await menuAperto(app);
  await menu.locator('[data-v="@action:barra-indirizzo:copy"]').click();
  await dormi(1000);
  console.log(JSON.stringify(await app.evaluate(({ BrowserWindow, webContents }) => ({
    fin: BrowserWindow.getAllWindows().map((w) => [w.isFocused(), w.isVisible(), w.webContents.getURL().slice(0, 40)]),
    col: String(webContents.getFocusedWebContents()?.getURL()).slice(0, 60),
    menu: BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.barraIndirizzo.menu,
  }))));
});
