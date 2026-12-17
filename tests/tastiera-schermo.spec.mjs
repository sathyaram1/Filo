// #1982 — la tastiera su schermo: si apre dalla barra laterale, dalla scorciatoia e dalla chat; i suoi tasti scrivono
// nel campo che aveva il fuoco (un sito, la chat della home, l'Aiuto) senza portarglielo via; resta aperta cambiando
// scheda e torna al riavvio dove l'avevi lasciata. La logica dei tasti: tests/unit/tastieraSchermo.test.mjs.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { premiNellaBarra, premi, menuAperto, scegliNelMenu, puntatoreCheSegue } from './helpers/barra.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';
import { disponibili, finestraASchermo, sulloSchermo, clic } from './helpers/gestiVeri.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = resolve(APP_ROOT, 'tests', '.shots');

const SITO = `<!doctype html><html><body style="font:16px sans-serif;padding:40px">
  <form id="f"><input id="q" type="search" name="q" style="width:320px;font-size:18px"></form>
  <p id="esito"></p>
  <script>
    window.__inviate = [];
    document.getElementById('f').addEventListener('submit', (e) => { e.preventDefault(); window.__inviate.push(document.getElementById('q').value); });
  </script></body></html>`;

// Il modulo della tastiera, preso dal main come lo usa l'app.
async function modulo(app) {
  await app.evaluate(({ app: a }) => {
    const rq = process.mainModule.require;
    const p = rq('node:path');
    globalThis.__tastiera = rq(p.join(a.getAppPath(), 'src', 'main', 'tastieraSchermo.js'));
    globalThis.__scorciatoie = rq(p.join(a.getAppPath(), 'src', 'main', 'shortcuts.js'));
  });
}

const statoTastiera = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const s = globalThis.__tastiera._perProve.stato(w);
  const k = globalThis.__tastiera._perProve.finestra(w);
  return { ...(s || { aperta: false }), visibile: !!(k && k.isVisible()), bounds: k ? k.getBounds() : null, area: w.getContentBounds() };
});

async function paginaTastiera(app) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => { try { return w.url().startsWith('filo://tastiera/'); } catch (_) { return false; } }) || null; return !!p; },
    { timeout: 15_000, message: 'la finestra della tastiera non è comparsa' }).toBe(true);
  await p.waitForFunction(() => document.querySelectorAll('.tasto').length > 30, null, { timeout: 10_000 });
  return p;
}

// Il centro di un tasto in px dello schermo: la finestra della tastiera più il punto nella sua pagina.
async function tastoSulloSchermo(app, tastiera, k) {
  const r = await tastiera.locator(`.tasto[data-k="${k}"]`).first().boundingBox();
  const b = (await statoTastiera(app)).bounds;
  return { x: Math.round(b.x + r.x + r.width / 2), y: Math.round(b.y + r.y + r.height / 2) };
}

// Il clic sul tasto come lo fa l'utente: col mouse vero, se c'è; altrimenti quello di Playwright dentro la tastiera.
// Lo schermo virtuale delle prove non ha un gestore delle finestre che tenga la figlia sopra la madre (lo fa ogni sistema
// vero): dopo che il codice ha riportato davanti la madre (cambio di scheda, Aiuto) il clic vero la troverebbe sopra, e
// lì si usa quello di Playwright (`vero: false`); il fuoco nel campo lo dà comunque il clic vero.
async function premiTasto(app, tastiera, k, ms = 50, { vero = disponibili() } = {}) {
  if (vero) clic(await tastoSulloSchermo(app, tastiera, k), ms);
  else {
    const t = tastiera.locator(`.tasto[data-k="${k}"]`).first();
    await t.dispatchEvent('pointerdown', { button: 0, pointerId: 1 });
    await new Promise((r) => setTimeout(r, ms));
    await t.dispatchEvent('pointerup', { button: 0, pointerId: 1 });
  }
}

// Il fuoco nel campo come lo dà un clic dell'utente: col mouse vero, o dicendolo alla vista e al documento.
async function fuocoNelCampo(app, scheda, doc, sel) {
  if (disponibili()) { clic(await sulloSchermo(app, scheda, doc, sel)); return; }
  await doc.locator(sel).first().focus();
}

