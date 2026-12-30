// #842 — Spiega, Traduci, Salva per dopo e Aiuto si cambiano: in Preferenze premendo i tasti nuovi, o chiedendolo a
// Filo. I tasti arrivano come quelli veri (sendInputEvent sul webContents a fuoco), quindi passano dal main come una
// pressione dell'utente: è lì che una scorciatoia vecchia o presa farebbe la cosa sbagliata.

import { test, expect, argomentiScala } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { statoDi } from './helpers/riquadri.mjs';
import { accantoAperta } from './helpers/chatAccanto.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { EDITOR, apriDocConStrumenti, apriImpostazioni, seminaStrumenti, strumentiSalvati } from './helpers/strumentiEditor.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(APP_ROOT, 'tests', '.shots');
const PREFERENZE = 'filo://preferences/preferences.html';
const { buildExportZip } = createRequire(import.meta.url)('../src/main/services/exportData.js');

const TESTO = `<!doctype html><html><body style="margin:0;padding:16px;font:16px sans-serif">
  <p id="testo">Una frase abbastanza lunga da poterla selezionare, spiegare e tradurre.</p>
  <script>
    window.__visti = [];
    addEventListener('keydown', (e) => { if (e.altKey || e.ctrlKey) window.__visti.push(e.key.toLowerCase()); }, true);
  </script>
</body></html>`;

// Sui siti il riquadro sta in uno shadow root chiuso (#1071): il titolo si legge dal mondo dei content script.
const titolo = async (app, page) => (await statoDi(app, page, '.sn-popup .sn-popup-title'))?.testo || '';

function premi(app, keyCode, modifiers = []) {
  return app.evaluate(({ BrowserWindow }, o) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
    const wc = t.view.webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: o.keyCode, modifiers: o.modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode: o.keyCode, modifiers: o.modifiers });
  }, { keyCode, modifiers });
}

const quanteSchede = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w._filoTabs.tabs.length;
});

const scelte = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).scorciatoie || {});

const chiedi = (app, valore) => app.evaluate((_e, v) => globalThis.SN_EXECUTE_FILO_ACTION(
  { type: 'IMPOSTA_PREFERENZA', chiave: 'scorciatoia', valore: v }, { sender: null }), valore);

function seleziona(page, selettore) {
  return page.evaluate((sel) => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector(sel));
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(range);
  }, selettore);
}

const tastiDellaRiga = (page, id) => page.locator(`#scorciatoieFilo .sc-riga[data-azione="${id}"] .sc-tasti`);

