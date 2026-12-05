// Esplorazione: si cancella.
import { test, expect } from '../../fixtures/electron.mjs';

const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];

test('blob da clic umano', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const html = `<!doctype html><title>Atraxa</title><h1>Atraxa</h1>
        <button id="b" onclick="const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['ciao'],{type:'text/plain'}));a.download='Atraxa.txt';document.body.appendChild(a);a.click();">Scarica .txt</button>`;
  const scheda = await testServer.openReady(openTab, html, { pubblico: true });
  await scheda.click('#b');
  await scheda.waitForTimeout(4000);
  console.log('UMANO', JSON.stringify((await voci(shell)).map((v) => v.filename + ':' + v.state)));
  const r = await app.evaluate(async ({ webContents }) => {
    const wc = webContents.getAllWebContents().find((w) => /sito-pubblico/.test(w.getURL()));
    globalThis.__wd = [];
    wc.session.once('will-download', (_e, item) => globalThis.__wd.push(item.getURL()));
    return wc.executeJavaScriptInIsolatedWorld(1829, [{ code: 'document.getElementById("b").click(); 1' }], true);
  });
  await scheda.waitForTimeout(4000);
  console.log('ISOLATO', r, JSON.stringify(await app.evaluate(() => globalThis.__wd)), JSON.stringify((await voci(shell)).map((v) => v.filename + ':' + v.state)));
  const r2 = await app.evaluate(async ({ webContents }) => {
    const wc = webContents.getAllWebContents().find((w) => /sito-pubblico/.test(w.getURL()));
    return wc.executeJavaScript('document.getElementById("b").click(); 1', true);
  });
  await scheda.waitForTimeout(4000);
  console.log('PRINCIPALE', r2, JSON.stringify((await voci(shell)).map((v) => v.filename + ':' + v.state)));
  const notif = await app.evaluate(() => (globalThis.__ultimiAvvisi || []).slice(-3));
  console.log('AVVISI', JSON.stringify(notif));
});
