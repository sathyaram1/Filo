// #2556 — le combinazioni di tasti date alle icone del tasto destro: si assegnano dal menu dell'icona, a menu chiuso
// agiscono sull'elemento sotto il puntatore, la pagina non riceve quei tasti, e in Preferenze si vedono e si tolgono.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi, stratoConMenu } from './helpers/menuContestuale.mjs';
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
// I conti d'uso delle icone, nelle finestre normali.
const usi = (app) => app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_icon_usi')).sn_icon_usi?.conti || {});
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
  // #2556.1 — una già presa si dice al tasto, prima del tempo di una sequenza, e la riga resta in ascolto.
  await menu.tastiera.press('Control+t');
  await expect(menu.sottomenu).toContainText('Ctrl+T è già', { timeout: 700 });
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'combinazioni-rifiuto-menu.png') });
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
  await expect(riga('share').locator('.sc-errore')).toContainText('«Cerca»', { timeout: 700 });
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
  // La barra che si apre scrivendo prenderebbe la seconda lettera (#4303): qui conta chi riceve quelle della sequenza.
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ scriviOvunque: { acceso: false } }));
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

// Un riquadro di un altro sito, o la pagina che lo ospita, finge clic e movimenti del mouse per farsi dare gli appunti.
test('Incolla coi tasti va dove c\'è il mouse vero, non a chi finge di averlo', async ({ app, openTab, testServer }) => {
  await usa(app, { paste: 'Alt+M' });
  await app.evaluate(({ clipboard }) => clipboard.writeText('parola segreta'));
  const finge = (id) => `<script>setInterval(() => { const c = document.getElementById('${id}'); const b = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    for (const t of ['mouseout', 'mousemove']) c.dispatchEvent(new MouseEvent(t, { bubbles: true, composed: true, clientX: b.left + 20, clientY: b.top + 20 })); }, 100);</script>`;
  for (const ostile of ['riquadro', 'pagina']) {
    const altri = testServer.html(`<body style="margin:0"><textarea id="suo" style="width:300px;height:100px"></textarea>${ostile === 'riquadro' ? finge('suo') : ''}</body>`, { pubblico: true });
    const page = await testServer.openReady(openTab, `<!doctype html><title>Prova</title><body style="margin:0;padding:40px"><p><textarea id="mio" rows="3" cols="50"></textarea></p>
      <iframe id="altri" width="320" height="120" src="${altri}"></iframe>${ostile === 'pagina' ? finge('mio') : ''}</body>`);
    const suo = page.frameLocator('#altri').locator('#suo');
    const [vero, falso] = ostile === 'riquadro' ? [page.locator('#mio'), suo] : [suo, page.locator('#mio')];
    await vero.click();
    // Il tempo di qualche giro di movimenti finti, dopo l'ultimo vero.
    await page.waitForTimeout(500);
    await premi(app, ['M', ['alt']]);
    await expect.poll(async () => (await vero.inputValue()) + (await falso.inputValue()), { message: `${ostile} ostile: incollato` }).toBe('parola segreta');
    expect(await falso.inputValue(), `${ostile} ostile: niente appunti`).toBe('');
  }
});

// Una combinazione scritta sulla riga è presa: chi chiude subito non la perde.
test('scritta sulla riga resta anche chiudendo subito, dal menu e in Preferenze', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  const icona = menu.icona('share');
  await expect(icona).toBeAttached();
  if (!(await icona.isVisible())) await menu.piu.click();
  await icona.click({ button: 'right' });
  const riga = menu.sottomenu.locator('.sn-menu-combinazione');
  await riga.click();
  await expect(riga).toContainText('Premi i tasti');
  await menu.tastiera.press('Alt+J');
  await expect(riga).toContainText('Alt+J');
  await menu.mouse.click(900, 600);
  await expect(menu.locator('.sn-menu')).toHaveCount(0);
  await expect.poll(async () => (await impostazioni(app)).combinazioni.share).toBe('Alt+J');

  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const tasti = pref.locator('#scorciatoieFilo [data-combinazione="share"] .sc-tasti');
  await expect(tasti).toContainText('Alt+J');
  await tasti.click();
  await pref.keyboard.press('Alt+K');
  await expect(tasti).toContainText('Alt+K');
  await pref.locator('#sec-scorciatoie').click({ position: { x: 3, y: 3 } });
  await expect.poll(async () => (await impostazioni(app)).combinazioni.share).toBe('Alt+K');
});

