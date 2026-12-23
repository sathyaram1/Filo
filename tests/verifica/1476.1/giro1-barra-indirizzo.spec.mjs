// #1476.1, verifica giro 1 — la richiesta dell'owner coi passi dell'utente, e quello che non si deve perdere.

import { test, expect } from '../../fixtures/electron.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';
import { batti, CTRL_C, CTRL_L, paginaBarraIndirizzo, statoBarraIndirizzo as stato, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';

const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const svuota = (app) => app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
const PAGINA = '<title>SITO</title><style>body{margin:0;background:#9cc}</style><h1 id="ok">Testo della pagina</h1><p style="height:3000px">lunga</p>';
const aperta = (app) => expect.poll(() => stato(app).then((s) => s.pronta && s.visibile), { timeout: 10_000 }).toBe(true);
const chiusa = (app) => expect.poll(() => stato(app).then((s) => [s.aperta, s.visibile])).toEqual([false, false]);

test('la barra compare sopra la pagina scorsa a metà, che resta dov\'è, e Ctrl+C copia', async ({ app, openTab, testServer }, info) => {
  const url = `${testServer.html(PAGINA)}?q=citt%C3%A0&x=<b>#f`;
  const page = await openTab(url);
  await page.waitForSelector('#ok');
  await page.evaluate(() => scrollTo(0, 700));
  const misura = () => page.evaluate(() => [scrollY, innerWidth, innerHeight, document.querySelector('p').getBoundingClientRect().top]);
  await svuota(app);
  await tastieraAllaPagina(app);
  const prima = await misura();
  await batti(app, [CTRL_L]);
  await aperta(app);
  await batti(app, [CTRL_C]);
  await expect.poll(() => appunti(app)).toBe(page.url());
  expect(await misura()).toEqual(prima);
  const barra = await paginaBarraIndirizzo(app);
  await barra.waitForTimeout(400);
  await barra.screenshot({ path: info.outputPath('barra.png') });
  await batti(app, ['Escape']);
  await chiusa(app);
  expect(await misura()).toEqual(prima);
});

test('in incognito la barra copia l\'indirizzo della finestra incognita', async ({ app, testServer }) => {
  const url = testServer.html(PAGINA);
  await app.evaluate(({ Menu }) => {
    const cerca = (voci) => voci.flatMap((v) => (v.submenu ? cerca(v.submenu.items) : [v]));
    cerca(Menu.getApplicationMenu().items).find((v) => /incognit/i.test(v.label)).click();
  });
  const inc = (fn, arg) => app.evaluate(({ BrowserWindow, webContents }, [corpo, a]) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && x._filoIncognito);
    return w ? new Function('w', 'webContents', 'a', corpo)(w, webContents, a) : null;
  }, [fn, arg]);
  await expect.poll(() => inc('return w._filoTabs.tabs.length')).toBeGreaterThan(0);
  await inc('w._filoTabs.openTab(a); w.focus();', url);
  await expect.poll(() => inc('const t=w._filoTabs.tabs.find((x)=>x.id===w._filoTabs.activeId); return !t.loading && t.url'), { timeout: 15_000 }).toBe(url);
  await inc('w.focus(); w._filoTabs.tabs.find((x)=>x.id===w._filoTabs.activeId).view.webContents.focus();');
  await svuota(app);
  await batti(app, [CTRL_L, CTRL_C]);
  await expect.poll(() => appunti(app), { timeout: 10_000 }).toBe(url);
});

test('un javascript: o un data: scritto nella barra non gira nella pagina sotto', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA));
  await page.waitForSelector('#ok');
  for (const t of ['javascript:document.title="PRESA"', 'data:text/html,<title>PRESA</title>']) {
    await tastieraAllaPagina(app);
    await batti(app, [CTRL_L]);
    await aperta(app);
    await (await paginaBarraIndirizzo(app)).locator('#indirizzo').fill(t);
    await batti(app, ['Return']);
    await chiusa(app);
    await page.waitForTimeout(800);
    expect(await page.title()).toBe('SITO');
    expect((await stato(app)).url).toBe(page.url());
  }
});

test('la bozza della home dopo un indirizzo aperto dalla barra: tornando indietro si ritrova', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const altro = testServer.html('<title>ALTRO</title><h1>altro</h1>');
  let id = null;
  await expect.poll(async () => (id = await app.evaluate(({ BrowserWindow }) => {
    const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    const a = t.tabs.find((x) => x.id === t.activeId);
    return a && String(a.url).startsWith('filo://newtab/') && !a.loading ? a.id : null;
  })), { timeout: 15_000 }).not.toBe(null);
  const home = async () => {
    let p = null;
    await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().startsWith('filo://newtab/'))), { timeout: 10_000 }).toBe(true);
    return p;
  };
  const h = await home();
  await tastieraAllaPagina(app);
  await h.locator('#input').click();
  await batti(app, [...'una domanda lunga che sto ancora scrivendo']);
  await expect(h.locator('#input')).toHaveValue('una domanda lunga che sto ancora scrivendo');
  await h.waitForTimeout(1500);
  const prima = await stato(app);
  await batti(app, [CTRL_L]);
  await aperta(app);
  await batti(app, [...altro, 'Return']);
  await expect.poll(() => stato(app).then((s) => s.url), { timeout: 15_000 }).toBe(altro);
  const dopo = await stato(app);
  console.log('SCHEDE', JSON.stringify(prima.schede), JSON.stringify(dopo.schede));
  if (dopo.schede.length > prima.schede.length) return;
  await app.evaluate(({ BrowserWindow }) => { const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs; t.navigaCronologia('indietro', t.activeId); });
  await expect.poll(() => stato(app).then((s) => s.url), { timeout: 15_000 }).toMatch(/^filo:\/\/newtab/);
  const h2 = await home();
  await h2.waitForTimeout(1500);
  await expect(h2.locator('#input')).toHaveValue('una domanda lunga che sto ancora scrivendo');
});
