// Verifica #981, giro 1: la finestrella di accesso di un sito è una pagina web: F12 e «Ispeziona» lì.

import { test, expect } from '../../fixtures/electron.mjs';
import { serviSiti } from '../../helpers/reteChiusa.mjs';
import { menuDi, quandoConta } from '../../helpers/menuContestuale.mjs';

const FINTA = 'https://login.sito-finto.it/login';
const FINTA_HTML = '<title>Accedi</title><h1 id="t">Accedi</h1><input type="password">';
const bottone = (u) => `<title>Negozio</title><button id="b" style="width:220px;height:60px"
  onclick="window.open(${JSON.stringify(u).replace(/"/g, '&quot;')},'login','width=420,height=520')">Accedi con…</button>`;

const accendi = (app, enabled) => app.evaluate((_e, v) => globalThis.__filoHandlers.applySettingsUpdate({ strumentiSviluppo: { enabled: v } }), enabled);
const strumentiDellaFinestrella = (app) => app.evaluate(({ BrowserWindow }) => {
  const f = BrowserWindow.getAllWindows().find((w) => !w._filoTabs && !w.isDestroyed() && w.webContents.getURL().includes('sito-finto'));
  if (!f) return 'senza finestrella';
  return BrowserWindow.getAllWindows().some((w) => !w.isDestroyed() && w._filoStrumentiDi === f.webContents && /^devtools:/.test(w.webContents.getURL()));
});

test('F12 nella finestrella di accesso di un sito apre i suoi strumenti', async ({ app, openTab, testServer }) => {
  await serviSiti(app, { 'login.sito-finto.it/login': FINTA_HTML }, { schemi: ['https'] });
  await app.evaluate(() => { globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }); });
  await accendi(app, true);
  const page = await testServer.openReady(openTab, bottone(FINTA));
  await page.click('#b');
  await expect.poll(() => strumentiDellaFinestrella(app), { timeout: 8000 }).toBe(false);
  await app.evaluate(async ({ BrowserWindow }) => {
    const f = BrowserWindow.getAllWindows().find((w) => !w._filoTabs && !w.isDestroyed() && w.webContents.getURL().includes('sito-finto'));
    for (let i = 0; i < 40 && f.webContents.isLoading(); i++) await new Promise((r) => setTimeout(r, 100));
    f.focus();
    f.webContents.focus();
    f.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F12' });
    f.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F12' });
  });
  await expect.poll(() => strumentiDellaFinestrella(app), { timeout: 8000 }).toBe(true);
});

test('«Ispeziona» nel tasto destro della finestrella apre i suoi strumenti, o non c\'è', async ({ app, openTab, testServer }) => {
  await serviSiti(app, { 'login.sito-finto.it/login': FINTA_HTML }, { schemi: ['https'] });
  await app.evaluate(() => { globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }); });
  await accendi(app, true);
  const page = await testServer.openReady(openTab, bottone(FINTA));
  await page.click('#b');
  await expect.poll(() => app.windows().some((p) => p.url().includes('sito-finto')), { timeout: 8000 }).toBe(true);
  const popup = app.windows().find((p) => p.url().includes('sito-finto'));
  await popup.waitForLoadState('load');
  await popup.locator('#t').click({ button: 'right' });
  const menu = menuDi(popup);
  await expect(menu.locator('.sn-menu')).toBeVisible({ timeout: 8000 });
  const voce = '.sn-menu-griglia .sn-menu-row-btn[aria-label="Ispeziona"]';
  await quandoConta(app, popup, '.sn-menu-row-overflow');
  await menu.locator('.sn-menu-row-overflow').click();
  await popup.waitForTimeout(500);
  const presente = await menu.locator(voce).count();
  console.log(`[verifica] «Ispeziona» nella finestrella: ${presente ? 'c\'è' : 'non c\'è'}`);
  if (presente === 0) return;
  await menu.locator(voce).click();
  await expect.poll(() => strumentiDellaFinestrella(app), { timeout: 8000 }).toBe(true);
});