test('in Preferenze Traduci si cambia premendo i tasti; un tasto preso o di un\'altra azione si rifiuta col motivo', async ({ app, openTab }) => {
  const page = await openTab(PREFERENZE);
  await expect(page.locator('#scorciatoieFilo .sc-riga')).toHaveCount(4);
  await expect(tastiDellaRiga(page, 'translate-selection')).toHaveText('Alt+T');
  const schedePrima = await quanteSchede(app);

  const riga = page.locator('#scorciatoieFilo .sc-riga[data-azione="translate-selection"]');
  await tastiDellaRiga(page, 'translate-selection').click();
  await expect(riga).toHaveClass(/sc-registra/);
  await expect(tastiDellaRiga(page, 'translate-selection')).toHaveText('Premi i tasti…');
  // L'ascolto lo sa anche il main, che allora lascia arrivare alla pagina i tasti che prende per sé.
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
    return (t.view.webContents._filoRegistraTastiFino || 0) > Date.now();
  })).toBe(true);

  const errore = riga.locator('.sc-errore');
  // Ctrl+T non apre una scheda: dice perché non si può.
  await premi(app, 'T', ['control']);
  await expect(errore).toContainText('apre una scheda nuova');
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('#sec-scorciatoie').scrollIntoViewIfNeeded();
  await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'preferenze-scorciatoie-rifiuto.png') });
  // #545.5: con Shift è lo stesso tasto della shell.
  await premi(app, 'T', ['control', 'shift']);
  await expect(errore).toContainText('Ctrl+Shift+T');
  await premi(app, 'E', ['alt']);
  await expect(errore).toContainText('«Spiega»');
  await premi(app, 'Y');
  await expect(errore).toContainText('Ctrl o Alt');
  expect(await quanteSchede(app)).toBe(schedePrima);
  expect((await scelte(app))['translate-selection'] || '').toBe('');

  await premi(app, 'Y', ['control', 'shift']);
  await expect(tastiDellaRiga(page, 'translate-selection')).toHaveText('Ctrl+Shift+Y');
  await expect(riga).toHaveClass(/sc-cambiata/);
  await expect(riga).not.toHaveClass(/sc-registra/);
  await expect(errore).toBeHidden();
  await expect.poll(async () => (await scelte(app))['translate-selection']).toBe('Ctrl+Shift+Y');
  // Finito l'ascolto, il main torna a prendersi i suoi tasti.
  expect(await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
    return (t.view.webContents._filoRegistraTastiFino || 0) > Date.now();
  })).toBe(false);

  await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'preferenze-scorciatoie.png') });
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: 'scuro' }, { sender: null }));
  await expect(page.locator('html')).toHaveAttribute('data-sn-theme', 'dark');
  await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'preferenze-scorciatoie-scuro.png') });
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: 'chiaro' }, { sender: null }));

  // Esc lascia quella di prima.
  await tastiDellaRiga(page, 'explain-selection').click();
  await premi(app, 'Escape');
  await expect(tastiDellaRiga(page, 'explain-selection')).toHaveText('Alt+E');

  // Tasto destro sulla riga: cambiarla e rimetterla, come i tasti della riga.
  await tastiDellaRiga(page, 'translate-selection').click({ button: 'right' });
  const voci = menuDi(page).locator('.sn-menu .sn-menu-item');
  await expect(voci.filter({ hasText: 'Cambia la scorciatoia di «Traduci»' })).toHaveCount(1);
  await voci.filter({ hasText: 'Torna alla partenza' }).click();
  await expect(tastiDellaRiga(page, 'translate-selection')).toHaveText('Alt+T');
  await expect.poll(async () => (await scelte(app))['translate-selection']).toBe('');

  // ↺ e «Ripristina i tasti di serie».
  expect((await chiedi(app, 'Aiuto: Alt+Shift+K')).executed).toBe(true);
  await expect(tastiDellaRiga(page, 'open-help-sidebar')).toHaveText('Alt+Shift+K');
  await page.locator('#scorciatoieFilo .sc-riga[data-azione="open-help-sidebar"] .sc-ripristina').click();
  await expect(tastiDellaRiga(page, 'open-help-sidebar')).toHaveText('Alt+H');
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  await expect(tastiDellaRiga(page, 'explain-selection')).toHaveText('Alt+Shift+E');
  await page.locator('#scorciatoieRipristina').click();
  await expect(tastiDellaRiga(page, 'explain-selection')).toHaveText('Alt+E');
  await expect.poll(async () => Object.values(await scelte(app)).filter(Boolean)).toEqual([]);
});

