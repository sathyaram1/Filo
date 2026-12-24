// Esplorazione del giro 2: stampa cosa succede, non asserisce. Si cancella prima della consegna.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const SHOTS = 'tests/.shots/v2556';
mkdirSync(SHOTS, { recursive: true });
const SITO = `<!doctype html><html><head><title>Prova</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova da selezionare, abbastanza lungo.</p>
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p>
  <p><a id="altro" href="https://esempio.it/due">un altro</a></p>
  <div id="edit" contenteditable="true" style="border:1px solid;width:300px;padding:6px">Prima riga di testo scritto in un campo ricco che va a capo due volte almeno, e poi finisce qui.</div>
  <p><textarea id="campo" rows="3" cols="50">Una frase scritta nel campo, da tagliare.</textarea></p>
  <img id="img" width="120" height="80" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='80'%3E%3Crect width='120' height='80' fill='red'/%3E%3C/svg%3E">
  <div id="banner" class="ads" style="width:300px;height:90px;background:#cde">un riquadro pubblicitario</div>
  <a id="basso" style="position:fixed;right:4px;bottom:4px" href="https://esempio.it/basso">in basso</a>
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
const usa = (app, c) => app.evaluate(async (_e, x) => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: x }, { scelta: true }); }, c);
const imp = (app) => app.evaluate(() => globalThis.SN_STORAGE.getSettings());
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const avvisi = (shell) => shell.locator('#shell-notifs > .shell-notif').allTextContents();
const nTab = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.length);
const usi = (app) => app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_icon_usi')).sn_icon_usi?.conti || {});
const schermo = (nome) => { try { execFileSync('scrot', ['-o', `${SHOTS}/${nome}.png`]); } catch (e) { console.log('scrot', e.message.slice(0, 200)); } };

test('tempi e tasti in fretta', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  await usa(app, { share: 'Alt+K', openTab: 'Alt+M', saveForLater: 'Alt+Y', hideBox: 'Alt+J', remove: 'Alt+R' });
  await page.locator('#vai').hover();
  let t = Date.now();
  await premi(app, ['K', ['alt']]);
  await expect.poll(() => appunti(app), { intervals: [15] }).toBe('https://esempio.it/uno');
  console.log('condividi ms', Date.now() - t);
  // due diverse insieme
  await app.evaluate(({ clipboard }) => clipboard.writeText('x'));
  await premi(app, ['K', ['alt']], ['Y', ['alt']]);
  await page.waitForTimeout(3000);
  console.log('due insieme: appunti', await appunti(app), 'usi', JSON.stringify(await usi(app)), await avvisi(shell));
  // la stessa tre volte
  const n0 = await nTab(app);
  await premi(app, ['M', ['alt']]);
  await page.waitForTimeout(1500);
  console.log('schede dopo una', (await nTab(app)) - n0, 'attiva cambiata?', await page.evaluate(() => document.visibilityState));
  // nascondi riquadro
  await page.bringToFront().catch(() => {});
});

test('rifiuto: quanto ci mette a dirlo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  const ic = menu.icona('share');
  await expect(ic).toBeAttached();
  await ic.click({ button: 'right' });
  for (const k of ['Control+c', 'Alt+F4', 'F5', 'Control+t', 'Shift+A']) {
    await menu.sottomenu.locator('.sn-menu-combinazione').click();
    await expect(menu.sottomenu.locator('.sn-menu-combinazione')).toContainText('Premi i tasti');
    const t = Date.now();
    await menu.tastiera.press(k);
    await expect(menu.sottomenu.locator('.sn-menu-combinazione-no')).toBeVisible({ timeout: 4000 }).catch(() => {});
    console.log(k, Date.now() - t, 'ms', await menu.sottomenu.locator('.sn-menu-combinazione-no').textContent(), '| riga:', await menu.sottomenu.locator('.sn-menu-combinazione').textContent());
    await menu.superficie.screenshot({ path: `${SHOTS}/rifiuto.png` });
    await menu.tastiera.press('Escape');
    console.log('dopo esc:', await menu.sottomenu.locator('.sn-menu-combinazione-no').isVisible());
  }
  await menu.mouse.click(1000, 650);
  await page.locator('#basso').click({ button: 'right' });
  await expect(ic).toBeAttached();
  await ic.click({ button: 'right' });
  await menu.sottomenu.locator('.sn-menu-combinazione').click();
  await menu.tastiera.press('Control+t');
  await page.waitForTimeout(1300);
  await menu.superficie.screenshot({ path: `${SHOTS}/basso.png` });
});

test('anteprime sullo schermo vero', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  const b = await page.locator('#edit').boundingBox();
  await page.locator('#edit').click();
  await page.locator('#edit').evaluate((e) => { const r = document.createRange(); r.setStart(e.firstChild, 6); r.setEnd(e.firstChild, 80); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await page.mouse.click(b.x + 80, b.y + 34, { button: 'right' });
  const taglia = menu.icona('cut');
  await expect(taglia).toBeAttached();
  if (!(await taglia.isVisible())) await menu.piu.click();
  schermo('taglia-prima');
  await taglia.hover();
  await page.waitForTimeout(500);
  schermo('taglia-passaggio');
  await menu.tastiera.press('Escape');
  await page.locator('#banner').scrollIntoViewIfNeeded();
  await page.locator('#banner').click({ button: 'right' });
  const nas = menu.icona('hideBox');
  await expect(nas).toBeAttached();
  if (!(await nas.isVisible())) await menu.piu.click();
  await nas.hover();
  await page.waitForTimeout(500);
  schermo('nascondi-passaggio');
  await menu.tastiera.press('Escape');
  await page.locator('#vai').click({ button: 'right' });
  await menu.icona('openTab').hover();
  await page.waitForTimeout(500);
  schermo('apri-passaggio');
});

test('conferma e combinazione ripetuta, cronologia AI e Bacheca', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    for (const id of ['a1', 'a2']) await globalThis.SN_SEGNALAZIONI_MIE.registra({ id, testo: `Segnalazione ${id}`, stato: 'non_partita', creataIl: '2026-10-04T10:00:00Z' });
  });
  await usa(app, { remove: 'Alt+R' });
  const page = await openTab('filo://board/board.html#segnalazioni');
  await page.locator('#bdMie .bd-mia-titolo').first().hover();
  await premi(app, ['R', ['alt']]);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/bacheca-conferma.png` });
  await premi(app, ['R', ['alt']]);
  await premi(app, ['R', ['alt']]);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${SHOTS}/bacheca-conferma2.png` });
  console.log('restano', await app.evaluate(async () => (await globalThis.SN_SEGNALAZIONI_MIE.elenco()).length));
});

test('Preferenze: anteprima spenta e il campo dell attesa; azzera senza conti; ripristina', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html#sec-menu-icone');
  await usa(app, { share: 'Alt+K' });
  const c = pref.locator('#menuIconeAnteprimaAccesa');
  await c.uncheck();
  await pref.waitForTimeout(500);
  console.log('campo attesa visibile', await pref.locator('#menuIconeAnteprima').isVisible(), 'attivo', await pref.locator('#menuIconeAnteprima').isEnabled());
  await pref.locator('#menuIconeAzzera').click();
  await pref.waitForTimeout(500);
  console.log('azzera senza conti:', await pref.locator('#menuIconeAzzera').textContent());
  await pref.locator('#scorciatoieRipristina').click();
  await pref.waitForTimeout(800);
  console.log('dopo ripristina', JSON.stringify((await imp(app)).combinazioni));
});
