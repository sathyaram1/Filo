// #2556 — le combinazioni di tasti date alle icone del tasto destro: si assegnano dal menu dell'icona, a menu chiuso
// agiscono sull'elemento sotto il puntatore, la pagina non riceve quei tasti, e in Preferenze si vedono e si tolgono.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const SITO = `<!doctype html><html><head><title>Combinazioni</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova.</p>
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p>
  <p><a id="altro" href="https://esempio.it/due">un altro</a></p>
  <p><input id="campo" size="40"></p>
  <video id="film" controls width="320" height="180" style="background:#234"></video>
  <iframe id="dentro" width="320" height="120" srcdoc="<body style='margin:20px'><a id='la' href='https://esempio.it/dentro'>nel riquadro</a></body>"></iframe>
  <script>window.tasti = []; addEventListener('keydown', (e) => window.tasti.push(e.key), true);</script>
  </body></html>`;

// I tasti dell'utente: quelli di Playwright arrivano dritti alla pagina, senza passare dal main che li ascolta.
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

const impostazioni = (app) => app.evaluate(() => globalThis.SN_STORAGE.getSettings());
const usa = async (app, combinazioni) => {
  await app.evaluate(async (_e, c) => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: c }, { scelta: true }); }, combinazioni);
};
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const avviso = (shell, testo) => shell.locator('#shell-notifs > .shell-notif', { hasText: testo });

test('assegnata dal menu dell\'icona agisce sull\'elemento sotto il puntatore, e in Preferenze si toglie', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  const condividi = menu.icona('share');
  await expect(condividi).toBeAttached();
  if (!(await condividi.isVisible())) await menu.piu.click();
  await condividi.click({ button: 'right' });
  await menu.sottomenu.locator('.sn-menu-combinazione').click();
  await expect(menu.sottomenu.locator('.sn-menu-combinazione')).toContainText('Premi i tasti');
  await menu.tastiera.press('Alt+J');
  await expect(menu.sottomenu.locator('.sn-menu-combinazione')).toContainText('Alt+J');
  await expect.poll(async () => (await impostazioni(app)).combinazioni).toEqual({ share: 'Alt+J' });
  await page.keyboard.press('Escape');
  await expect(menu.locator('.sn-menu')).toHaveCount(0);

  await page.locator('#altro').hover();
  await premi(app, ['J', ['alt']]);
  await expect.poll(() => appunti(app)).toBe('https://esempio.it/due');
  await page.locator('#vai').hover();
  await premi(app, ['J', ['alt']]);
  await expect.poll(() => appunti(app)).toBe('https://esempio.it/uno');
  await expect(menu.locator('.sn-menu')).toHaveCount(0);
  expect(await page.evaluate(() => window.tasti.filter((k) => k.toLowerCase() === 'j')), 'la pagina non riceve quei tasti').toEqual([]);

  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const riga = pref.locator('#scorciatoieFilo [data-combinazione="share"]');
  await expect(riga).toContainText('Condividi');
  await expect(riga).toContainText('Alt+J');
  await riga.scrollIntoViewIfNeeded();
  await pref.screenshot({ path: resolve(SHOTS, 'combinazioni-preferenze.png') });
  await riga.locator('[data-togli]').click();
  await expect(riga).toHaveCount(0);
  await expect.poll(async () => (await impostazioni(app)).combinazioni.share).toBe('');
});

test('in Preferenze una combinazione si cambia premendo i tasti, e una presa dice di chi è', async ({ app, openTab }) => {
  await usa(app, { share: 'Alt+J', search: 'Alt+K', translate: 'G I' });
  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const riga = (id) => pref.locator(`#scorciatoieFilo [data-combinazione="${id}"]`);
  await expect(pref.locator('#scorciatoieFilo [data-combinazione]')).toHaveCount(3);
  await expect(riga('translate')).toContainText('Traduci (tasto destro)');
  expect(await pref.locator('#scorciatoieFilo .sc-riga').evaluateAll((els) => els.slice(4).map((r) => r.dataset.combinazione)),
    'sotto le quattro di Filo').toEqual(['search', 'share', 'translate']);
  await riga('share').locator('.sc-tasti').click();
  await pref.keyboard.press('Alt+K');
  await expect(riga('share').locator('.sc-errore')).toContainText('«Cerca»');
  for (const tema of ['light', 'dark']) {
    await app.evaluate((_e, theme) => globalThis.__filoHandlers.applySettingsUpdate({ theme }), tema);
    await expect(pref.locator('html')).toHaveAttribute('data-sn-theme', tema).catch(() => {});
    await riga('share').scrollIntoViewIfNeeded();
    await pref.screenshot({ path: resolve(SHOTS, `combinazioni-preferenze-${tema}.png`) });
  }
  await pref.keyboard.press('Escape');
  await expect(riga('share')).toContainText('Alt+J');
  await riga('share').locator('.sc-tasti').click();
  await pref.keyboard.press('G');
  await pref.keyboard.press('U');
  await expect.poll(async () => (await impostazioni(app)).combinazioni.share).toBe('G U');
  await expect(riga('share')).toContainText('poi');
});