test('cambiata Traduci, la nuova funziona su un sito e su una pagina interna e la vecchia arriva alla pagina', async ({ app, openTab, testServer }) => {
  const r = await chiedi(app, 'Traduci: Ctrl+Maiusc+Y');
  expect(r.executed).toBe(true);

  const page = await testServer.openReady(openTab, TESTO);
  await page.locator('#testo').click();
  await seleziona(page, '#testo');
  await premi(app, 'T', ['alt']);
  // La vecchia non è più di Filo: la vede la pagina, e la traduzione non parte.
  await expect.poll(() => page.evaluate(() => window.__visti)).toContain('t');
  await page.waitForTimeout(800);
  expect(await titolo(app, page)).toBe('');

  await premi(app, 'Y', ['control', 'shift']);
  await expect.poll(() => titolo(app, page), { timeout: 8000 }).toBe('Traduzione');
  expect(await page.evaluate(() => window.__visti)).not.toContain('y');

  const interna = await openTab('filo://options/altro.html');
  await interna.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1', null, { timeout: 8000 });
  await expect(interna.locator('#shortcutsList')).toContainText('Ctrl+Shift+Y — Traduci');
  await expect(interna.locator('#shortcutsList')).not.toContainText('Fase 2');
  await seleziona(interna, '#h-blocklist');
  await premi(app, 'Y', ['control', 'shift']);
  await expect.poll(() => titolo(app, interna), { timeout: 8000 }).toBe('Traduzione');
});

test('il menu del tasto destro e Altro dicono il tasto scelto; un tasto preso chiesto a Filo si rifiuta', async ({ app, openTab, testServer }) => {
  const rifiutata = await chiedi(app, 'Aiuto: Ctrl+T');
  expect(rifiutata.executed).toBe(false);
  expect(rifiutata.output.error).toContain('apre una scheda nuova');

  const altro = await openTab('filo://options/altro.html');
  await expect(altro.locator('#shortcutsList')).toContainText('Alt+H — Chiedi a Filo');

  expect((await chiedi(app, 'Aiuto: Alt+Shift+K')).executed).toBe(true);
  // Altro, già aperta, segue il cambio.
  await expect(altro.locator('#shortcutsList')).toContainText('Alt+Shift+K — Chiedi a Filo');

  const page = await testServer.openReady(openTab, TESTO);
  await page.locator('#testo').click({ button: 'right' });
  // A icone (#2555): la scorciatoia di Aiuto sta sotto il nome, nella riga del nome, passando sull'icona.
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  const aiuto = menu.voce('Chiedi a Filo').first();
  if (!(await aiuto.isVisible())) await menu.piu.click();
  await aiuto.hover();
  await expect(menu.nome).toContainText('Alt+Shift+K');
  await expect(menu.nome).not.toContainText('Alt+H');
  await page.keyboard.press('Escape');

  await premi(app, 'K', ['alt', 'shift']);
  // Su un sito l'Aiuto è la chat della home accanto alla pagina (#2259).
  await expect.poll(() => accantoAperta(app), { timeout: 8000 }).toBe(true);

  // «Rimetti di serie» chiesto a Filo: Alt+H torna di Filo.
  expect((await chiedi(app, 'tutte di serie')).executed).toBe(true);
  await expect(altro.locator('#shortcutsList')).toContainText('Alt+H — Chiedi a Filo');
});

