// Esplorazione: si cancella.
import { test, expect } from '../../fixtures/electron.mjs';

const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];

test('blob da clic', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await testServer.openReady(openTab, '<title>Chat</title><button id="b">Scarica .txt</button><script>'
    + 'document.getElementById("b").onclick = function () { var a = document.createElement("a");'
    + ' a.href = URL.createObjectURL(new Blob(["ciao"], {type:"text/plain"})); a.download = "Atraxa.txt"; document.body.appendChild(a); a.click(); a.remove(); };'
    + '</script>', { pubblico: true });
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__sc = [];
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    wc.session.on('will-download', (e, item) => { globalThis.__sc.push({ nome: item.getFilename(), fermato: e.defaultPrevented, url: item.getURL() }); });
    globalThis.__wcProva = wc;
  });
  const r = await app.evaluate(() => globalThis.__wcProva.executeJavaScriptInIsolatedWorld(1829, [{ code: 'document.getElementById("b").click(); location.href' }], true));
  await new Promise((ok) => setTimeout(ok, 4000));
  console.log('ISOLATO', r, JSON.stringify(await app.evaluate(() => globalThis.__sc)), JSON.stringify((await voci(shell)).map((v) => v.filename + ':' + v.state)));
  await app.evaluate(async () => {
    const wc = globalThis.__wcProva;
    const p = await wc.executeJavaScript('(() => { const b = document.getElementById("b").getBoundingClientRect(); return { x: Math.round(b.x + 5), y: Math.round(b.y + 5) }; })()');
    wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y });
    wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  });
  await new Promise((ok) => setTimeout(ok, 4000));
  console.log('INPUT', JSON.stringify(await app.evaluate(() => globalThis.__sc)), JSON.stringify((await voci(shell)).map((v) => v.filename + ':' + v.state)));
});
