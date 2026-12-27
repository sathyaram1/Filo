// Esplorazione del giro 7 (#2556): si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SITO = `<!doctype html><html><head><title>Icona</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:3400px;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova da selezionare col mouse.</p>
  <p><a id="vai" href="https://esempio.it/pagina">un collegamento</a></p>
  <div id="ed" contenteditable style="margin-top:30px;width:260px;height:80px;border:1px solid #aaa">Testo da tagliare.</div>
  <div id="ed2" contenteditable style="margin-top:30px;width:260px;border:1px solid #aaa">Testo da tagliare.</div>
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

for (const prima of ['niente', 'clic']) {
  for (const el of ['testo', 'ed', 'ed2']) {
    test(`H ${el} dopo ${prima}`, async ({ app, shell, openTab, testServer }) => {
      const page = await testServer.openReady(openTab, SITO);
      const menu = menuDi(page);
      await usa(app, { copy: 'Alt+C' });
      if (prima === 'clic') await page.locator('#ed').click();
      const sel = () => page.evaluate((id) => { const e = document.getElementById(id); if (e.isContentEditable) e.focus(); getSelection().selectAllChildren(e); return String(getSelection()); }, el);
      await sel();
      await page.waitForTimeout(200);
      await page.locator(`#${el}`).hover();
      await premi(app, ['C', ['alt']]);
      await page.waitForTimeout(900);
      const a = await app.evaluate(({ clipboard }) => clipboard.readText());
      const av = await avvisi(shell);
      await sel();
      await page.locator(`#${el}`).click({ button: 'right' });
      await expect(menu.principale).toBeVisible();
      const voci = await menu.locator('.sn-menu-griglia [data-sn-verbo]').evaluateAll((els) => els.map((e) => e.dataset.snVerbo));
      console.log(`${el} dopo ${prima}: tasti -> «${a}» ${JSON.stringify(av)}; menu vero: ${voci.join(' ')}; selezione ${await page.evaluate(() => String(getSelection()))}`);
    });
  }
}