test('la scorciatoia scelta resta dopo aver chiuso e riaperto Filo', async ({ testServer }) => {
  const userData = cartellaTemporanea('filo-scorciatoie-');
  const lancia = async () => {
    const app = await electron.launch({
      args: [...argomentiScala, '.'], cwd: APP_ROOT,
      env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
    });
    const shell = await primaFinestra(app);
    return { app, shell };
  };
  const apri = async ({ app, shell }) => {
    const url = testServer.html(TESTO);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let page = null;
    await expect.poll(() => {
      page = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } }) || null;
      return !!page;
    }, { timeout: 20_000 }).toBe(true);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 20_000 });
    return page;
  };
  let filo = await lancia();
  try {
    await expect.poll(() => filo.app.evaluate(() => typeof globalThis.SN_EXECUTE_FILO_ACTION)).toBe('function');
    expect((await chiedi(filo.app, 'Traduci: Ctrl+Shift+Y')).executed).toBe(true);
    await expect.poll(async () => (await scelte(filo.app))['translate-selection']).toBe('Ctrl+Shift+Y');
  } finally {
    await filo.app.close();
  }
  filo = await lancia();
  try {
    const page = await apri(filo);
    await page.locator('#testo').click();
    await seleziona(page, '#testo');
    await premi(filo.app, 'T', ['alt']);
    await expect.poll(() => page.evaluate(() => window.__visti)).toContain('t');
    await premi(filo.app, 'Y', ['control', 'shift']);
    await expect.poll(() => titolo(filo.app, page), { timeout: 8000 }).toBe('Traduzione');
  } finally {
    await filo.app.close();
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

// Verifica #842: la combinazione di uno strumento dell'Editor non va a una delle quattro, che la prenderebbero prima
// dello strumento; e gli strumenti rifiutano il microfono delle chat come le quattro. Gli strumenti stanno nel pannello
// di destra e le loro scorciatoie nel main (#1433).
test('una combinazione già data a uno strumento dell\'Editor si rifiuta per Traduci, a parole e in Preferenze', async ({ app, openTab }) => {
  const editor = await openTab('filo://editor/editor.html');
  await expect(editor.locator('#doc')).toBeVisible();
  await apriImpostazioni(editor, 'word-count');
  await editor.fill('#cfgShortcut', 'Ctrl+Shift+Spazio');
  await editor.click('#cfgSave');
  await expect(editor.locator('#cfgShortcutTaken')).toContainText('microfono');
  await editor.fill('#cfgShortcut', 'Ctrl+Shift+Y');
  await editor.click('#cfgSave');
  await expect(editor.locator('#overlay')).toBeHidden();
  await expect.poll(async () => ((await strumentiSalvati(app))?.config?.['word-count'] || {}).shortcut).toBe('Ctrl+Shift+Y');

  const r = await chiedi(app, 'Traduci: Ctrl+Shift+Y');
  expect(r.executed).toBe(false);
  expect(r.output.error).toContain('fra gli strumenti dell\'Editor');

  await editor.click('#doc');
  await premi(app, 'Y', ['control', 'shift']);
  await expect(editor.locator('#overlay')).toBeVisible();
  await editor.keyboard.press('Escape');

  const pref = await openTab(PREFERENZE);
  await tastiDellaRiga(pref, 'translate-selection').click();
  await premi(app, 'Y', ['control', 'shift']);
  const errore = pref.locator('#scorciatoieFilo .sc-riga[data-azione="translate-selection"] .sc-errore');
  await expect(errore).toContainText('fra gli strumenti dell\'Editor');
  expect((await scelte(app))['translate-selection'] || '').toBe('');
});

// #1265 — i sei difetti rimasti dopo #842.
const erroreDellaRiga = (page, id) => page.locator(`#scorciatoieFilo .sc-riga[data-azione="${id}"] .sc-errore`);
const ripristinaDellaRiga = (page, id) => page.locator(`#scorciatoieFilo .sc-riga[data-azione="${id}"] .sc-ripristina`);

test('#1265: rimesse tutte di serie, quella il cui tasto lo tiene un\'azione rimasta lo dice, a parole e in Preferenze', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  expect((await chiedi(app, 'Traduci: Alt+E')).executed).toBe(true);
  await seminaStrumenti(app, ['word-count'], { 'word-count': { shortcut: 'Alt+T' } });
  // Il main segue gli strumenti: Alt+T ora è dello strumento, e Traduci non ci può tornare.
  await expect.poll(() => app.evaluate(() => globalThis.SN_TASTI.rifiutoScorciatoiaFilo('translate-selection', 'Alt+T')?.tipo || '')).toBe('presa');

  const page = await openTab(PREFERENZE);
  await expect(tastiDellaRiga(page, 'explain-selection')).toHaveText('Alt+Shift+E');
  await page.locator('#scorciatoieRipristina').click();
  await expect(erroreDellaRiga(page, 'translate-selection')).toContainText('strumenti dell\'Editor');
  await expect(erroreDellaRiga(page, 'explain-selection')).toContainText('già la scorciatoia di «Traduci»');
  await expect(tastiDellaRiga(page, 'explain-selection')).toHaveText('Alt+Shift+E');
  // Niente è cambiato davvero: accanto al pulsante non compare «Salvato».
  await expect(page.locator('#scorciatoieHint')).not.toHaveClass(/sn-show/);
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'scorciatoie-1265-ripristino.png') });

  const r = await chiedi(app, 'tutte di serie');
  expect(r.executed).toBe(true);
  const detto = JSON.stringify(r.output);
  expect(detto).toContain('«Spiega»: Alt+E è già la scorciatoia di «Traduci»');
  expect(detto).toContain('«Traduci»: Alt+T è già in uso');
  expect(await scelte(app)).toMatchObject({ 'explain-selection': 'Alt+Shift+E', 'translate-selection': 'Alt+E' });
});

