import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '../../.shots/v2556');
const schermo = (nome) => { try { execFileSync('import', ['-window', 'root', resolve(SHOTS, nome)], { timeout: 15000 }); } catch (e) { console.log('SCHERMO', String(e).slice(0, 200)); } };
const SITO = `<!doctype html><html><head><title>Prova</title></head>
  <body style="margin:0;padding:40px;font:18px Georgia;background:#fdf6e3;height:3000px">
  <p id="testo">Un paragrafo di prova, con qualche parola in più da selezionare.</p>
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p>
  <textarea id="campo" style="width:420px;height:90px;font:18px Georgia">Una frase scritta nel campo, da tagliare, che va a capo perché è lunga abbastanza.</textarea>
  <div id="riq" style="width:300px;height:120px;background:#dde">Un riquadro da nascondere <img id="img" width="80" height="60" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='80' height='60'><rect width='80' height='60' fill='teal'/></svg>"></div>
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

test('anteprima stabile, nascondi, e testo di pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ theme: 'dark' }));
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  const b = await page.locator('#campo').boundingBox();
  for (let i = 0; i < 3; i++) {
    await page.locator('#campo').evaluate((x) => { x.focus(); x.setSelectionRange(4, 60); });
    await page.mouse.click(b.x + 100, b.y + 14, { button: 'right' });
    await menu.icona('cut').hover();
    await expect(menu.locator('.sn-menu-velo')).toHaveCount(1);
    await page.waitForTimeout(1500);
    console.log('velo dopo 1,5 s', i, await menu.locator('.sn-menu-velo').count(), await menu.nome.innerText());
    if (i === 1) schermo('taglia-dark-2.png');
    await page.keyboard.press('Escape');
    await expect(menu.locator('.sn-menu')).toHaveCount(0);
  }
  await page.locator('#img').click({ button: 'right' });
  const n = menu.icona('hideBox');
  if (!(await n.isVisible())) await menu.piu.click();
  await n.hover();
  await page.waitForTimeout(700);
  schermo('nascondi.png');
  await page.keyboard.press('Escape');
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
  schermo('cenno.png');
  const b = await openTab('filo://board/board.html#segnalazioni');
  await b.locator('#bdMie .bd-mia-titolo').first().click({ button: 'right' });
  const menu = menuDi(b);
  for (const i of [0, 1, 2]) {
    const ic = menu.locator('.sn-menu-griglia [aria-label]').nth(i);
    await ic.click({ button: 'right' });
    await b.waitForTimeout(300);
    console.log('SUB', i, await ic.getAttribute('aria-label'), (await menu.sottomenu.innerText()).replace(/\n/g, ' / '));
  }
  await b.keyboard.press('Escape'); await b.keyboard.press('Escape'); await b.keyboard.press('Escape');
  await b.locator('#bdMie .bd-mia-titolo').first().hover();
  await premi(app, ['R', ['alt']]);
  await b.waitForTimeout(1000);
  console.log('dopo Alt+R restano', await app.evaluate(async () => (await globalThis.SN_SEGNALAZIONI_MIE.elenco()).length));
});
