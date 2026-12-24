// #2557 — ciò che la guardia degli appunti non deve perdere, raddoppiare o attribuire al posto sbagliato; e una copia fatta
// in incognito, che resta in memoria. Gli appunti qui li scrive Electron senza passare da Filo, come un altro programma.
// La regola: src/main/services/guardiaAppunti.js (unit: tests/unit/guardiaAppunti.test.mjs).

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi, stratoConMenu } from './helpers/menuContestuale.mjs';
import { htmlNegliAppunti } from './helpers/cronologiaAppunti.mjs';
import { newtabPage, configureModel, copione, ripristina } from './helpers/copione.mjs';
import { clickConfirm } from './helpers/confirm.mjs';

const daFuori = (app, testo) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
const PAGINA = '<!doctype html><html><body style="padding:40px"><p id="p">una frase del sito</p><input id="campo" style="width:420px"></body></html>';
const righe = (pagina) => pagina.locator('#sec-clip-list .sn-clip-item');
const cronologia = (app) => app.evaluate(async () => (await globalThis.__filoAppunti.leggi()).map((v) => ({ ...v, dataUrl: undefined })));
// Nel contenitore nessuna finestra ha il fuoco del sistema: quella chiesta è davanti, come mentre si usa.
const colFuoco = (app, incognito) => app.evaluate(({ app: a, BrowserWindow }, inc) => {
  const lei = () => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !!x._filoIncognito === inc) || null;
  BrowserWindow.getFocusedWindow = lei;
  a.emit('browser-window-focus', {}, lei());
}, incognito);

test('con uno screenshot 4K negli appunti, due copie di testo fatte a tre secondi l\'una dall\'altra entrano tutte e due', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const pagina = await openTab('filo://security/');
  await app.evaluate(async ({ nativeImage, clipboard, ClipboardItem }) => {
    const b = Buffer.alloc(3840 * 2160 * 4);
    for (let i = 0; i < b.length; i++) b[i] = (i * 7919 + (i >> 9)) & 255;
    const png = nativeImage.createFromBitmap(b, { width: 3840, height: 2160 }).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  });
  await expect(righe(pagina)).toHaveCount(1, { timeout: 15_000 });
  await daFuori(app, 'il nome del cliente');
  await pagina.waitForTimeout(3_000);
  await daFuori(app, 'la sua email');
  const lista = pagina.locator('#sec-clip-list');
  await expect(lista).toContainText('la sua email', { timeout: 10_000 });
  await expect(lista).toContainText('il nome del cliente', { timeout: 1_000 });
});

test('una voce rimessa negli appunti da Sicurezza torna con tutte le sue forme e resta una sola, con la sua descrizione e il suo sito', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const pagina = await openTab('filo://security/');
  await app.evaluate(async ({ nativeImage }) => {
    const b = Buffer.alloc(120 * 80 * 4);
    for (let i = 0; i < b.length; i++) b[i] = i % 4 === 3 ? 255 : (i * 3) & 255;
    const dataUrl = nativeImage.createFromBitmap(b, { width: 120, height: 80 }).toDataURL();
    const A = globalThis.__filoAppunti;
    await A.aggiungi({ type: 'text', text: 'vedi il sito', html: 'vedi <a href="https://esempio.test/">il sito</a>' }, { da: 'sito:esempio.test' });
    await A.aggiungi({ type: 'image', dataUrl, description: 'un gatto', html: '<img src="https://esempio.test/gatto.png" alt="un gatto">' }, { da: 'sito:foto.test' });
    await A.aggiungi({ type: 'text', text: 'copiata dopo' }, { da: 'filo' });
  });
  await expect(righe(pagina)).toHaveCount(3);
  const clic = (testo) => righe(pagina).filter({ hasText: testo }).locator('.sn-clip-copy').click();

  await clic('un gatto');
  await expect(pagina.locator('#sec-clip-hint')).toBeVisible();
  await expect.poll(() => app.evaluate(async ({ clipboard }) => [await clipboard.has('image/png'), await clipboard.readText()])).toEqual([true, 'https://esempio.test/gatto.png']);
  // Più di un giro della guardia: se la prendesse per una copia nuova, qui le voci sarebbero due.
  await pagina.waitForTimeout(2_500);
  let voci = await cronologia(app);
  expect(voci.map((v) => [v.type, v.text || v.description, v.da])).toEqual([
    ['image', 'un gatto', 'sito:foto.test'], ['text', 'copiata dopo', 'filo'], ['text', 'vedi il sito', 'sito:esempio.test']]);

  await clic('vedi il sito');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('vedi il sito');
  expect(await htmlNegliAppunti(app)).toContain('<a href="https://esempio.test/">il sito</a>');
  await pagina.waitForTimeout(1_500);
  voci = await cronologia(app);
  expect(voci.map((v) => [v.text || v.description, v.da])).toEqual([['vedi il sito', 'sito:esempio.test'], ['un gatto', 'sito:foto.test'], ['copiata dopo', 'filo']]);
});

