import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SITO = `<!doctype html><html><head><title>Prova</title></head>
  <body style="margin:0;padding:40px;font:18px Georgia;background:#fdf6e3;height:3000px">
  <p id="testo">Un paragrafo di prova, con qualche parola in più da selezionare.</p>
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p>
  <textarea id="campo" style="width:420px;height:90px;font:18px Georgia">Una frase scritta nel campo, da tagliare, che va a capo perché è lunga abbastanza.</textarea>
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

test('anteprima stabile', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  const b = await page.locator('#campo').boundingBox();
  for (let i = 0; i < 10; i++) {
    await page.locator('#campo').evaluate((x) => { x.focus(); x.setSelectionRange(4, 60); });
    await page.mouse.click(b.x + 100, b.y + 14, { button: 'right' });
    const t0 = Date.now();
    await menu.icona('cut').hover();
    await expect(menu.locator('.sn-menu-velo')).toHaveCount(1);
    const c = Date.now() - t0;
    let via = 0;
    for (let k = 0; k < 18 && !via; k++) { await page.waitForTimeout(100); if (!(await menu.locator('.sn-menu-velo').count())) via = Date.now() - t0; }
    console.log('GIRO', i, 'compare', c, 'sparisce', via, await menu.nome.innerText());
    await page.keyboard.press('Escape');
    await expect(menu.locator('.sn-menu')).toHaveCount(0);
  }
});

test('cenno e combinazione su righe di Filo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    await globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'np', testo: 'Il tasto Salva non salva', stato: 'non_partita', creataIl: '2026-10-04T10:00:00Z' });
    await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { share: 'Alt+J', remove: 'Alt+R' } }, { scelta: true });
  });
  const page = await testServer.openReady(openTab, SITO);
  await page.mouse.move(700, 700);
  await premi(app, ['R', ['alt']]);
  await page.waitForTimeout(400);
  console.log('CENNO', await shell.locator('#shell-notifs').innerText().catch((e) => String(e).slice(0, 80)));
  const b = await openTab('filo://board/board.html#segnalazioni');
  const menu = menuDi(b);
  for (const i of [0, 1, 2]) {
    await b.locator('#bdMie .bd-mia-titolo').first().click({ button: 'right' });
    const ic = menu.locator('.sn-menu-griglia [aria-label]').nth(i);
    await ic.click({ button: 'right' });
    await expect(menu.sottomenu).toBeVisible();
    console.log('SUB', i, await ic.getAttribute('aria-label'), (await menu.sottomenu.innerText()).replace(/\n/g, ' / '));
    for (let k = 0; k < 3 && await menu.locator('.sn-menu').count(); k++) { await b.keyboard.press('Escape'); await b.waitForTimeout(150); }
  }
  await b.locator('#bdMie .bd-mia-titolo').first().hover();
  await premi(app, ['R', ['alt']]);
  await b.waitForTimeout(1000);
  console.log('dopo Alt+R restano', await app.evaluate(async () => (await globalThis.SN_SEGNALAZIONI_MIE.elenco()).length));
});
