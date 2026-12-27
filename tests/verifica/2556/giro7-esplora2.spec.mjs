// Esplorazione del giro 7 (#2556): si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SITO = `<!doctype html><html><head><title>Icona</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:3400px;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  <p><a id="vai" href="https://esempio.it/pagina">un collegamento</a></p>
  <div id="ed" contenteditable style="margin-top:30px;width:260px;height:80px;border:1px solid #aaa">Testo da tagliare.</div>
  <p><input id="pw" type="password" value="segreta"></p>
  <script>window.tasti = []; addEventListener('keydown', (e) => window.tasti.push((e.altKey ? 'alt+' : '') + e.key), true);</script>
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
  return wc.getURL();
}, tasti);
const avvisi = (shell) => shell.locator('#shell-notifs > .shell-notif').allTextContents();
const usa = (app, combinazioni) => app.evaluate(async (_e, c) => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: c }, { scelta: true }); }, combinazioni);

for (const [nome, combo] of [
  ['tutte', { copy: 'Alt+C', cut: 'Alt+X', paste: 'Alt+V', bold: 'Alt+B', search: 'Q W E', '@screenshot': 'Alt+S' }],
  ['poche', { copy: 'Alt+C', cut: 'Alt+X', paste: 'Alt+V', bold: 'Alt+B' }],
]) {
  test(`E ${nome}`, async ({ app, shell, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, SITO);
    await usa(app, combo);
    console.log(JSON.stringify((await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).combinazioni));
    const appunti = () => app.evaluate(({ clipboard }) => clipboard.readText());
    await page.locator('#ed').click();
    await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('ed')));
    await page.locator('#ed').hover();
    const passo = async (chi, ...t) => {
      const u = await premi(app, ...t);
      await page.waitForTimeout(900);
      console.log(chi, u, '| html', await page.locator('#ed').innerHTML(), '| appunti', await appunti(), '| avvisi', JSON.stringify(await avvisi(shell)), '| tasti', JSON.stringify(await page.evaluate(() => window.tasti)));
    };
    await passo('grassetto', ['B', ['alt']]);
    await passo('taglia', ['X', ['alt']]);
    await passo('incolla', ['V', ['alt']]);
    await page.locator('#pw').click({ clickCount: 3 });
    await passo('copia password', ['C', ['alt']]);
    await page.locator('#testo').hover();
    await passo('incolla su testo', ['V', ['alt']]);
    await page.evaluate(() => { document.activeElement.blur(); getSelection().selectAllChildren(document.getElementById('testo')); });
    await page.waitForTimeout(300);
    await passo('cerca', ['q'], ['w'], ['e']);
    console.log(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.map((t) => t.view.webContents.getURL())));
  });
}

test('F home e Preferenze', async ({ app, shell, openTab }) => {
  await app.evaluate(async () => { await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] }); });
  await usa(app, { copy: 'Alt+C', openTab: 'Alt+O', paste: 'Alt+V' });
  const p = await openTab('filo://newtab/');
  const campo = p.locator('#input');
  await expect(campo).toBeVisible();
  await app.evaluate(({ clipboard }) => clipboard.writeText('dagli appunti'));
  await campo.click();
  await campo.hover();
  await premi(app, ['V', ['alt']]);
  await p.waitForTimeout(1200);
  console.log('home incolla', JSON.stringify(await campo.inputValue()), JSON.stringify(await avvisi(shell)));
  const s = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  await s.locator('#scorciatoieFilo').scrollIntoViewIfNeeded();
  await s.waitForTimeout(500);
  await s.screenshot({ path: 'tests/.shots/v7/F-pref.png' });
  const riga = s.locator('[data-combinazione="copy"]');
  await riga.click({ button: 'right', position: { x: 10, y: 10 } });
  const menu = menuDi(s);
  await expect(menu.principale).toBeVisible();
  await menu.locator('.sn-menu-row-btn').first().hover();
  await s.waitForTimeout(400);
  await menu.superficie.screenshot({ path: 'tests/.shots/v7/F-pref-menu.png' });
  await s.keyboard.press('Escape');
  await s.locator('#menuIconeAnteprima').scrollIntoViewIfNeeded();
  await s.waitForTimeout(300);
  await s.screenshot({ path: 'tests/.shots/v7/F-pref-icone.png' });
  await app.evaluate((_e, t) => globalThis.__filoHandlers.applySettingsUpdate({ theme: t }), 'dark');
  await s.waitForTimeout(400);
  await s.screenshot({ path: 'tests/.shots/v7/F-pref-icone-scuro.png' });
});
