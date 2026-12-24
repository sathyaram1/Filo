// Esplorazione del giro 2: stampa cosa succede, non asserisce. Si cancella prima della consegna.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tests/.shots/v2556';
mkdirSync(SHOTS, { recursive: true });
const SITO = `<!doctype html><html><head><title>Prova</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova da selezionare, abbastanza lungo.</p>
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p>
  <p><input id="campo" size="40" value="una frase nel campo"></p>
  <div id="edit" contenteditable="true" style="border:1px solid;width:300px;height:40px"></div>
  <div id="ombra"></div><div id="ombra2"></div>
  <img id="img" width="120" height="80" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='80'%3E%3Crect width='120' height='80' fill='red'/%3E%3C/svg%3E">
  <select id="sel"><option>alfa<option>gatto</select>
  <iframe id="dentro" width="320" height="100" srcdoc="<body style='margin:10px'><input id='ic'></body>"></iframe>
  <script>window.tasti = []; addEventListener('keydown', (e) => window.tasti.push(e.key), true);
  ombra.attachShadow({mode:'open'}).innerHTML='<input id=a>';
  window.chiusa = ombra2.attachShadow({mode:'closed'}); chiusa.innerHTML='<input id=b>';</script>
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
const scrivi = (app, t) => app.evaluate(({ clipboard }, x) => clipboard.writeText(x), t);
const avvisi = (shell) => shell.locator('#shell-notifs > .shell-notif').allTextContents();

test('sequenze nei campi strani e azioni su selezione', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  await usa(app, { share: 'G I', copy: 'Alt+K', cut: 'Alt+J', readAloud: 'Alt+H', openTab: 'Alt+M', save: 'Alt+Y' });
  await scrivi(app, 'prima');
  await page.locator('#edit').click();
  await page.locator('#vai').hover();
  await premi(app, ['G'], ['I']);
  await page.waitForTimeout(500);
  console.log('contenteditable:', await page.locator('#edit').textContent(), '| appunti', await appunti(app));
  await page.locator('#ombra input').click();
  await page.locator('#vai').hover();
  await premi(app, ['G'], ['I']);
  await page.waitForTimeout(500);
  console.log('ombra aperta:', await page.locator('#ombra input').inputValue(), '| appunti', await appunti(app));
  const b = await page.locator('#ombra2').boundingBox();
  await page.mouse.click(b.x + 30, b.y + 10);
  await page.locator('#vai').hover();
  await premi(app, ['G'], ['I']);
  await page.waitForTimeout(500);
  console.log('ombra chiusa:', await page.evaluate(() => window.chiusa.querySelector('input').value), '| appunti', await appunti(app));
  await page.frameLocator('#dentro').locator('#ic').click();
  await page.locator('#vai').hover();
  await premi(app, ['G'], ['I']);
  await page.waitForTimeout(500);
  console.log('iframe:', await page.frameLocator('#dentro').locator('#ic').inputValue(), '| appunti', await appunti(app));
  await page.locator('#sel').focus();
  await page.locator('#vai').hover();
  await premi(app, ['G'], ['I']);
  await page.waitForTimeout(500);
  console.log('select:', await page.locator('#sel').inputValue(), '| appunti', await appunti(app));

  // Selezione + copia, taglia nel campo
  await scrivi(app, 'prima');
  await page.locator('#testo').dblclick({ position: { x: 40, y: 8 } });
  await premi(app, ['K', ['alt']]);
  await page.waitForTimeout(600);
  console.log('copia selezione:', JSON.stringify(await appunti(app)), await avvisi(shell));
  await page.locator('#campo').click();
  await page.locator('#campo').evaluate((x) => x.setSelectionRange(0, 9));
  await premi(app, ['J', ['alt']]);
  await page.waitForTimeout(600);
  console.log('taglia:', await page.locator('#campo').inputValue(), '| appunti', await appunti(app));
  await page.keyboard.press('Control+Z');
  await page.waitForTimeout(300);
  console.log('dopo ctrl z:', await page.locator('#campo').inputValue());
  // taglia col puntatore altrove
  await page.locator('#campo').evaluate((x) => { x.focus(); x.setSelectionRange(0, 3); });
  await page.locator('#testo').hover();
  await premi(app, ['J', ['alt']]);
  await page.waitForTimeout(600);
  console.log('taglia col puntatore sul testo:', await page.locator('#campo').inputValue(), await avvisi(shell));
  // immagine
  await page.locator('#img').hover();
  const t0 = Date.now();
  await scrivi(app, 'prima');
  await premi(app, ['K', ['alt']]);
  await expect.poll(() => app.evaluate(({ clipboard }) => !clipboard.readImage().isEmpty() || clipboard.readText()), { intervals: [30] }).not.toBe('prima');
  console.log('copia immagine ms', Date.now() - t0);
  // latenza
  await page.locator('#vai').hover();
  const n0 = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.length);
  const t1 = Date.now();
  await premi(app, ['M', ['alt']]);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.length), { intervals: [20] }).toBe(n0 + 1);
  console.log('apri scheda ms', Date.now() - t1);
});

test('chat home: sequenza, combinazioni sulle pagine di Filo, puntatore fuori', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await usa(app, { share: 'G I', remove: 'Alt+R', copy: 'Alt+K', delete: 'Alt+J' });
  const page = await openTab('filo://newtab/');
  await page.locator('#input').click();
  await premi(app, ['G'], ['I']);
  await page.waitForTimeout(500);
  console.log('home input:', await page.locator('#input').inputValue());
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_add_timer', label: 'Pasta', seconds: 600 }));
  const carta = page.locator('.dash-carta', { hasText: 'Pasta' });
  await expect(carta).toHaveCount(1);
  await carta.hover();
  await premi(app, ['R', ['alt']]);
  await page.waitForTimeout(1200);
  console.log('timer dopo Alt+R:', await carta.count(), await avvisi(shell));
  await page.screenshot({ path: `${SHOTS}/home-togli.png` });
  // fuori dalla pagina
  await page.mouse.move(-5, -5);
  await premi(app, ['K', ['alt']]);
  await page.waitForTimeout(2500);
  console.log('fuori:', await avvisi(shell));
});

test('via chat: combinazioni, e una scorciatoia di Filo gia presa da una icona', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const chiedi = (chiave, valore) => app.evaluate((_e, a) => globalThis.__filoHandlers.executeFiloAction(a, { confirmed: true }), { type: 'IMPOSTA_PREFERENZA', chiave, valore });
  const dire = async (k, v) => { const r = await chiedi(k, v); console.log(k, '=', v, '->', r.executed, JSON.stringify(r.output || r.error || r).slice(0, 300)); };
  await dire('combinazione_tasto_destro', 'Copia: Alt+K');
  await dire('combinazione_tasto_destro', 'Condividi: G poi I');
  await dire('combinazione_tasto_destro', 'Cerca: Alt+K');
  await dire('combinazione_tasto_destro', 'Cerca: G');
  await dire('scorciatoia', 'Traduci: Alt+K');
  await dire('scorciatoia', 'Traduci: Alt+E');
  await dire('combinazione_tasto_destro', 'Copia: nessuna');
  await dire('scorciatoia', 'Traduci: Alt+K');
  await dire('combinazione_tasto_destro', 'Copia: Alt+K');
  await dire('combinazione_tasto_destro', 'Apri in una nuova scheda: Alt+U');
  await dire('menu_icone_anteprima', '300');
  await dire('menu_icone_ordine_uso', 'no');
  await dire('menu_icone_anteprima', 'accesa');
  console.log(JSON.stringify((await imp(app)).menuIcone), JSON.stringify((await imp(app)).combinazioni));
});

test('aspetto: menu dell icona e anteprime, chiaro e scuro', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  for (const tema of ['light', 'dark']) {
    await app.evaluate((_e, theme) => globalThis.__filoHandlers.applySettingsUpdate({ theme }), tema);
    await page.locator('#vai').click({ button: 'right' });
    const ic = menu.icona('share');
    await expect(ic).toBeAttached();
    if (!(await ic.isVisible())) await menu.piu.click();
    await ic.click({ button: 'right' });
    await expect(menu.sottomenu).toBeVisible();
    await page.waitForTimeout(400);
    await menu.superficie.screenshot({ path: `${SHOTS}/menu-icona-${tema}.png` });
    await menu.sottomenu.locator('.sn-menu-combinazione').click();
    await menu.tastiera.press('Control+c');
    await page.waitForTimeout(300);
    await menu.superficie.screenshot({ path: `${SHOTS}/menu-icona-presa-${tema}.png` });
    await menu.tastiera.press('Escape');
    await menu.mouse.click(1000, 650);
    await expect(menu.locator('.sn-menu')).toHaveCount(0);
  }
  const pref = await openTab('filo://preferences/preferences.html#sec-menu-icone');
  await pref.waitForTimeout(600);
  await pref.locator('#menuIconeAzzera').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: `${SHOTS}/pref-dark.png` });
  await usa(app, { share: 'G I', copy: 'Alt+K' });
  await pref.locator('#scorciatoieFilo').scrollIntoViewIfNeeded();
  await pref.waitForTimeout(300);
  await pref.screenshot({ path: `${SHOTS}/pref-comb-dark.png` });
});

test('trascina dentro e fuori dal piu, scambio e annullo, blocco di una dentro il piu', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  const disp = () => app.evaluate(async () => { const l = (await globalThis.chrome.storage.local.get('sn_icon_layout')).sn_icon_layout; return l && { f: l['fila:link'], a: l['altro:link'], b: l.bloccate }; });
  const trascina = async (da, a) => {
    const [p, q] = [await da.boundingBox(), await a.boundingBox()];
    await menu.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
    await menu.mouse.down();
    await menu.mouse.move(p.x + p.width / 2 + 8, p.y + p.height / 2 + 2, { steps: 3 });
    await menu.mouse.move(q.x + q.width / 2, q.y + q.height / 2, { steps: 6 });
    await menu.superficie.screenshot({ path: `${SHOTS}/trascino.png` });
    await menu.mouse.up();
    await page.waitForTimeout(500);
  };
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.piu).toBeVisible();
  console.log('inizio', JSON.stringify(await disp()));
  await menu.piu.click();
  await page.waitForTimeout(300);
  const dentro = menu.locator('.sn-menu-altro [data-sn-icon-id]');
  const fuori = menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [data-sn-icon-id]');
  console.log('dentro il +', await dentro.evaluateAll((e) => e.map((x) => x.dataset.snIconId)), 'tutte', await fuori.evaluateAll((e) => e.map((x) => x.dataset.snIconId)));
  if (await dentro.count()) {
    await trascina(dentro.last(), fuori.first());
    console.log('raro su prima', JSON.stringify(await disp()));
  }
  const annulla = await app.evaluate((_e, a) => globalThis.__filoHandlers.executeFiloAction(a, { confirmed: true }), { type: 'ANNULLA_CAMBIO' }).catch((e) => String(e));
  console.log('annulla', JSON.stringify(annulla).slice(0, 300), JSON.stringify(await disp()));
});
