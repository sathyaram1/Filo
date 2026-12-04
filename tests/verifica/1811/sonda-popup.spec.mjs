// Sonda temporanea: cosa succede al popup tenuto dalla pagina con la copertura.
import { test, expect, apri } from '../../helpers/reteFinta.mjs';

test('sonda', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { categorie: ['violenza'], categorieElenchi: { violenza: '' }, categoriePagine: true } } } }));
  await shell.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  await app.evaluate(({ webContents }) => {
    globalThis.SN_CATEGORIE_MAIN.perProve.liste({});
    globalThis.SN_CATEGORIE_MAIN.perProve.svuota();
    globalThis.SN_CATEGORIE_MAIN.usaModello(async () => { await new Promise((r) => setTimeout(r, 800)); return '{"categoria": null}'; });
    globalThis.__log = [];
    const visti = new Set();
    setInterval(() => {
      for (const wc of webContents.getAllWebContents()) {
        if (!visti.has(wc.id)) {
          visti.add(wc.id);
          for (const ev of ['did-start-navigation', 'will-navigate', 'did-navigate', 'destroyed']) {
            wc.on(ev, (a, b) => globalThis.__log.push(`${wc.id} ${ev} ${(a && a.url) || b || ''}`));
          }
        }
      }
    }, 5);
  });
  const pop = rete.pagina('libero.test', '/pop', '<h1>FINESTRELLA</h1><script>window.opener && window.opener.postMessage("dal-popup", "*"); document.title = "opener:" + !!window.opener</script>');
  const pagina = rete.pagina('sito.test', '/', `<p id="esito">-</p><button id="b" onclick="
    window.addEventListener('message', (e) => { document.getElementById('esito').textContent = 'RISPOSTA ' + e.data; });
    const w = window.open('${pop}', 'paga'); document.getElementById('esito').textContent = w ? 'APERTA' : 'NESSUNA FINESTRA';">paga</button>`);
  await apri(app, shell, pagina);
  const sito = app.windows().find((w) => w.url().includes('sito.test'));
  await sito.click('#b');
  await shell.waitForTimeout(400);
  console.log('DURANTE', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.map((t) => `${t.view.webContents.id} ${t.view.webContents.getURL()} ${t.view.webContents.getTitle()}`)));
  await shell.waitForTimeout(5600);
  console.log('ESITO', await sito.locator('#esito').textContent());
  console.log((await app.evaluate(() => globalThis.__log)).join('\n'));
  console.log(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.map((t) => `${t.view.webContents.id} ${t.view.webContents.getURL()} ${t.view.webContents.getTitle()}`)));
  expect(1).toBe(1);
});