test('dove l\'azione non esiste un cenno e nient\'altro; tolta, il tasto torna alla pagina', async ({ app, shell, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  await usa(app, { transcribe: 'Alt+K' });
  await page.locator('#vai').hover();
  await premi(app, ['K', ['alt']]);
  await expect(avviso(shell, 'Qui «Trascrivi» non si può fare.')).toHaveCount(1);
  await expect(menuDi(page).locator('.sn-menu')).toHaveCount(0);
  await usa(app, { transcribe: '' });
  await premi(app, ['K', ['alt']]);
  await expect.poll(() => page.evaluate(() => window.tasti.filter((k) => k.toLowerCase() === 'k').length)).toBe(1);
});

test('una sequenza di lettere scrive nei campi e agisce fuori; lasciata a metà torna alla pagina', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  await usa(app, { share: 'G I' });
  await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
  await page.locator('#campo').click();
  await page.locator('#vai').hover();
  await premi(app, ['G'], ['I']);
  await expect(page.locator('#campo')).toHaveValue(/^gi$/i);
  await page.waitForTimeout(400);
  expect(await appunti(app)).toBe('prima');

  // Fuori dal campo.
  await page.locator('#testo').click();
  await page.evaluate(() => { window.tasti.length = 0; });
  await page.locator('#vai').hover();
  await premi(app, ['G'], ['I']);
  await expect.poll(() => appunti(app)).toBe('https://esempio.it/uno');
  expect(await page.evaluate(() => window.tasti)).toEqual([]);

  // Una lettera sola: la pagina la riceve dopo l'attesa.
  await premi(app, ['G']);
  await expect.poll(() => page.evaluate(() => window.tasti.map((k) => k.toLowerCase()))).toEqual(['g']);
  // Una che non continua: arrivano tutte e due, in ordine.
  await page.evaluate(() => { window.tasti.length = 0; });
  await premi(app, ['G'], ['X']);
  await expect.poll(() => page.evaluate(() => window.tasti.map((k) => k.toLowerCase()))).toEqual(['g', 'x']);
});

test('nel riquadro incorporato, sull\'icona che apre una scelta, e Incolla in un campo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await usa(app, { share: 'Alt+J', speed: 'Alt+K', paste: 'Alt+M' });
  await page.frameLocator('#dentro').locator('#la').hover();
  await premi(app, ['J', ['alt']]);
  await expect.poll(() => appunti(app)).toBe('https://esempio.it/dentro');

  // Incolla nel campo sotto il puntatore, anche senza il cursore lì.
  await page.locator('#campo').hover();
  await premi(app, ['M', ['alt']]);
  await expect(page.locator('#campo')).toHaveValue('https://esempio.it/dentro');

  // La velocità apre il menu già sulla scelta.
  await page.locator('#film').hover();
  await premi(app, ['K', ['alt']]);
  await expect(menu.sottomenu).toBeVisible();
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'combinazioni-velocita.png') });
});

test('su una pagina di Filo agisce sul suo menu', async ({ app, openTab }) => {
  await usa(app, { reload: 'Alt+J', '@newTab': 'Alt+K' });
  const pagina = await openTab('filo://history/history.html');
  await pagina.locator('body').hover();
  const quante = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.length);
  const prima = await quante();
  await premi(app, ['K', ['alt']]);
  await expect.poll(quante).toBe(prima + 1);
});