const valore = (doc, sel) => doc.locator(sel).first().inputValue();
const haIlFuoco = (doc, sel) => doc.evaluate((s) => {
  const el = document.querySelector(s) || [...document.querySelectorAll('*')].map((x) => x.shadowRoot && x.shadowRoot.querySelector(s)).find(Boolean);
  const attivo = (d) => (d.activeElement && d.activeElement.shadowRoot ? attivo(d.activeElement.shadowRoot) : d.activeElement);
  return !!el && attivo(document) === el && document.hasFocus();
}, sel);

// Il centro del campo sta sotto la tastiera?
async function copre(app, scheda, doc, sel) {
  const c = await sulloSchermo(app, scheda, doc, sel);
  const b = (await statoTastiera(app)).bounds;
  return c.x >= b.x && c.x <= b.x + b.width && c.y >= b.y && c.y <= b.y + b.height;
}

// Lo schermo intero com'è, tastiera compresa (è un'altra finestra): solo col display X delle prove e `import`.
async function salvaSchermata(app, nome) {
  if (!disponibili()) return;
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const k = globalThis.__tastiera._perProve.finestra(w);
    if (k) k.setOpacity(1);
  });
  await new Promise((r) => setTimeout(r, 400));
  mkdirSync(SHOTS, { recursive: true });
  try { execFileSync('import', ['-window', 'root', resolve(SHOTS, nome)], { stdio: 'ignore' }); } catch (_) {}
}

// L'azione che il modello sceglie per «apri la tastiera» / «chiudi la tastiera», eseguita dal main come dalla chat.
const dallaChat = (app, comando) => app.evaluate(async ({ app: a }, c) => {
  const rq = process.mainModule.require;
  const p = rq('node:path');
  const azioni = rq(p.join(a.getAppPath(), 'src', 'main', 'services', 'azioni', 'sistema.js'));
  return azioni.COMANDO_FINESTRA({ comando: c }, { sender: null });
}, comando);

async function apriSito(openTab, testServer) {
  const page = await testServer.openReady(openTab, SITO);
  return page;
}

test.beforeEach(async ({ app }) => { await modulo(app); });

test('dalla barra laterale: i tasti scrivono nel campo del sito, che tiene il fuoco; Maiusc, simboli, accentate, Cancella, Invio', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await apriSito(openTab, testServer);
  // La barra si chiude se il puntatore del sistema è lontano: il clic vero nel campo ce l'ha lasciato, e il main deve
  // vederlo dove lo porta poi il mouse della prova dentro la barra.
  await puntatoreCheSegue(app);
  if (disponibili()) await finestraASchermo(app);
  await fuocoNelCampo(app, page, page, '#q');
  await expect.poll(() => haIlFuoco(page, '#q')).toBe(true);
  await app.evaluate(({ BrowserWindow }) => {
    const cb = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).getContentBounds();
    globalThis.__puntoFinto = { x: cb.x + 30, y: cb.y + 200 };
  });
  await premiNellaBarra(app, 'tastiera');
  const tastiera = await paginaTastiera(app);
  await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(true);
  // Dopo la barra il campo si riprende il fuoco: il clic su un tasto lo trova lì.
  for (const k of ['Shift', 'c', 'i', 'a', 'o']) await premiTasto(app, tastiera, k);
  await expect.poll(() => valore(page, '#q')).toBe('Ciao');
  expect(await haIlFuoco(page, '#q')).toBe(true);
  await premiTasto(app, tastiera, 'Strato');
  await expect(tastiera.locator('.tasto[data-k="1"]')).toHaveCount(1);
  await premiTasto(app, tastiera, '1');
  await premiTasto(app, tastiera, 'Strato');
  await premiTasto(app, tastiera, 'Spazio');
  await premiTasto(app, tastiera, 'à');
  await premiTasto(app, tastiera, '\'');
  await expect.poll(() => valore(page, '#q')).toBe('Ciao1 à\'');
  await premiTasto(app, tastiera, 'Backspace');
  await premiTasto(app, tastiera, 'Backspace');
  await expect.poll(() => valore(page, '#q')).toBe('Ciao1 ');
  expect(await haIlFuoco(page, '#q')).toBe(true);
  await premiTasto(app, tastiera, 'Enter');
  await expect.poll(() => page.evaluate(() => window.__inviate)).toEqual(['Ciao1 ']);
  // Tenuto premuto si ripete: Cancella si mangia tutto.
  await premiTasto(app, tastiera, 'Backspace', 1500);
  await expect.poll(() => valore(page, '#q')).toBe('');
  expect(await haIlFuoco(page, '#q')).toBe(true);
  await salvaSchermata(app, 'tastiera-schermo-sito.png');
});