// #2817.1 — lo stesso conto a catena vale per un backup che le rimette di serie, e la conferma lo dice prima del sì.
test('#2817.1: un backup che rimette di serie Spiega e Traduci lascia tutte e due dove sono, e la conferma dice perché', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  expect((await chiedi(app, 'Traduci: Alt+E')).executed).toBe(true);
  await seminaStrumenti(app, ['word-count'], { 'word-count': { shortcut: 'Alt+T' } });
  await expect.poll(() => app.evaluate(() => globalThis.SN_TASTI.rifiutoScorciatoiaFilo('translate-selection', 'Alt+T')?.tipo || '')).toBe('presa');

  const cartella = cartellaTemporanea('filo-imp-scorciatoie-');
  const zip = join(cartella, 'scorciatoie.zip');
  // Il tema dice quando l'importazione è arrivata alle impostazioni.
  writeFileSync(zip, buildExportZip({ settings: { theme: 'dark', scorciatoie: { 'explain-selection': '', 'translate-selection': '' } } }));
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
  try {
    const page = await openTab('filo://security/');
    await page.locator('#sec-import-btn').scrollIntoViewIfNeeded();
    await page.locator('#sec-import-btn').click();
    await expect.poll(() => confirmText(page), { timeout: 10_000 }).toContain('scorciatoie.zip');
    const testo = await confirmText(page);
    expect(testo).toContain('La scorciatoia di «Traduci» resta Alt+E, quella dell’archivio non entra. Alt+T è già in uso');
    expect(testo).toContain('La scorciatoia di «Spiega» resta Alt+Shift+E, quella dell’archivio non entra. Alt+E è già la scorciatoia di «Traduci»');
    await page.screenshot({ path: join(SHOTS, 'import-scorciatoie-scartate.png') });
    await clickConfirm(page, 'ok');
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme), { timeout: 10_000 }).toBe('dark');
    // Le due azioni restano su tasti diversi: nessuna finisce sul tasto dell'altra.
    expect(await scelte(app)).toMatchObject({ 'explain-selection': 'Alt+Shift+E', 'translate-selection': 'Alt+E' });
  } finally {
    rmSync(cartella, { recursive: true, force: true });
  }
});

test('#1265: mentre una riga aspetta i tasti, il primo clic su un\'altra riga o sul suo ↺ fa la sua cosa', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  const page = await openTab(PREFERENZE);
  await expect(tastiDellaRiga(page, 'explain-selection')).toHaveText('Alt+Shift+E');
  const riga = (id) => page.locator(`#scorciatoieFilo .sc-riga[data-azione="${id}"]`);

  await tastiDellaRiga(page, 'translate-selection').click();
  await expect(riga('translate-selection')).toHaveClass(/sc-registra/);
  await tastiDellaRiga(page, 'save-for-later').click();
  await expect(riga('save-for-later')).toHaveClass(/sc-registra/);
  await expect(riga('translate-selection')).not.toHaveClass(/sc-registra/);
  await premi(app, 'U', ['control', 'shift']);
  await expect(tastiDellaRiga(page, 'save-for-later')).toHaveText('Ctrl+Shift+U');
  await expect.poll(async () => (await scelte(app))['save-for-later']).toBe('Ctrl+Shift+U');

  await tastiDellaRiga(page, 'translate-selection').click();
  await expect(riga('translate-selection')).toHaveClass(/sc-registra/);
  await ripristinaDellaRiga(page, 'explain-selection').click();
  await expect(tastiDellaRiga(page, 'explain-selection')).toHaveText('Alt+E');
  await expect.poll(async () => (await scelte(app))['explain-selection'] || '').toBe('');
});