// Una scelta fatta in incognito è dell'utente e vale in ogni finestra, come ogni impostazione; quello che lì si usa, no.
test('data in incognito vale subito lì e nelle altre finestre, e usarla lì non conta', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  await usa(app, { search: 'Alt+K' });
  await shell.evaluate(() => window.filoShell.openIncognito());
  const url = await testServer.html(SITO);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 15_000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)._filoTabs.openTab(u), url);
  let page = null;
  await expect.poll(() => { page = app.windows().find((p) => p.url() === url) || null; return !!page; }, { timeout: 15_000 }).toBe(true);
  await page.waitForLoadState('load');
  // Il menu di questa finestra sta nel suo strato: lo si trova dal menu aperto.
  await expect.poll(async () => { await page.locator('#vai').click({ button: 'right' }); return stratoConMenu(page, { timeout: 800 }).then(() => true, () => false); }, { timeout: 15_000 }).toBe(true);
  const menu = menuDi(await stratoConMenu(page));
  const icona = menu.icona('share');
  await expect(icona).toBeAttached();
  if (!(await icona.isVisible())) await menu.piu.click();
  await icona.click({ button: 'right' });
  const riga = menu.sottomenu.locator('.sn-menu-combinazione');
  await riga.click();
  await expect(riga).toContainText('Premi i tasti');
  await menu.tastiera.press('Alt+J');
  await expect(riga).toContainText('Alt+J');
  await menu.mouse.click(900, 600);
  await expect(menu.locator('.sn-menu')).toHaveCount(0);

  await page.locator('#altro').hover();
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    wc.focus();
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'J', modifiers: ['alt'] });
  });
  await expect.poll(() => appunti(app)).toBe('https://esempio.it/due');
  await page.waitForTimeout(400);
  expect((await impostazioni(app)).combinazioni).toEqual({ search: 'Alt+K', share: 'Alt+J' });
  expect(await usi(app)).toEqual({});
});

test('usata, un\'icona conta: col clic e coi tasti', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await usa(app, { share: 'Alt+J' });
  await page.locator('#vai').hover();
  await premi(app, ['J', ['alt']]);
  await expect.poll(() => usi(app)).toEqual({ 'link:share': 1 });
  await page.locator('#vai').click({ button: 'right' });
  await menu.scegli(menu.icona('share'));
  await expect.poll(() => usi(app)).toEqual({ 'link:share': 2 });
  // Dove non si può fare, niente è stato usato.
  await usa(app, { transcribe: 'Alt+K' });
  await premi(app, ['K', ['alt']]);
  await page.waitForTimeout(500);
  expect(await usi(app)).toEqual({ 'link:share': 2 });
});

test('l\'elenco delle scorciatoie in Opzioni le riporta, e quella tolta no', async ({ app, openTab }) => {
  await usa(app, { share: 'G I', search: 'Alt+K' });
  const pagina = await openTab('filo://options/altro.html');
  const elenco = pagina.locator('#shortcutsList li');
  await expect(elenco.filter({ hasText: 'Condividi' })).toHaveText(/G poi I — .*sotto il puntatore/);
  await expect(elenco.filter({ hasText: 'Alt+K' })).toHaveText(/Cerca/);
  await usa(app, { share: '' });
  await expect(elenco.filter({ hasText: 'Condividi' })).toHaveCount(0);
});

test('su una pagina di Filo agisce sul suo menu', async ({ app, openTab }) => {
  // Copia di una voce della Cronologia viene solo dal menu di quella pagina; Nuova scheda, dalla barra laterale.
  await usa(app, { copy: 'Alt+J', '@newTab': 'Alt+K' });
  await app.evaluate(() => globalThis.SN_HISTORY.append({
    action: 'explain_selection', provider: 'openrouter', model: 'deepseek/deepseek-v4-pro',
    input: { selection: 'la domanda di prova' }, output: 'la spiegazione di prova', origin: 'https://esempio.test/', costEur: 0.001,
  }));
  const pagina = await openTab('filo://history/history.html');
  await pagina.locator('.sn-history-item', { hasText: 'la domanda di prova' }).hover();
  await premi(app, ['J', ['alt']]);
  await expect.poll(() => appunti(app)).toContain('la spiegazione di prova');
  const quante = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.length);
  const prima = await quante();
  await premi(app, ['K', ['alt']]);
  await expect.poll(quante).toBe(prima + 1);
});
