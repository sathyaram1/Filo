import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '../../.shots/v2556');
mkdirSync(SHOTS, { recursive: true });

const SITO = `<!doctype html><html><head><title>Combinazioni</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova, con qualche parola in più da selezionare.</p>
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p>
  <p><input id="campo" size="40"></p>
  <div id="ce" contenteditable="true" style="border:1px solid #999;width:300px;height:30px"></div>
  <div id="ombra"></div>
  <select id="sel"><option>uno</option><option>gatto</option></select>
  <iframe id="dentro" width="320" height="80" srcdoc="<body style='margin:10px'><input id='ci'></body>"></iframe>
  <img id="img" width="80" height="60" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='80' height='60'><rect width='80' height='60' fill='teal'/></svg>">
  <script>
    const r = document.getElementById('ombra').attachShadow({mode:'open'}); r.innerHTML='<input id="oi">';
    window.ev = [];
    for (const t of ['keydown','keypress','keyup']) addEventListener(t, (e) => window.ev.push(t + ':' + e.key), true);
  </script></body></html>`;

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
const conti = (app) => app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_icon_usi')).sn_icon_usi || null);

test('eventi alla pagina', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  await usa(app, { share: 'Alt+J', copy: 'G I' });
  await page.locator('#testo').click();
  await page.locator('#vai').hover();
  await page.evaluate(() => { window.ev.length = 0; });
  await premi(app, ['J', ['alt']]);
  await expect.poll(() => appunti(app)).toBe('https://esempio.it/uno');
  await page.waitForTimeout(300);
  console.log('ALT+J eventi', await page.evaluate(() => window.ev));
  await page.evaluate(() => { window.ev.length = 0; const s = getSelection(); s.selectAllChildren(document.getElementById('testo')); });
  await page.locator('#testo').hover();
  await premi(app, ['G'], ['I']);
  await page.waitForTimeout(500);
  console.log('G I eventi', await page.evaluate(() => window.ev), JSON.stringify(await appunti(app)));
  console.log('CONTI', JSON.stringify(await conti(app)));
  // maiuscole
  await page.evaluate(() => { window.ev.length = 0; });
  await premi(app, ['G', ['shift']], ['I', ['shift']]);
  await page.waitForTimeout(300);
  console.log('shift GI', await page.evaluate(() => window.ev));
});

test('campi di testo particolari', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  await usa(app, { share: 'G I', search: 'G T' });
  const fine = {};
  await page.locator('#ce').click(); await page.locator('#vai').hover();
  await premi(app, ['G'], ['I']); await page.waitForTimeout(200);
  fine.ce = await page.locator('#ce').innerText();
  await page.locator('#ombra input').click(); await page.locator('#vai').hover();
  await premi(app, ['G'], ['I']); await page.waitForTimeout(200);
  fine.ombra = await page.locator('#ombra input').inputValue();
  await page.frameLocator('#dentro').locator('#ci').click();
  await page.waitForTimeout(200);
  await premi(app, ['G'], ['I']); await page.waitForTimeout(300);
  fine.riquadro = await page.frameLocator('#dentro').locator('#ci').inputValue();
  await page.locator('#vai').hover();
  await premi(app, ['G'], ['I']); await page.waitForTimeout(300);
  fine.riquadroPuntatoreFuori = await page.frameLocator('#dentro').locator('#ci').inputValue();
  // autofocus via script
  await page.locator('#testo').click();
  await page.evaluate(() => document.getElementById('campo').focus());
  await premi(app, ['G'], ['I']); await page.waitForTimeout(300);
  fine.fuocoDaScript = await page.locator('#campo').inputValue();
  await page.locator('#sel').focus();
  await page.evaluate(() => { window.ev.length = 0; });
  await premi(app, ['G']); await page.waitForTimeout(1500);
  fine.sel = await page.locator('#sel').inputValue();
  fine.selEv = await page.evaluate(() => window.ev);
  console.log('CAMPI', JSON.stringify(fine), 'appunti', await appunti(app));
  // campo rimosso dal documento mentre ha il fuoco
  await page.locator('#campo').click();
  await page.evaluate(() => { document.getElementById('campo').remove(); });
  await page.locator('#vai').hover();
  await app.evaluate(({ clipboard }) => clipboard.writeText('x'));
  await premi(app, ['G'], ['I']); await page.waitForTimeout(500);
  console.log('campo tolto col fuoco:', await appunti(app));
});