test('#1265: con un rifiuto sotto, il ↺ della riga resta in fila con gli altri; Ctrl+Invio si rifiuta col motivo', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  expect((await chiedi(app, 'Traduci: Alt+Shift+T')).executed).toBe(true);
  const page = await openTab(PREFERENZE);
  await expect(tastiDellaRiga(page, 'translate-selection')).toHaveText('Alt+Shift+T');
  const xDelRipristino = async (id) => (await ripristinaDellaRiga(page, id).boundingBox()).x;
  const prima = await xDelRipristino('explain-selection');
  expect(Math.abs(prima - await xDelRipristino('translate-selection'))).toBeLessThan(1);

  await tastiDellaRiga(page, 'translate-selection').click();
  await premi(app, 'T', ['control']);
  await expect(erroreDellaRiga(page, 'translate-selection')).toContainText('apre una scheda nuova');
  expect(Math.abs(await xDelRipristino('translate-selection') - await xDelRipristino('explain-selection'))).toBeLessThan(1);
  expect(Math.abs(await xDelRipristino('explain-selection') - prima)).toBeLessThan(1);
  // Il messaggio sta tutto nella pagina, a capo se serve.
  const err = await erroreDellaRiga(page, 'translate-selection').boundingBox();
  const lista = await page.locator('#scorciatoieFilo').boundingBox();
  expect(err.x + err.width).toBeLessThanOrEqual(lista.x + lista.width + 1);
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'scorciatoie-1265-ripristino-in-fila.png') });

  await premi(app, 'Enter', ['control']);
  await expect(erroreDellaRiga(page, 'translate-selection')).toContainText('invia nelle pagine di Filo');
  await page.keyboard.press('Escape');
  const r = await chiedi(app, 'Traduci: Ctrl+Invio');
  expect(r.executed).toBe(false);
  expect(r.output.error).toContain('invia nelle pagine di Filo');
  expect((await scelte(app))['translate-selection']).toBe('Alt+Shift+T');
});

test('#1265.1: cliccati i tasti di una combinazione lunga, il ↺ della riga non si sposta e il primo clic la rimette di serie', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Traduci: Alt+Shift+T')).executed).toBe(true);
  const page = await openTab(PREFERENZE);
  const tasti = tastiDellaRiga(page, 'translate-selection');
  const rip = ripristinaDellaRiga(page, 'translate-selection');
  await expect(tasti).toHaveText('Alt+Shift+T');
  await rip.scrollIntoViewIfNeeded();
  const xPrima = (await rip.boundingBox()).x;

  await tasti.click();
  await expect(page.locator('#scorciatoieFilo .sc-riga[data-azione="translate-selection"]')).toHaveClass(/sc-registra/);
  await expect(tasti).toHaveText('Premi i tasti…');
  expect(Math.abs((await rip.boundingBox()).x - xPrima), 'il ↺ è scivolato quando la riga ha cominciato ad ascoltare').toBeLessThan(1);
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'scorciatoie-1265-1-in-ascolto.png') });

  await rip.click();
  await expect(tasti).toHaveText('Alt+T');
  await expect.poll(async () => (await scelte(app))['translate-selection'] || '').toBe('');
});

