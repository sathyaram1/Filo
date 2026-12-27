// Esplorazione del giro 7 (#2556): si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';

const SITO = (iframe) => `<!doctype html><html><head><title>Icona</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:3400px;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  <div id="ed" contenteditable style="margin-top:30px;width:260px;height:80px;border:1px solid #aaa">Testo da tagliare.</div>
  ${iframe ? '<iframe id="dentro" width="420" height="160" srcdoc="<body style=\'margin:20px;background:#ffe\'><div id=\'e2\' contenteditable style=\'width:200px\'>Riquadro da tagliare</div></body>"></iframe>' : ''}
  </body></html>`;
const premi = (app, ...tasti) => app.evaluate(({ BrowserWindow }, lista) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
  wc.focus();
  for (const [keyCode, modifiers = []] of lista) {
    wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    if (!modifiers.length) wc.sendInputEvent({ type: 'char', keyCode });
    wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
  }
}, tasti);
const avvisi = (shell) => shell.locator('#shell-notifs > .shell-notif').allTextContents();
const usa = (app, combinazioni) => app.evaluate(async (_e, c) => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: c }, { scelta: true }); }, combinazioni);
const TUTTE = { copy: 'Alt+C', cut: 'Alt+X', paste: 'Alt+V', openTab: 'Alt+O', bold: 'Alt+B', ask: 'Alt+K', help: 'Alt+H', '@screenshot': 'Alt+S', search: 'Q W E', save: 'Alt+G' };

for (const [nome, iframe, combo, tasto] of [
  ['copia con riquadro', true, { copy: 'Alt+C' }, 'C'],
  ['copia con tutte', false, TUTTE, 'C'],
  ['grassetto senza riquadro', false, { bold: 'Alt+B', cut: 'Alt+X' }, 'B'],
  ['grassetto con tutte', false, TUTTE, 'B'],
  ['taglia con tutte e riquadro', true, TUTTE, 'X'],
]) {
  test(`J ${nome}`, async ({ app, shell, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, SITO(iframe));
    await usa(app, combo);
    await page.locator('#ed').click();
    await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('ed')));
    await page.locator('#ed').hover();
    await page.waitForTimeout(200);
    await premi(app, [tasto, ['alt']]);
    await page.waitForTimeout(900);
    const a = await app.evaluate(({ clipboard }) => clipboard.readText());
    console.log(`J ${nome}: «${a}» ${await page.locator('#ed').innerHTML()} ${JSON.stringify(await avvisi(shell))}`);
    await premi(app, ['X', ['alt']]);
    await page.waitForTimeout(900);
    console.log(`J poi X ${nome}: ${await page.locator('#ed').innerHTML()} ${JSON.stringify(await avvisi(shell))}`);
    expect(true).toBe(true);
  });
}
