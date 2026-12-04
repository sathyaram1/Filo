// Sonda temporanea: cosa mostra la finestra tenuta dalla pagina mentre è coperta.
import { test, expect, apri } from '../../helpers/reteFinta.mjs';

test('sonda', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true } } } }));
  await shell.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await app.evaluate(() => {
    globalThis.SN_CATEGORIE_MAIN.perProve.liste({});
    globalThis.SN_CATEGORIE_MAIN.perProve.svuota();
    globalThis.SN_CATEGORIE_MAIN.usaModello(async () => { await new Promise((r) => setTimeout(r, 3000)); return '{"categoria": null}'; });
  });
  const pop = rete.pagina('libero.test', '/pop', '<h1>FINESTRELLA</h1>');
  const pagina = rete.pagina('sito.test', '/', `<button id="b" onclick="window.open('${pop}', 'paga')">paga</button>`);
  await apri(app, shell, pagina);
  const t0 = Date.now();
  await app.windows().find((w) => w.url().includes('sito.test')).click('#b', { noWaitAfter: true });
  console.log('CLIC', Date.now() - t0);
  await shell.waitForTimeout(1000);
  console.log('STATO', JSON.stringify(await app.evaluate(async ({ BrowserWindow }) => Promise.all(BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.map(async (t) => {
    const wc = t.view.webContents;
    let testo = '';
    try { testo = await wc.executeJavaScript('document.body ? document.body.innerText : "(nessun body)"'); } catch (e) { testo = 'ERR ' + e.message; }
    return `${wc.id} ${wc.getURL()} [${wc.getTitle()}] ${testo} cop=${t._catCopertura || ''}`;
  })))));
  console.log('SONDA', JSON.stringify(await app.evaluate(() => globalThis.__sonda || [])));
  await shell.waitForTimeout(4000);
  console.log('DOPO', JSON.stringify(await app.evaluate(async ({ BrowserWindow }) => Promise.all(BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.map(async (t) => {
    const wc = t.view.webContents;
    let testo = '';
    try { testo = await wc.executeJavaScript('document.body ? document.body.innerText : "(nessun body)"'); } catch (e) { testo = 'ERR ' + e.message; }
    return `${wc.id} ${wc.getURL()} [${wc.getTitle()}] ${testo} cop=${t._catCopertura || ''}`;
  })))));
  expect(1).toBe(1);
});