test('nella chat della home e nell\'Aiuto; resta aperta cambiando scheda; la chat e la scorciatoia la aprono e la chiudono', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const sito = await apriSito(openTab, testServer);
  const home = await openTab('filo://newtab/');
  await home.waitForSelector('#input', { timeout: 15_000 });
  if (disponibili()) await finestraASchermo(app);
  // Dalla chat, come la chiederebbe l'utente.
  await fuocoNelCampo(app, home, home, '#input');
  expect((await dallaChat(app, 'tastiera')).executed).toBe(true);
  const tastiera = await paginaTastiera(app);
  await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(true);
  await salvaSchermata(app, 'tastiera-schermo-home.png');
  // Aperta, non copre il campo in cui si scrive.
  expect(await copre(app, home, home, '#input')).toBe(false);
  for (const k of ['f', 'i', 'l', 'o']) await premiTasto(app, tastiera, k);
  await expect.poll(() => valore(home, '#input')).toBe('filo');
  expect(await haIlFuoco(home, '#input')).toBe(true);

  // Cambio scheda: la tastiera resta, e scrive nell'Aiuto del sito, la chat della home accanto alla pagina (#2259).
  await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.view.webContents.getURL() === u);
    w._filoTabs.activate(t.id);
  }, sito.url());
  await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(true);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    globalThis.__scorciatoie.dispatch('open-help-sidebar', w);
  });
  let aiuto = null;
  await expect.poll(() => { aiuto = app.windows().find((p) => p.url().includes('accanto=1')) || null; return !!aiuto; }, { timeout: 15_000 }).toBe(true);
  const ta = '#input';
  await aiuto.locator(ta).waitFor({ timeout: 15_000 });
  await expect.poll(() => haIlFuoco(aiuto, ta), { timeout: 8_000 }).toBe(true);
  for (const k of ['Shift', 'f', 'i', 'l', 'o']) await premiTasto(app, tastiera, k, 50, { vero: false });
  await expect.poll(() => valore(aiuto, ta)).toBe('Filo');
  expect(await haIlFuoco(aiuto, ta)).toBe(true);

  // La scorciatoia la chiude e la riapre; la chat la chiude.
  await premi(app, 'scheda', 'K', ['control', 'shift']);
  await expect.poll(async () => (await statoTastiera(app)).aperta).toBe(false);
  await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(false);
  await premi(app, 'scheda', 'K', ['control', 'shift']);
  await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(true);
  expect((await dallaChat(app, 'tastiera_chiudi')).executed).toBe(true);
  await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(false);
});

