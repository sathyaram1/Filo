// Esplorazione del giro 7 (#2556): si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '../../.shots/v7');
mkdirSync(SHOTS, { recursive: true });
const PIXEL = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="green"/></svg>');
const SITO = `<!doctype html><html><head><title>Icona</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:3400px;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  <p><a id="vai" href="https://esempio.it/pagina">un collegamento</a></p>
  <img id="foto" src="${PIXEL}">
  <div id="ed" contenteditable style="margin-top:30px;width:260px;height:80px;border:1px solid #aaa">Testo da tagliare.</div>
  <p><input id="pw" type="password" value="segreta"></p>
  <iframe id="dentro" width="420" height="160" srcdoc="<body style='margin:20px;background:#ffe'><div id='e2' contenteditable style='width:200px'>Riquadro da tagliare</div><a id='la' href='https://esempio.it/dentro'>nel riquadro</a></body>"></iframe>
  <script>window.tasti = []; addEventListener('keydown', (e) => window.tasti.push(e.key), true);</script>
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
const avvisi = (shell) => shell.locator('#shell-notifs > .shell-notif').allInnerTexts();
const usa = (app, combinazioni) => app.evaluate(async (_e, c) => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: c }, { scelta: true }); }, combinazioni);

test('E combinazioni varie', async ({ app, shell, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  await usa(app, { copy: 'Alt+C', cut: 'Alt+X', paste: 'Alt+V', openTab: 'Alt+O', bold: 'Alt+B', ask: 'Alt+K', help: 'Alt+H', '@screenshot': 'Alt+S', search: 'Q W E', save: 'Alt+G' });
  const appunti = () => app.evaluate(({ clipboard }) => clipboard.readText());
  await page.locator('#ed').click();
  await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('ed')));
  await page.locator('#ed').hover();
  await premi(app, ['B', ['alt']]);
  await page.waitForTimeout(500);
  console.log('grassetto', await page.locator('#ed').innerHTML(), await avvisi(shell));
  await premi(app, ['X', ['alt']]);
  await page.waitForTimeout(500);
  console.log('taglia', JSON.stringify(await page.locator('#ed').innerText()), await appunti(), await avvisi(shell));
  await premi(app, ['V', ['alt']]);
  await page.waitForTimeout(700);
  console.log('incolla', JSON.stringify(await page.locator('#ed').innerText()), await avvisi(shell));
  await page.locator('#pw').click({ clickCount: 3 });
  await premi(app, ['C', ['alt']]);
  await page.waitForTimeout(500);
  console.log('copia da password', await appunti(), await avvisi(shell));
  // Incolla su un paragrafo: non c'è.
  await page.locator('#testo').hover();
  await premi(app, ['V', ['alt']]);
  await page.waitForTimeout(700);
  console.log('incolla su testo', await avvisi(shell));
  // Sequenza di tre lettere fuori dai campi, su una selezione.
  await page.evaluate(() => { document.activeElement.blur(); getSelection().selectAllChildren(document.getElementById('testo')); });
  await page.locator('#testo').hover();
  await page.waitForTimeout(200);
  const schede = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.map((t) => t.view.webContents.getURL()));
  await premi(app, ['q'], ['w'], ['e']);
  await page.waitForTimeout(1500);
  console.log('cerca', await schede());
});

test('F su una pagina di Filo e su una d\'errore', async ({ app, shell, openTab }) => {
  await usa(app, { copy: 'Alt+C', openTab: 'Alt+O', paste: 'Alt+V' });
  const p = await openTab('filo://home/home.html');
  await p.waitForTimeout(800);
  await app.evaluate(({ clipboard }) => clipboard.writeText('dagli appunti'));
  const campo = p.locator('#input');
  await campo.click();
  await campo.hover();
  await premi(app, ['V', ['alt']]);
  await p.waitForTimeout(900);
  console.log('home incolla', await campo.inputValue().catch((e) => String(e)), await avvisi(shell));
  const s = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  await s.locator('#scorciatoieFilo').scrollIntoViewIfNeeded();
  await s.waitForTimeout(500);
  await s.screenshot({ path: resolve(SHOTS, 'F-pref.png') });
  const riga = s.locator('[data-combinazione="copy"]');
  await riga.click({ button: 'right', position: { x: 10, y: 10 } });
  const menu = menuDi(s);
  await expect(menu.principale).toBeVisible();
  await menu.locator('.sn-menu-row-btn').first().hover();
  await s.waitForTimeout(400);
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'F-pref-menu.png') });
  await s.keyboard.press('Escape');
  await s.locator('#sec-menu-icone, #menuIconeAnteprima').first().scrollIntoViewIfNeeded();
  await s.waitForTimeout(300);
  await s.screenshot({ path: resolve(SHOTS, 'F-pref-icone.png') });
  await app.evaluate((_e, t) => globalThis.__filoHandlers.applySettingsUpdate({ theme: t }), 'dark');
  await s.waitForTimeout(400);
  await s.screenshot({ path: resolve(SHOTS, 'F-pref-icone-scuro.png') });
});

test('G anteprima in un riquadro incorporato e su un\'immagine', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const f = page.frameLocator('#dentro');
  await f.locator('#e2').click();
  await f.locator('#e2').evaluate((e) => getSelection().selectAllChildren(e));
  await f.locator('#e2').click({ button: 'right', position: { x: 30, y: 8 } });
  const menu = menuDi(page);
  const taglia = menu.icona('cut');
  await expect(taglia).toBeAttached();
  if (!(await taglia.isVisible())) await menu.piu.click();
  await taglia.hover();
  await page.waitForTimeout(500);
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'G-riquadro.png') });
  console.log('velo', await menu.locator('.sn-menu-velo-pezzo').evaluateAll((els) => els.map((e) => JSON.stringify(e.getBoundingClientRect()))), 'e2', await f.locator('#e2').boundingBox());
  await page.keyboard.press('Escape');
  await page.locator('#foto').click({ button: 'right' });
  await expect(menu.piu).toBeVisible();
  await menu.locator('.sn-menu-row-btn').first().hover();
  await page.waitForTimeout(400);
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'G-foto.png') });
});