test('la stessa immagine copiata di nuovo altrove, dopo altre copie, non diventa una seconda voce', async ({ app, openTab }) => {
  const pagina = await openTab('filo://security/');
  await app.evaluate(async ({ nativeImage, clipboard, ClipboardItem }) => {
    const A = globalThis.__filoAppunti;
    const png = (seme) => {
      const b = Buffer.alloc(120 * 80 * 4);
      for (let i = 0; i < b.length; i++) b[i] = i % 4 === 3 ? 255 : (i * seme) & 255;
      return nativeImage.createFromBitmap(b, { width: 120, height: 80 });
    };
    await A.aggiungi({ type: 'image', dataUrl: png(3).toDataURL(), description: 'un gatto' }, { da: 'sito:foto.test' });
    await A.aggiungi({ type: 'image', dataUrl: png(5).toDataURL(), description: 'un cane' }, { da: 'sito:foto.test' });
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png(3).toPNG()], { type: 'image/png' }) })]);
  });
  await expect.poll(async () => (await cronologia(app)).map((v) => [v.description, v.da])).toEqual([['un gatto', 'programma'], ['un cane', 'sito:foto.test']]);
  await expect(righe(pagina)).toHaveCount(2);
});

test('una copia con Ctrl+C dice il sito da cui viene anche se si cambia, si chiude o si lascia subito la scheda', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const altra = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  const qui = testServer.html(PAGINA);
  let page = await openTab(qui);
  await colFuoco(app, false);
  // `come`: ciò che l'utente fa mentre la copia sta ancora arrivando negli appunti.
  const copiaEVia = (testo, dopo, come) => app.evaluate(async ({ BrowserWindow }, d) => {
    const T = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    const scheda = (u) => T.tabs.find((t) => t.view.webContents.getURL() === u);
    const s = scheda(d.qui);
    if (T.activeId !== s.id) { T.activate(s.id); await new Promise((r) => setTimeout(r, 400)); }
    await s.view.webContents.executeJavaScript(`(() => { const p = document.getElementById('p'); p.textContent = ${JSON.stringify(d.testo)}; getSelection().selectAllChildren(p); })()`);
    s.view.webContents.copy();
    await new Promise((r) => setTimeout(r, d.dopo));
    if (d.come === 'cambia') T.activate(scheda(d.altra).id);
    else if (d.come === 'naviga') s.view.webContents.loadURL(d.altra);
    else T.closeTab(s.id);
  }, { testo, dopo, come, qui, altra: altra.url() });
  const da = async (testo) => {
    await expect.poll(async () => (await cronologia(app)).some((v) => v.text === testo), { timeout: 6_000 }).toBe(true);
    return (await cronologia(app)).find((v) => v.text === testo).da;
  };
  const viste = [];
  for (const [i, dopo] of [0, 20, 150, 300, 500].entries()) {
    await copiaEVia(`frase numero ${i}`, dopo, 'cambia');
    viste.push(await da(`frase numero ${i}`));
  }
  await copiaEVia('e poi via', 100, 'naviga');
  viste.push(await da('e poi via'));
  page = await openTab(qui);
  await page.waitForLoadState('load');
  await copiaEVia('e poi chiusa', 100, 'chiudi');
  viste.push(await da('e poi chiusa'));
  expect(viste).toEqual(Array(7).fill('sito:127.0.0.1'));
});