test('spostata e chiusa, al riavvio resta chiusa; riaperta torna dove l\'avevo messa, e aperta si riapre da sola', async () => {
  test.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-tastiera-');
  const avvia = async () => {
    const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoTabs))).toBe(true);
    await modulo(app);
    return app;
  };
  const comanda = (app, aperta) => app.evaluate(({ BrowserWindow }, a) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return globalThis.__tastiera.comanda(w, { aperta: a, via: 'prova' });
  }, aperta);
  try {
    let app = await avvia();
    await comanda(app, true);
    let tastiera = await paginaTastiera(app);
    await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(true);
    const prima = (await statoTastiera(app)).bounds;
    // Trascinata dalla testata: la finestra segue il puntatore.
    const testata = await tastiera.locator('#testata').boundingBox();
    await tastiera.mouse.move(testata.x + 20, testata.y + 10);
    await tastiera.mouse.down();
    await tastiera.mouse.move(testata.x - 60, testata.y - 50, { steps: 5 });
    await tastiera.mouse.up();
    await expect.poll(async () => (await statoTastiera(app)).bounds.y).toBeLessThan(prima.y - 20);
    const spostata = (await statoTastiera(app)).bounds;
    await tastiera.locator('#chiudi').click();
    await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(false);
    await chiudiApp(app);

    app = await avvia();
    await new Promise((r) => setTimeout(r, 1500));
    expect((await statoTastiera(app)).aperta).toBe(false);
    await comanda(app, true);
    tastiera = await paginaTastiera(app);
    await expect.poll(async () => (await statoTastiera(app)).visibile).toBe(true);
    const dopo = (await statoTastiera(app)).bounds;
    expect({ x: dopo.x, y: dopo.y }).toEqual({ x: spostata.x, y: spostata.y });
    await chiudiApp(app);

    // Lasciata aperta, al riavvio si riapre da sola, nello stesso posto.
    app = await avvia();
    await paginaTastiera(app);
    await expect.poll(async () => (await statoTastiera(app)).visibile, { timeout: 15_000 }).toBe(true);
    expect((await statoTastiera(app)).bounds).toMatchObject({ x: spostata.x, y: spostata.y });
    await chiudiApp(app);
  } finally {
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

test('il tasto destro cambia disposizione, misura e opacità, e le Preferenze fanno lo stesso', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    await globalThis.__tastiera.comanda(w, { aperta: true });
  });
  const tastiera = await paginaTastiera(app);
  mkdirSync(SHOTS, { recursive: true });
  await tastiera.screenshot({ path: resolve(SHOTS, 'tastiera-schermo-chiara.png') });
  await expect(tastiera.locator('.tasto[data-k="à"]')).toHaveCount(1);
  // Il tasto destro sulla tastiera apre il menu a icone di Filo; la scelta cambia la tastiera aperta.
  await tastiera.locator('.tasto[data-k="q"]').click({ button: 'right' });
  const menu = await menuAperto(app);
  expect(menu).not.toBeNull();
  await menu.screenshot({ path: resolve(SHOTS, 'tastiera-schermo-menu.png') });
  const nomi = await menu.evaluate(() => [...document.querySelectorAll('.item')].map((b) => b.getAttribute('aria-label')));
  expect(nomi).toEqual(expect.arrayContaining(['Tastiera italiana', 'Tasti piccoli', 'Opacità 80%', 'Chiudi la tastiera']));
  await scegliNelMenu(menu, 'Opacità 80%');
  await expect.poll(() => tastiera.evaluate(() => getComputedStyle(document.getElementById('tastiera')).opacity)).toBe('0.8');
  const larga = (await statoTastiera(app)).bounds.width;
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    for (const s of ['@action:tastiera:disposizione:en', '@action:tastiera:dimensione:grande', '@action:tastiera:opacita:60']) globalThis.__tastiera._perProve.sceltaDelMenu(w, s);
  });
  await expect(tastiera.locator('.tasto[data-k="à"]')).toHaveCount(0);
  await expect.poll(async () => (await statoTastiera(app)).bounds.width).toBeGreaterThan(larga);
  await expect.poll(() => tastiera.evaluate(() => getComputedStyle(document.getElementById('tastiera')).opacity)).toBe('0.6');
  // Le stesse scelte stanno nelle impostazioni, dove le leggono le Preferenze.
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).tastieraSchermo))
    .toEqual({ disposizione: 'en', tasto: 58, opacita: 60 });

  // Dalle Preferenze → Avanzate: i campi mostrano le scelte e cambiarli cambia la tastiera aperta.
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#tastieraTasto')).toHaveValue('58');
  await expect(pref.locator('#tastieraDisposizione')).toHaveValue('en');
  await pref.locator('#tastieraDisposizione').selectOption('it');
  await pref.locator('#tastieraTasto').fill('34');
  await pref.locator('#tastieraTasto').dispatchEvent('change');
  await expect(tastiera.locator('.tasto[data-k="à"]')).toHaveCount(1);
  await expect.poll(async () => (await statoTastiera(app)).bounds.width).toBeLessThan(larga);

  // Col tema scuro la tastiera prende i colori scuri di Filo.
  await app.evaluate(async ({ app: a }) => {
    const rq = process.mainModule.require;
    const p = rq('node:path');
    const I = rq(p.join(a.getAppPath(), 'src', 'main', 'services', 'impostazioniEffettive.js'));
    await I.applySettingsUpdate({ theme: 'dark', tastieraSchermo: { opacita: 100 } });
  });
  await expect.poll(() => tastiera.evaluate(() => document.documentElement.dataset.snTheme)).toBe('dark');
  await tastiera.screenshot({ path: resolve(SHOTS, 'tastiera-schermo-scura.png') });
});
