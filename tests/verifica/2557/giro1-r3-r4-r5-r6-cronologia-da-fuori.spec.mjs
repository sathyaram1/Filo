// #2557 giro 1 — ciò che la guardia degli appunti perde o scrive storto nella cronologia.

import { test, expect } from '../../fixtures/electron.mjs';

const daFuori = (app, testo) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
const PAGINA = '<!doctype html><html><body style="padding:40px"><p id="p">una frase del sito</p></body></html>';
const righe = (pagina) => pagina.locator('#sec-clip-list .sn-clip-item');
const attendi = (ms) => new Promise((ok) => setTimeout(ok, ms));

test('r3 con uno screenshot negli appunti, due copie di testo fatte a tre secondi l\'una dall\'altra entrano tutte e due', async ({ app, openTab }) => {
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
  await attendi(3_000);
  await daFuori(app, 'la sua email');
  const lista = pagina.locator('#sec-clip-list');
  await expect(lista).toContainText('la sua email', { timeout: 30_000 });
  await expect(lista).toContainText('il nome del cliente', { timeout: 1_000 });
});

test('r4 lo stesso testo ricopiato senza gli a capo entra: si incolla quello di adesso', async ({ app, openTab }) => {
  const pagina = await openTab('filo://security/');
  await daFuori(app, 'riga uno\nriga due');
  await expect(righe(pagina)).toHaveCount(1, { timeout: 5_000 });
  await daFuori(app, 'riga uno riga due');
  await expect.poll(() => app.evaluate(async () => (await globalThis.__filoAppunti.leggi())[0].text), { timeout: 5_000 }).toBe('riga uno riga due');
});

test('r5 un\'immagine rimessa negli appunti da Sicurezza resta una voce sola, con la sua descrizione e il suo sito', async ({ app, openTab }) => {
  const pagina = await openTab('filo://security/');
  await app.evaluate(async ({ nativeImage }) => {
    const b = Buffer.alloc(120 * 80 * 4);
    for (let i = 0; i < b.length; i++) b[i] = i % 4 === 3 ? 255 : (i * 3) & 255;
    const dataUrl = nativeImage.createFromBitmap(b, { width: 120, height: 80 }).toDataURL();
    await globalThis.__filoAppunti.aggiungi({ type: 'image', dataUrl, description: 'un gatto' }, { da: 'sito:esempio.test' });
    await globalThis.__filoAppunti.aggiungi({ type: 'text', text: 'copiata dopo' }, { da: 'filo' });
  });
  await expect(righe(pagina)).toHaveCount(2);
  await pagina.locator('#sec-clip-list .sn-clip-copy').nth(1).click();
  await attendi(2_500);
  const immagini = await app.evaluate(async () => (await globalThis.__filoAppunti.leggi()).filter((v) => v.type === 'image').map((v) => [v.description, v.da]));
  expect(immagini).toEqual([['un gatto', 'sito:esempio.test']]);
});

test('r6 una copia con Ctrl+C dice il sito da cui viene anche se si cambia subito scheda', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const altra = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  const page = await testServer.openReady(openTab, PAGINA);
  // Nel contenitore nessuna finestra ha il fuoco del sistema: quella di Filo è davanti, come mentre si usa.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    BrowserWindow.getFocusedWindow = () => w;
  });
  await attendi(1_500);
  const viste = [];
  for (let i = 0; i < 5; i++) {
    const testo = `frase numero ${i}`;
    await page.locator('#p').evaluate((el, t) => { el.textContent = t; }, testo);
    await app.evaluate(async ({ BrowserWindow }, u) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      w._filoTabs.activate(w._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).id);
    }, page.url());
    await page.locator('#p').selectText();
    await attendi(150 * i);
    await app.evaluate(async ({ BrowserWindow }, { u, a }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      w._filoTabs.tabs.find((t) => t.view.webContents.getURL() === u).view.webContents.copy();
      await new Promise((r) => setTimeout(r, 300));
      w._filoTabs.activate(w._filoTabs.tabs.find((t) => t.view.webContents.getURL() === a).id);
    }, { u: page.url(), a: altra.url() });
    await expect.poll(() => app.evaluate(async (_e, t) => (await globalThis.__filoAppunti?.leggi() || []).some((v) => v.text === t), testo), { timeout: 6_000 }).toBe(true);
    viste.push(await app.evaluate(async (_e, t) => (await globalThis.__filoAppunti.leggi()).find((v) => v.text === t).da, testo));
  }
  expect(viste).toEqual(Array(5).fill('sito:127.0.0.1'));
});