test('ciò che si copia in una finestra in incognito non arriva alla cronologia normale né sul disco', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const userData = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const pagina = await openTab('filo://security/');
  await shell.evaluate(() => window.filoShell.openIncognito());
  const pronta = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs));
  await expect.poll(pronta, { timeout: 15_000 }).toBe(true);
  const url = testServer.html(PAGINA.replace('una frase del sito', 'SegretoColTasto'));
  await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u); }, url);
  await expect.poll(() => app.windows().some((w) => w.url() === url), { timeout: 15_000 }).toBe(true);
  const page = app.windows().find((w) => w.url() === url);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await colFuoco(app, true);
  const inIncognito = () => app.evaluate(async () => {
    const rq = process.mainModule.require;
    const S = rq(rq('node:path').join(rq('electron').app.getAppPath(), 'src', 'main', 'shim', 'storage.js'));
    return (await S.runIncognito(() => globalThis.__filoAppunti.leggi())).map((v) => v.text);
  });

  // Ctrl+C: la vede solo la guardia.
  await page.locator('#p').selectText();
  await app.evaluate(({ webContents }, u) => webContents.getAllWebContents().find((w) => w.getURL() === u).copy(), url);
  await expect.poll(inIncognito, { timeout: 6_000 }).toEqual(['SegretoColTasto']);
  // «Copia» del tasto destro.
  await page.locator('#p').evaluate((el) => { el.textContent = 'SegretoColMenu'; });
  await page.locator('#p').selectText();
  await page.locator('#p').click({ button: 'right', position: { x: 20, y: 8 } });
  await menuDi(await stratoConMenu(page)).icona('copy').click();
  await expect.poll(inIncognito).toEqual(['SegretoColMenu', 'SegretoColTasto']);
  // Un incolla.
  await page.locator('#campo').click({ button: 'right' });
  await menuDi(await stratoConMenu(page)).incolla.click();
  await expect(page.locator('#campo')).toHaveValue('SegretoColMenu');
  // E la finestra chiusa appena copiato.
  await page.locator('#p').evaluate((el) => { el.textContent = 'SegretoEVia'; });
  await page.locator('#p').selectText();
  await app.evaluate(({ BrowserWindow, webContents }, u) => {
    webContents.getAllWebContents().find((w) => w.getURL() === u).copy();
    BrowserWindow.getAllWindows().find((w) => w._filoIncognito).destroy();
  }, url);
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('SegretoEVia');
  await pagina.waitForTimeout(2_500);

  // Una copia normale dopo entra: la cronologia di qui era accesa e guardava.
  await colFuoco(app, false);
  await daFuori(app, 'copia normale');
  await expect.poll(async () => (await cronologia(app)).map((v) => v.text), { timeout: 6_000 }).toEqual(['copia normale']);
  await app.evaluate(() => globalThis.__filoAppunti.scritto());
  expect(await inIncognito()).toEqual([]);
  expect(readFileSync(join(userData, 'appunti.json'), 'utf8')).toContain('copia normale');
  for (const v of readdirSync(userData, { withFileTypes: true })) {
    if (v.isFile()) expect(readFileSync(join(userData, v.name), 'utf8'), v.name).not.toContain('Segreto');
  }
});

test('chiedendolo in chat Filo smette di tenere le copie degli altri programmi, e tiene ancora le sue', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await configureModel(app);
  const home = await newtabPage(app);
  await copione(app, [
    { strumenti: [{ id: 'c1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'cronologia_appunti', valore: 'solo filo' }) }] },
    { testo: 'Fatto: tengo solo le copie fatte in Filo.' },
  ]);
  try {
    await home.locator('#input').fill('non tenere le copie degli altri programmi');
    await home.locator('#input').press('Enter');
    await clickConfirm(home, 'ok', { timeout: 15_000 });
    await expect(home.locator('.dash-bubble-filo', { hasText: 'solo le copie fatte in Filo' })).toBeVisible({ timeout: 20_000 });
  } finally { await ripristina(app); }
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).cronologiaAppunti)).toBe('filo');

  const page = await testServer.openReady(openTab, PAGINA);
  await daFuori(app, 'da un altro programma');
  await page.waitForTimeout(2_200);
  await page.locator('#p').selectText();
  await page.locator('#p').click({ button: 'right', position: { x: 20, y: 8 } });
  await menuDi(page).icona('copy').click();
  await expect.poll(async () => (await cronologia(app)).map((v) => v.text)).toEqual(['una frase del sito']);
});