test('#1265.1: con un carattere grande l\'attesa di una combinazione corta non allarga la colonna dei tasti', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  const page = await openTab(PREFERENZE);
  await page.addStyleTag({ content: '#scorciatoieFilo { font-size: 26px; }' });
  await expect(tastiDellaRiga(page, 'explain-selection')).toHaveText('Alt+Shift+E');
  const rip = ripristinaDellaRiga(page, 'explain-selection');
  await rip.scrollIntoViewIfNeeded();
  const xPrima = (await rip.boundingBox()).x;
  await tastiDellaRiga(page, 'translate-selection').click();
  await expect(tastiDellaRiga(page, 'translate-selection')).toHaveText('Premi i tasti…');
  expect(Math.abs((await rip.boundingBox()).x - xPrima), 'il ↺ di Spiega è scivolato quando Traduci ha cominciato ad ascoltare').toBeLessThan(1);
  await page.keyboard.press('Escape');
  await expect(tastiDellaRiga(page, 'translate-selection')).toHaveText('Alt+T');
  expect(Math.abs((await rip.boundingBox()).x - xPrima)).toBeLessThan(1);
});

test('#1265.1: tenuti Ctrl, Alt e Shift mentre Traduci ascolta, il ↺ di Spiega resta fermo e il primo clic lo rimette di serie', async ({ app, openTab }) => {
  expect((await chiedi(app, 'Spiega: Alt+Shift+E')).executed).toBe(true);
  const page = await openTab(PREFERENZE);
  await expect(tastiDellaRiga(page, 'explain-selection')).toHaveText('Alt+Shift+E');
  const rip = ripristinaDellaRiga(page, 'explain-selection');
  await rip.scrollIntoViewIfNeeded();
  const xPrima = (await rip.boundingBox()).x;
  const tasti = tastiDellaRiga(page, 'translate-selection');
  await tasti.click();
  await expect(tasti).toHaveText('Premi i tasti…');
  for (const k of ['Control', 'Alt', 'Shift']) await page.keyboard.down(k);
  try {
    await expect(tasti).toHaveText('Ctrl+Alt+Shift+…');
    mkdirSync(SHOTS, { recursive: true });
    await page.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'scorciatoie-1265-1-modificatori.png') });
    expect(Math.abs((await rip.boundingBox()).x - xPrima), 'il ↺ di Spiega è scivolato coi modificatori tenuti').toBeLessThan(1);
    await rip.click();
  } finally {
    for (const k of ['Shift', 'Alt', 'Control']) await page.keyboard.up(k);
  }
  await expect(tastiDellaRiga(page, 'explain-selection')).toHaveText('Alt+E');
  await expect.poll(async () => (await scelte(app))['explain-selection'] || '').toBe('');
});

test('#1265.1: su Mac ogni voce della barra a cui Electron dà un tasto, mentre una riga ascolta, passa da Filo', async ({ app }) => {
  // Le voci si leggono dalla barra vera del Mac, e il tasto di ogni role lo dice Electron: una voce di sistema nuova
  // col suo tasto (gli strumenti per sviluppatori, #981) fa diventare rossa questa prova finché non passa da Filo.
  const r = await app.evaluate(({ MenuItem }) => {
    const rq = process.mainModule.require;
    const { template } = rq(rq('node:path').join(process.cwd(), 'src/main/menu.js'));
    const tastoDelRole = (role) => new MenuItem({ role }).getDefaultRoleAccelerator() || '';
    const voci = (registrando) => template('darwin', { registrando, aFuoco: () => null }).flatMap((m) => m.submenu || []);
    const conTasto = voci(false).filter((v) => v.role && tastoDelRole(v.role)).map((v) => v.label);
    const inAscolto = voci(true);
    return {
      conTasto,
      restanoRole: inAscolto.filter((v) => v.role && tastoDelRole(v.role)).map((v) => `${v.label} (${v.role})`),
      senzaTasto: conTasto.filter((l) => { const v = inAscolto.find((x) => x.label === l); return !v || !v.accelerator || typeof v.click !== 'function'; }),
      prova: tastoDelRole('toggleDevTools'),
    };
  });
  expect(r.prova, 'Electron non dice più il tasto di un role: la prova va rifatta').not.toBe('');
  expect(r.conTasto).toEqual(expect.arrayContaining(['Copia', 'Incolla', 'Seleziona tutto']));
  expect(r.restanoRole, 'queste voci, mentre una riga ascolta, farebbero la loro cosa invece di essere rifiutate').toEqual([]);
  expect(r.senzaTasto, 'queste voci rifatte non hanno più il loro tasto').toEqual([]);
});

