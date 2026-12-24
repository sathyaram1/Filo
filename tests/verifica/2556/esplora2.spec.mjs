import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '../../.shots/v2556');
mkdirSync(SHOTS, { recursive: true });
const SITO = `<!doctype html><html><head><title>Prova</title></head>
  <body style="margin:0;padding:40px;font:18px Georgia;background:#fdf6e3;height:3000px">
  <p id="testo">Un paragrafo di prova, con qualche parola in più da selezionare.</p>
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p>
  <textarea id="campo" style="width:420px;height:90px;font:18px Georgia">Una frase scritta nel campo, da tagliare, che va a capo perché è lunga abbastanza.</textarea>
  <br><img id="img" width="160" height="90" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='90'><rect width='160' height='90' fill='teal'/></svg>">
  </body></html>`;
const schermo = (nome) => { try { execFileSync('import', ['-window', 'root', resolve(SHOTS, nome)], { timeout: 15000 }); } catch (e) { console.log('SCHERMO', String(e).slice(0, 200)); } };
const conti = (app) => app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_icon_usi')).sn_icon_usi || null);
const tema = (app, t) => app.evaluate((_e, theme) => globalThis.__filoHandlers.applySettingsUpdate({ theme }), t);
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

test('anteprima taglia a schermo, chiaro e scuro; conti col clic vero', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  const b = await page.locator('#campo').boundingBox();
  for (const t of ['light', 'dark']) {
    await tema(app, t);
    await page.locator('#campo').evaluate((x) => { x.focus(); x.setSelectionRange(4, 60); });
    await page.mouse.click(b.x + 100, b.y + 14, { button: 'right' });
    const taglia = menu.icona('cut');
    await expect(taglia).toBeAttached();
    if (!(await taglia.isVisible())) await menu.piu.click();
    await taglia.hover();
    await expect(menu.locator('.sn-menu-velo')).toHaveCount(1);
    await page.waitForTimeout(400);
    schermo(`taglia-schermo-${t}.png`);
    if (t === 'dark') {
      await taglia.click();
      await expect(page.locator('#campo')).not.toHaveValue(/scritta nel campo/);
      console.log('CONTI', JSON.stringify(await conti(app)));
    } else await page.keyboard.press('Escape');
  }
  await page.locator('#img').click({ button: 'right' });
  const ids = await menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [data-sn-icon-id]').evaluateAll((l) => l.map((e) => [e.dataset.snIconId, e.getAttribute('aria-label')]));
  console.log('IMG', JSON.stringify(ids));
  await page.keyboard.press('Escape');
  await tema(app, 'light');
  await page.locator('#vai').click({ button: 'right' });
  await menu.icona('openTab').hover();
  await page.waitForTimeout(700);
  schermo('scheda-nuova-schermo.png');
});

test('anteprima e combinazione su una riga di Filo (cronologia), conferma, tasto destro sulla riga in Preferenze', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    const ora = Date.now();
    await globalThis.chrome.storage.local.set({ savedPages: [{ id: 'a', url: 'https://example.com/a', title: 'Pagina A', favicon: '', thumbnail: '', savedAt: new Date(ora).toISOString() }] });
    await globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'np', testo: 'Il tasto Salva non salva', stato: 'non_partita', creataIl: '2026-10-04T10:00:00Z' });
  });
  const page = await openTab('filo://board/board.html#segnalazioni');
  const menu = menuDi(page);
  await page.locator('#bdMie .bd-mia-titolo').first().click({ button: 'right' });
  const voci = await menu.locator('.sn-menu-griglia [data-sn-icon-id]').evaluateAll((l) => l.map((e) => [e.dataset.snIconId, e.getAttribute('aria-label')]));
  console.log('BOARD', JSON.stringify(voci));
  const togli = menu.locator('.sn-menu-griglia [aria-label*="Togli"]').first();
  await togli.hover();
  await page.waitForTimeout(600);
  console.log('velo', await menu.locator('.sn-menu-velo').count());
  schermo('board-togli.png');
  await togli.click({ button: 'right' });
  await page.waitForTimeout(400);
  schermo('board-icona-togli.png');
  console.log('SUB', (await menu.sottomenu.innerText()).replace(/\n/g, ' / '));
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { share: 'Alt+J', copy: 'G I', delete: 'Ctrl+Shift+Y' } }, { scelta: true }));
  for (const t of ['light', 'dark']) {
    await tema(app, t);
    const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
    const riga = pref.locator('#scorciatoieFilo [data-combinazione="share"]');
    await riga.scrollIntoViewIfNeeded();
    await pref.waitForTimeout(500);
    schermo(`pref-${t}.png`);
    if (t === 'light') {
      await riga.click({ button: 'right', position: { x: 8, y: 8 } });
      const m = menuDi(pref);
      await pref.waitForTimeout(500);
      schermo('pref-tasto-destro.png');
      console.log('PREF MENU', JSON.stringify(await m.locator('.sn-menu [aria-label], .sn-menu .sn-menu-item').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label') || e.textContent.trim()))));
      await pref.keyboard.press('Escape');
    }
  }
  // Fuori dalla pagina, o dove non c'è l'azione.
});

