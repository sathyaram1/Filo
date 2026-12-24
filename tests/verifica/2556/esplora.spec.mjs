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
  <div id="banner" class="ads" style="width:300px;height:90px;background:#cde">un riquadro pubblicitario</div>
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
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const scrivi = (app, t) => app.evaluate(({ clipboard }, x) => clipboard.writeText(x), t);
const avvisi = (shell) => shell.locator('#shell-notifs > .shell-notif').allTextContents();
const usi = (app) => app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_icon_usi')).sn_icon_usi?.conti || {});
const schermo = (nome) => { try { execFileSync('scrot', ['-o', `${SHOTS}/${nome}.png`]); } catch (e) { console.log('scrot', e.message.slice(0, 200)); } };

test('due combinazioni con un intervallo umano', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  await usa(app, { share: 'Alt+K', saveForLater: 'Alt+Y' });
  await page.locator('#vai').hover();
  for (const ms of [20, 60, 100, 150]) {
    await scrivi(app, 'x');
    await app.evaluate(async ({ BrowserWindow }, gap) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      wc.focus();
      const giu = (keyCode) => { for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode, modifiers: ['alt'] }); };
      giu('K');
      await new Promise((r) => setTimeout(r, gap));
      giu('Y');
    }, ms);
    await page.waitForTimeout(1500);
    console.log(ms, 'ms: appunti', await appunti(app), JSON.stringify(await usi(app)), await avvisi(shell));
    await page.waitForTimeout(2500);
  }
  // menu aperto e chiuso senza muovere il puntatore, poi combinazione; e tasto singolo nel menu
  const menu = menuDi(page);
  await page.locator('#altro').click({ button: 'right' });
  await expect(menu.icona('share')).toBeVisible();
  await menu.tastiera.press('Escape');
  await expect(menu.locator('.sn-menu')).toHaveCount(0);
  await scrivi(app, 'x');
  await premi(app, ['K', ['alt']]);
  await page.waitForTimeout(1000);
  console.log('dopo un menu chiuso, senza muovere:', await appunti(app), await avvisi(shell));
  const prima = await usi(app);
  await page.locator('#altro').click({ button: 'right' });
  await expect(menu.icona('share')).toBeVisible();
  await menu.tastiera.press('p');
  await page.waitForTimeout(800);
  console.log('tasto singolo', JSON.stringify(prima), JSON.stringify(await usi(app)));
  // zoom e scorrimento senza muovere il mouse
  await page.locator('#vai').hover();
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents.setZoomFactor(1.5); });
  await page.waitForTimeout(500);
  const sotto = await page.evaluate(() => { let r = ''; for (const id of ['vai', 'altro', 'testo']) { const b = document.getElementById(id).getBoundingClientRect(); r += `${id}:${Math.round(b.top)}-${Math.round(b.bottom)} `; } return r; });
  await page.locator('#altro').hover();
  await scrivi(app, 'x');
  await premi(app, ['K', ['alt']]);
  await page.waitForTimeout(800);
  console.log('zoom 1.5 su altro:', await appunti(app), sotto);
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
  await taglia.hover();
  await page.waitForTimeout(700);
  schermo('taglia-passaggio');
  await menu.tastiera.press('Escape');
  await page.locator('#campo').evaluate((t) => { t.focus(); t.setSelectionRange(4, 25); });
  const c = await page.locator('#campo').boundingBox();
  await page.mouse.click(c.x + 80, c.y + 14, { button: 'right' });
  await expect(taglia).toBeAttached();
  if (!(await taglia.isVisible())) await menu.piu.click();
  await taglia.hover();
  await page.waitForTimeout(700);
  schermo('taglia-campo');
  await menu.tastiera.press('Escape');
  await page.locator('#banner').click({ button: 'right' });
  const nas = menu.icona('hideBox');
  await expect(nas).toBeAttached();
  if (!(await nas.isVisible())) await menu.piu.click();
  await nas.hover();
  await page.waitForTimeout(700);
  schermo('nascondi-passaggio');
  await menu.tastiera.press('Escape');
  await page.locator('#vai').click({ button: 'right' });
  await menu.icona('openTab').hover();
  await page.waitForTimeout(700);
  schermo('apri-passaggio');
});

test('home e altre pagine di Filo: anteprima vera di Togli', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab('filo://newtab/');
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_add_timer', label: 'Pasta', seconds: 600 }));
  const carta = page.locator('.dash-carta', { hasText: 'Pasta' });
  await expect(carta).toHaveCount(1);
  await page.waitForTimeout(800);
  await carta.click({ button: 'right' });
  const menu = menuDi(page);
  const t = menu.locator('.sn-menu-griglia [aria-label*="Togli il timer"]').first();
  await t.hover();
  await page.waitForTimeout(700);
  schermo('home-togli-passaggio');
  await t.click({ button: 'right' });
  await page.waitForTimeout(300);
  schermo('home-togli-menu');
});