test('#1265: F1 per l\'Aiuto si accetta e apre l\'Aiuto; F5 si rifiuta dicendo che ricarica nei browser', async ({ app, openTab, testServer }) => {
  const pref = await openTab(PREFERENZE);
  await tastiDellaRiga(pref, 'open-help-sidebar').click();
  await premi(app, 'F5');
  await expect(erroreDellaRiga(pref, 'open-help-sidebar')).toContainText('ricarica la pagina');
  await expect(erroreDellaRiga(pref, 'open-help-sidebar')).not.toContainText('mentre scrivi');
  await premi(app, 'F1');
  await expect(tastiDellaRiga(pref, 'open-help-sidebar')).toHaveText('F1');
  await expect.poll(async () => (await scelte(app))['open-help-sidebar']).toBe('F1');
  mkdirSync(SHOTS, { recursive: true });
  await pref.locator('#sec-scorciatoie').screenshot({ path: join(SHOTS, 'scorciatoie-1265-f1.png') });

  const page = await testServer.openReady(openTab, TESTO);
  await page.locator('#testo').click();
  await premi(app, 'F1');
  await expect.poll(() => accantoAperta(app), { timeout: 8000 }).toBe(true);

  const rifiutata = await chiedi(app, 'Spiega: F12');
  expect(rifiutata.executed).toBe(false);
  expect(rifiutata.output.error).toContain('strumenti per sviluppatori');
  expect((await chiedi(app, 'Spiega: F8')).executed).toBe(true);
  await expect.poll(async () => (await scelte(app))['explain-selection']).toBe('F8');
});

test('#1265: uno strumento dell\'Editor su F2, premuto o scritto, parte con F2; F5 si rifiuta col suo motivo', async ({ app, openTab }) => {
  const page = await openTab(EDITOR);
  await apriDocConStrumenti(app, page, ['word-count']);
  await apriImpostazioni(page, 'word-count');
  await page.locator('#cfgShortcut').focus();
  await premi(app, 'F5');
  await expect(page.locator('#cfgShortcutTaken')).toContainText('ricarica la pagina');
  await expect(page.locator('#cfgShortcutHint')).toBeHidden();
  await premi(app, 'F2');
  await expect(page.locator('#cfgShortcut')).toHaveValue('F2');
  await expect(page.locator('#cfgShortcutTaken')).toBeHidden();
  await page.click('#cfgSave');
  await expect(page.locator('#overlay')).toBeHidden();
  await expect.poll(async () => ((await strumentiSalvati(app))?.config?.['word-count'] || {}).tasto).toBe('|F2');

  await page.click('#doc');
  await premi(app, 'F2');
  await expect(page.locator('#overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#overlay')).toBeHidden();

  // Scritta a mano: la stessa regola.
  await apriImpostazioni(page, 'word-count');
  await page.fill('#cfgShortcut', 'F12');
  await page.click('#cfgSave');
  await expect(page.locator('#cfgShortcutTaken')).toContainText('strumenti per sviluppatori');
  await page.fill('#cfgShortcut', 'F2');
  await page.click('#cfgSave');
  await expect(page.locator('#overlay')).toBeHidden();
  await page.click('#doc');
  await page.keyboard.press('F2');
  await expect(page.locator('#overlay')).toBeVisible();
});
