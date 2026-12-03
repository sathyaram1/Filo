// Verifica #1265, giro 1: le strade vicine a quelle della segnalazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { EDITOR, apriDocConStrumenti, apriImpostazioni, seminaStrumenti } from '../../helpers/strumentiEditor.mjs';

const SHOTS = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'), 'tests', '.shots');
const PREFERENZE = 'filo://preferences/preferences.html';

function premi(app, keyCode, modifiers = []) {
  return app.evaluate(({ BrowserWindow }, o) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
    t.view.webContents.sendInputEvent({ type: 'keyDown', keyCode: o.keyCode, modifiers: o.modifiers });
    t.view.webContents.sendInputEvent({ type: 'keyUp', keyCode: o.keyCode, modifiers: o.modifiers });
  }, { keyCode, modifiers });
}
const scelte = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).scorciatoie || {});
const chiedi = (app, valore) => app.evaluate((_e, v) => globalThis.SN_EXECUTE_FILO_ACTION(
  { type: 'IMPOSTA_PREFERENZA', chiave: 'scorciatoia', valore: v }, { sender: null }), valore);
const riga = (page, id) => page.locator(`#scorciatoieFilo .sc-riga[data-azione="${id}"]`);
const tasti = (page, id) => riga(page, id).locator('.sc-tasti');
const errore = (page, id) => riga(page, id).locator('.sc-errore');
const rip = (page, id) => riga(page, id).locator('.sc-ripristina');

test('A ripristino in parte riuscito: i motivi restano accanto alle righe rimaste', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Aiuto: Alt+Shift+K')).executed).toBe(true);
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  expect((await chiedi(app, 'Traduci: Alt+E')).executed).toBe(true);
  await seminaStrumenti(app, ['word-count'], { 'word-count': { shortcut: 'Alt+T' } });
  await expect.poll(() => app.evaluate(() => globalThis.SN_TASTI.rifiutoScorciatoiaFilo('translate-selection', 'Alt+T')?.tipo || '')).toBe('presa');
  const page = await openTab(PREFERENZE);
  await expect(tasti(page, 'open-help-sidebar')).toHaveText('Alt+Shift+K');
  await page.locator('#scorciatoieRipristina').click();
  await expect(tasti(page, 'open-help-sidebar')).toHaveText('Alt+H');
  await expect(errore(page, 'translate-selection')).toContainText('strumenti dell\'Editor');
  await expect(errore(page, 'explain-selection')).toContainText('«Traduci»');
  await page.waitForTimeout(2000);
  await expect(errore(page, 'translate-selection')).toBeVisible();
  await expect(errore(page, 'explain-selection')).toBeVisible();
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'verifica-1265-A.png') });
});

test('B ↺, tasto destro e chat su una riga il cui tasto di serie lo tiene un\'altra azione', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  expect((await chiedi(app, 'Traduci: Alt+E')).executed).toBe(true);
  const page = await openTab(PREFERENZE);
  await expect(tasti(page, 'explain-selection')).toHaveText('Alt+Shift+E');
  await rip(page, 'explain-selection').click();
  await expect(errore(page, 'explain-selection')).toContainText('«Traduci»');
  await expect(tasti(page, 'explain-selection')).toHaveText('Alt+Shift+E');
  await expect(page.locator('#scorciatoieHint')).not.toHaveClass(/sn-show/);
  await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'verifica-1265-B.png') });
  await tasti(page, 'explain-selection').click({ button: 'right' });
  const voci = menuDi(page).locator('.sn-menu .sn-menu-item');
  await voci.filter({ hasText: 'Rimetti Alt+E' }).click();
  await expect(errore(page, 'explain-selection')).toContainText('«Traduci»');
  const r = await chiedi(app, 'Spiega: di serie');
  expect(r.executed).toBe(false);
  expect(JSON.stringify(r.output)).toContain('«Traduci»');
  expect(await scelte(app)).toMatchObject({ 'explain-selection': 'Alt+Shift+E', 'translate-selection': 'Alt+E' });
});

