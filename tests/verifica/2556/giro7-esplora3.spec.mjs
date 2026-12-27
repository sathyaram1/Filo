// Esplorazione del giro 7 (#2556): si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';

const PIXEL = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="green"/></svg>');
const PEZZI = {
  link: '<p><a id="vai" href="https://esempio.it/pagina">un collegamento</a></p>',
  foto: `<img id="foto" src="${PIXEL}">`,
  pw: '<p><input id="pw" type="password" value="segreta"></p>',
  iframe: '<iframe id="dentro" width="420" height="160" srcdoc="<body style=\'margin:20px;background:#ffe\'><div id=\'e2\' contenteditable style=\'width:200px\'>Riquadro da tagliare</div></body>"></iframe>',
  ascolta: '<script>window.tasti = []; addEventListener("keydown", (e) => window.tasti.push(e.key), true);</script>',
};
const SITO = (pezzi) => `<!doctype html><html><head><title>Icona</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:3400px;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  ${pezzi.filter((p) => p !== 'pw' && p !== 'iframe' && p !== 'ascolta').map((p) => PEZZI[p]).join('')}
  <div id="ed" contenteditable style="margin-top:30px;width:260px;height:80px;border:1px solid #aaa">Testo da tagliare.</div>
  ${pezzi.filter((p) => p === 'pw' || p === 'iframe' || p === 'ascolta').map((p) => PEZZI[p]).join('')}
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

for (const [nome, pezzi, attesa] of [
  ['niente', [], 0], ['niente con attesa', [], 200], ['link', ['link'], 200], ['foto', ['foto'], 200], ['pw', ['pw'], 200], ['ascolta', ['ascolta'], 200],
  ['tutto', ['link', 'foto', 'pw', 'iframe', 'ascolta'], 200],
]) {
  test(`J ${nome}`, async ({ app, shell, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, SITO(pezzi));
    await usa(app, { copy: 'Alt+C' });
    await page.locator('#ed').click();
    await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('ed')));
    await page.locator('#ed').hover();
    if (attesa) await page.waitForTimeout(attesa);
    await premi(app, ['C', ['alt']]);
    await page.waitForTimeout(900);
    const a = await app.evaluate(({ clipboard }) => clipboard.readText());
    console.log(`J ${nome}: «${a}» ${JSON.stringify(await avvisi(shell))} box ${JSON.stringify(await page.locator('#ed').boundingBox())} finestra ${await page.evaluate(() => innerHeight + ' ' + scrollY)}`);
    console.log('J coperta', await app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.avvisoSito.coperta()));
    expect(true).toBe(true);
  });
}