test('assegna una sequenza dal menu, chiudi a metà, e il menu dell\'icona a schermo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  const apri = async (sel, id) => {
    await page.locator(sel).click({ button: 'right' });
    const ic = menu.icona(id);
    await expect(ic).toBeAttached();
    if (!(await ic.isVisible())) await menu.piu.click();
    await ic.click({ button: 'right' });
    await expect(menu.sottomenu).toBeVisible();
  };
  for (const tema of ['light', 'dark']) {
    await app.evaluate((_e, theme) => globalThis.__filoHandlers.applySettingsUpdate({ theme }), tema);
    await apri('#vai', 'openTab');
    await menu.superficie.screenshot({ path: resolve(SHOTS, `icona-${tema}.png`) });
    console.log(tema, (await menu.sottomenu.innerText()).replace(/\n/g, ' / '));
    await page.keyboard.press('Escape');
  }
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ theme: 'light' }));
  await apri('#vai', 'openTab');
  await menu.sottomenu.locator('.sn-menu-combinazione').click();
  await menu.tastiera.press('g');
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'icona-meta.png') });
  console.log('meta:', await menu.sottomenu.locator('.sn-menu-combinazione').innerText());
  await menu.tastiera.press('i');
  await expect(menu.sottomenu.locator('.sn-menu-combinazione')).toContainText('G poi I');
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'icona-assegnata.png') });
  console.log('dopo:', (await menu.sottomenu.innerText()).replace(/\n/g, ' / '));
  // rileggi e avvia, poi clic fuori
  await menu.sottomenu.locator('.sn-menu-combinazione').click();
  await menu.tastiera.press('h');
  await page.mouse.click(600, 20).catch(() => {});
  await page.waitForTimeout(500);
  console.log('menu dopo il clic fuori', await menu.locator('.sn-menu').count());
  await page.keyboard.press('Escape');
  await page.locator('#campo').click();
  await premi(app, ['A'], ['B']);
  await expect(page.locator('#campo')).toHaveValue(/ab/i);
  // la combinazione appena data apre la scheda
  await page.locator('#testo').click();
  await page.locator('#vai').hover();
  const quante = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.tabs.length);
  const n = await quante();
  await premi(app, ['G'], ['I']);
  await expect.poll(quante).toBe(n + 1);
});

test('trascinare dentro e fuori dal +, e il blocco si vede', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  const disp = () => app.evaluate(async () => (await globalThis.chrome.storage.local.get('sn_icon_layout')).sn_icon_layout || null);
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.piu).toBeVisible();
  await menu.piu.click();
  await menu.superficie.waitForTimeout(300);
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'piu-aperto.png') });
  const tutte = await menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [data-sn-icon-id]').evaluateAll((els) => els.map((e) => [e.dataset.snIconId, !!e.closest('.sn-menu-altro'), e.getClientRects().length]));
  console.log('ICONE', JSON.stringify(tutte));
  const dentro = tutte.find((t) => t[1] && t[2]);
  const fuori = tutte.find((t) => !t[1] && t[2]);
  const di = (id) => menu.locator(`.sn-menu-griglia [data-sn-icon-id="${id}"]`).first();
  const p = await di(dentro[0]).boundingBox(); const q = await di(fuori[0]).boundingBox();
  await menu.mouse.move(p.x + 10, p.y + 10); await menu.mouse.down();
  await menu.mouse.move(p.x + 18, p.y + 12, { steps: 3 });
  await menu.mouse.move(q.x + q.width / 2, q.y + q.height / 2, { steps: 6 });
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'trascina.png') });
  await menu.mouse.up();
  await expect.poll(async () => (await disp())?.bloccate || []).toEqual([dentro[0]]);
  const d = await disp();
  console.log('fila', JSON.stringify(d['fila:link']), JSON.stringify(d['altro:link']));
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'dopo-trascina.png') });
  await page.keyboard.press('Escape');
  // annulla dal registro
  const r = await app.evaluate(async () => {
    const H = globalThis.__filoHandlers;
    const Rg = process.mainModule.require('./services/registroCambi');
    const l = await (Rg.elenco ? Rg.elenco() : Rg.lista ? Rg.lista() : null);
    return { chiavi: Object.keys(Rg), l: JSON.stringify(l).slice(0, 800), H: Object.keys(H).slice(0, 60) };
  }).catch((e) => String(e).slice(0, 300));
  console.log('REG', JSON.stringify(r));
});

test('parole alla chat', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const fai = (a) => app.evaluate(async (_e, x) => {
    const r = await globalThis.__filoHandlers.executeFiloAction(x, { confirmed: true });
    return JSON.stringify(r).slice(0, 500);
  }, a);
  const pref = (chiave, valore) => ({ type: 'IMPOSTA_PREFERENZA', chiave, valore });
  for (const a of [
    pref('combinazione_tasto_destro', 'Condividi: Alt+J'),
    pref('combinazione_tasto_destro', 'Cerca: G poi I'),
    pref('combinazione_tasto_destro', 'Copia: Ctrl+T'),
    pref('combinazione_tasto_destro', 'Copia: Alt+J'),
    pref('scorciatoia', 'Traduci: Alt+J'),
    pref('combinazione_tasto_destro', 'Condividi: nessuna'),
    pref('combinazione_tasto_destro', 'Traduci la pagina: Alt+Y'),
    pref('combinazione_tasto_destro', 'Nuova scheda: Alt+U'),
    pref('combinazione_tasto_destro', 'Annulla: Alt+P'),
    pref('combinazione_tasto_destro', 'Nascondi questo riquadro: Alt+P'),
    pref('menu_icone_ordine_uso', 'false'),
    pref('menu_icone_anteprima', '300'),
    pref('menu_icone_anteprima', '99999'),
    pref('menu_icone_anteprima', 'spenta'),
    { type: 'SPOSTA_ICONA', icona: 'Condividi', dove: 'blocca', contesto: 'link' },
    { type: 'SPOSTA_ICONA', icona: 'Condividi', dove: 'blocca' },
    { type: 'SPOSTA_ICONA', icona: 'Condividi', dove: 'sblocca', contesto: 'link' },
    { type: 'PULSANTE_PREFERENZE', pulsante: 'azzera_usi_icone' },
  ]) console.log('CHAT', JSON.stringify(a), '=>', await fai(a).catch((e) => String(e).slice(0, 200)));
  console.log(JSON.stringify(await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); return [s.combinazioni, s.scorciatoie, s.menuIcone]; })));
});