test('C mentre una riga ascolta, il primo clic su «Ripristina i tasti di serie» e il tasto destro su un\'altra riga fanno la loro cosa', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  const page = await openTab(PREFERENZE);
  await expect(tasti(page, 'explain-selection')).toHaveText('Alt+Shift+E');
  await tasti(page, 'translate-selection').click();
  await expect(riga(page, 'translate-selection')).toHaveClass(/sc-registra/);
  await page.locator('#scorciatoieRipristina').click();
  await expect(tasti(page, 'explain-selection')).toHaveText('Alt+E');
  await expect.poll(async () => (await scelte(app))['explain-selection'] || '').toBe('');

  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  await expect(tasti(page, 'explain-selection')).toHaveText('Alt+Shift+E');
  await tasti(page, 'translate-selection').click();
  await expect(riga(page, 'translate-selection')).toHaveClass(/sc-registra/);
  await tasti(page, 'explain-selection').click({ button: 'right' });
  const voci = menuDi(page).locator('.sn-menu .sn-menu-item');
  await voci.filter({ hasText: 'Rimetti Alt+E' }).click();
  await expect(tasti(page, 'explain-selection')).toHaveText('Alt+E');
  // Il ↺ della riga stessa che ascolta.
  expect((await chiedi(app, 'Traduci: Alt+Shift+T')).executed).toBe(true);
  await expect(tasti(page, 'translate-selection')).toHaveText('Alt+Shift+T');
  await tasti(page, 'translate-selection').click();
  await expect(riga(page, 'translate-selection')).toHaveClass(/sc-registra/);
  await rip(page, 'translate-selection').click();
  await expect(tasti(page, 'translate-selection')).toHaveText('Alt+T');
});

test('E il ↺ della riga stessa che ascolta', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Traduci: Alt+Shift+T')).executed).toBe(true);
  const page = await openTab(PREFERENZE);
  await expect(tasti(page, 'translate-selection')).toHaveText('Alt+Shift+T');
  const box = async () => JSON.stringify(await rip(page, 'translate-selection').boundingBox());
  const prima = await box();
  await tasti(page, 'translate-selection').click();
  await expect(riga(page, 'translate-selection')).toHaveClass(/sc-registra/);
  const durante = await box();
  const visibile = await rip(page, 'translate-selection').isVisible();
  await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'verifica-1265-E.png') });
  // mousedown da solo: cosa succede alla riga
  const b = await rip(page, 'translate-selection').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  const dopoDown = await box();
  const sottoIlMouse = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [b.x + b.width / 2, b.y + b.height / 2]);
  await page.mouse.up();
  await page.waitForTimeout(500);
  const testo = await tasti(page, 'translate-selection').textContent();
  console.log(JSON.stringify({ prima, durante, visibile, dopoDown, sottoIlMouse, testo }));
  await rip(page, 'translate-selection').click();
  const testo2 = await tasti(page, 'translate-selection').textContent();
  console.log('dopo il secondo clic', testo2);
  await expect(tasti(page, 'translate-selection')).toHaveText('Alt+T');
});

test('D tasti funzione: uno strumento dell\'Editor su F2 ferma «Aiuto: F2», e l\'Aiuto su F8 ferma lo strumento su F8', async ({ app, openTab }) => {
  const page = await openTab(EDITOR);
  await apriDocConStrumenti(app, page, ['word-count']);
  await apriImpostazioni(page, 'word-count');
  await page.locator('#cfgShortcut').focus();
  await premi(app, 'F2');
  await expect(page.locator('#cfgShortcut')).toHaveValue('F2');
  await page.click('#cfgSave');
  await expect(page.locator('#overlay')).toBeHidden();

  await expect.poll(async () => {
    const r = await chiedi(app, 'Aiuto: F2');
    return r.executed ? 'accettata' : JSON.stringify(r.output);
  }).toContain('strumenti dell');

  const pref = await openTab(PREFERENZE);
  await tasti(pref, 'open-help-sidebar').click();
  await premi(app, 'F2');
  await expect(errore(pref, 'open-help-sidebar')).toContainText('strumenti dell');
  await premi(app, 'F8');
  await expect(tasti(pref, 'open-help-sidebar')).toHaveText('F8');

  await page.bringToFront();
  const editor = await openTab(EDITOR);
  await apriImpostazioni(editor, 'word-count');
  await editor.fill('#cfgShortcut', 'F8');
  await editor.click('#cfgSave');
  await expect(editor.locator('#cfgShortcutTaken')).toContainText('Aiuto');
});