test('scorciatoia di serie rimessa quando il tasto è di una combinazione', async ({ app, openTab }) => {
  const set = (p) => app.evaluate(async (_e, x) => { try { return JSON.stringify(await globalThis.__filoHandlers.applySettingsUpdate(x, { scelta: true })).slice(0, 300); } catch (e) { return 'ERR ' + e.message; } }, p);
  const leggi = () => app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); return JSON.stringify([s.combinazioni, s.scorciatoie]); });
  await openTab('filo://newtab/');
  const fai = (chiave, valore) => app.evaluate(async (_e, x) => JSON.stringify(await globalThis.__filoHandlers.executeFiloAction(x, { confirmed: true })).slice(0, 400), { type: 'IMPOSTA_PREFERENZA', chiave, valore });
  console.log('1', await fai('scorciatoia', 'Spiega: Alt+Y'));
  console.log('2', await fai('combinazione_tasto_destro', 'Condividi: Alt+E'));
  console.log(await leggi());
  console.log('3', await fai('scorciatoia', 'Spiega: di serie'));
  console.log(await leggi());
  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const riga = pref.locator('#scorciatoieFilo [data-azione]', { hasText: 'Spiega' }).first();
  console.log('RIGA', (await riga.innerHTML()).slice(0, 900));
  const rip = riga.locator('.sc-ripristina');
  if (await rip.isVisible()) await rip.click();
  await pref.waitForTimeout(600);
  console.log('RIGA dopo', await riga.innerText(), await leggi());
  await pref.screenshot({ path: resolve(SHOTS, 'ripristina-presa.png') });
  // la spiegazione anteprima spenta
  await openTab('filo://newtab/');
  for (const v of ['spenta', 'no', 'mai', 'spegni', 'disattivata', '0']) console.log('ANT', v, await fai('menu_icone_anteprima', v));
  console.log(await set({}));
});

test('la scheda nuova nasce dove il segno lo dice, e l\'anteprima non resta', async ({ app, shell, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  await openTab('filo://history/history.html');
  await openTab('filo://downloads/downloads.html');
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => t.view.webContents.getURL() === u).id);
  }, page.url());
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  await menu.icona('openTab').hover();
  const segno = shell.locator('.link-posto');
  await expect(segno).toBeVisible();
  console.log('SEGNO', JSON.stringify(await segno.boundingBox()));
  schermo('posto-scheda-tre.png');
  await menu.icona('openTab').click();
  await page.waitForTimeout(800);
  await expect(segno).toBeHidden();
  const tabs = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => t.view.webContents.getURL()));
  console.log('TABS', JSON.stringify(tabs));
  schermo('posto-scheda-dopo.png');
  // Combinazione col puntatore fuori dalla pagina
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { share: 'Alt+J' } }, { scelta: true }));
  await page.mouse.move(300, 900);
  await premi(app, ['J', ['alt']]);
  await page.waitForTimeout(500);
  schermo('cenno.png');
  // ripetuta tenendo premuto
  await premi(app, ['J', ['alt']], ['J', ['alt']], ['J', ['alt']]);
  await page.waitForTimeout(500);
  console.log('NOTIF', await shell.locator('#shell-notifs').innerText().catch(() => ''));
});
