// Esplorazione del giro 7 (#2556): si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '../../.shots/v7');
mkdirSync(SHOTS, { recursive: true });
const SITO = `<!doctype html><html><head><title>Icona</title></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:3400px;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova da selezionare col mouse, lungo abbastanza da stare su più righe quando la colonna è stretta e il testo deve andare a capo.</p>
  <p><a id="vai" href="https://esempio.it/pagina">un collegamento</a></p>
  <p><textarea id="campo" rows="3" cols="50">Una frase scritta nel campo, da tagliare.</textarea></p>
  <div id="riquadro" style="width:300px;height:120px;background:#cde">riquadro</div>
  <div id="ed" contenteditable style="margin-top:30px;width:260px;border:1px solid #aaa">Testo scrivibile su più righe da tagliare per vedere cosa succede al velo.</div>
  <script>window.tasti = []; addEventListener('keydown', (e) => window.tasti.push(e.key), true);</script>
  </body></html>`;
const ICONE = '.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [data-sn-icon-id]';
const inVista = (menu) => menu.locator(ICONE)
  .evaluateAll((els) => els.filter((e) => e.getClientRects().length && !e.closest('.sn-menu-altro')).map((e) => e.dataset.snIconId));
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
async function trascina(menu, da, a, dy = 0) {
  const [p, q] = [await da.boundingBox(), await a.boundingBox()];
  await menu.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
  await menu.mouse.down();
  await menu.mouse.move(p.x + p.width / 2 + 8, p.y + p.height / 2 + 2, { steps: 3 });
  await menu.mouse.move(q.x + q.width / 2, q.y + q.height / 2 + dy, { steps: 6 });
  await menu.mouse.up();
}
const chiedi = (app, azione) => app.evaluate((_e, a) => globalThis.__filoHandlers.executeFiloAction(a, { confirmed: true }), azione);

test('A svuotare la griglia e riempirla di nuovo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.piu).toBeVisible();
  const prima = await inVista(menu);
  console.log('prima', prima);
  for (let i = 0; i < prima.length; i++) {
    const ora = await inVista(menu);
    if (!ora.length) break;
    await trascina(menu, menu.locator(`.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [data-sn-icon-id="${ora[0]}"]`), menu.piu);
    await expect.poll(async () => (await inVista(menu)).length).toBeLessThan(ora.length).catch((e) => console.log('fermo', String(e).slice(0, 200)));
  }
  console.log('dopo', await inVista(menu));
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'A-vuota.png') });
  await page.keyboard.press('Escape');
  await page.locator('#vai').click({ button: 'right' });
  await page.waitForTimeout(600);
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'A-vuota-riaperta.png') });
  console.log('riaperta', await inVista(menu), 'piu', await menu.piu.count());
  await menu.piu.click();
  await page.waitForTimeout(400);
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'A-vuota-piu.png') });
  // Rimettere la prima accanto al «+».
  const altra = menu.locator('.sn-menu-altro [data-sn-icon-id]').last();
  const id = await altra.getAttribute('data-sn-icon-id');
  await trascina(menu, altra, menu.locator('.sn-menu-row-overflow').first());
  await page.waitForTimeout(300);
  console.log('sul + ', id, await inVista(menu));
  const zone = await menu.locator('.sn-menu-griglia *').evaluateAll((els) => els.filter((e) => e.children.length).map((e) => `${e.className} ${JSON.stringify(e.getBoundingClientRect())} ${e.hidden}`));
  console.log(zone.join('\n'));
});

test('B anteprima con zoom, scorrimento, più righe, tema scuro', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.evaluate(() => scrollTo(0, 120));
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents.setZoomFactor(1.5); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const s = getSelection(); s.selectAllChildren(document.getElementById('ed')); document.getElementById('ed').focus(); });
  const b = await page.locator('#ed').boundingBox();
  await page.locator('#ed').click({ button: 'right', position: { x: 60, y: 12 } });
  const taglia = menu.icona('cut');
  await expect(taglia).toBeAttached();
  if (!(await taglia.isVisible())) await menu.piu.click();
  await taglia.hover();
  await page.waitForTimeout(500);
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'B-zoom.png') });
  const pezzi = await menu.locator('.sn-menu-velo-pezzo').evaluateAll((els) => els.map((e) => JSON.stringify(e.getBoundingClientRect())));
  console.log('box', b, 'pezzi', pezzi, await page.evaluate(() => [...getSelection().getRangeAt(0).getClientRects()].map((r) => [r.x, r.y, r.width, r.height])));
  await page.screenshot({ path: resolve(SHOTS, 'B-pagina.png') });
});

test('C menu dell\'icona, chiaro e scuro', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  for (const theme of ['light', 'dark']) {
    await app.evaluate((_e, t) => globalThis.__filoHandlers.applySettingsUpdate({ theme: t }), theme);
    await page.locator('#vai').click({ button: 'right' });
    const c = menu.icona('share');
    await expect(c).toBeAttached();
    if (!(await c.isVisible())) await menu.piu.click();
    await c.click({ button: 'right' });
    await expect(menu.sottomenu).toBeVisible();
    await menu.superficie.screenshot({ path: resolve(SHOTS, `C-${theme}.png`) });
    await menu.sottomenu.locator('.sn-menu-combinazione').click();
    await menu.tastiera.press('Alt+J');
    await menu.superficie.screenshot({ path: resolve(SHOTS, `C-ascolto-${theme}.png`) });
    await page.waitForTimeout(1300);
    await menu.superficie.screenshot({ path: resolve(SHOTS, `C-messa-${theme}.png`) });
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
});

test('D a parole: combinazioni, ordine, attesa', async ({ app }) => {
  const set = async (chiave, valore) => {
    const r = await chiedi(app, { type: 'IMPOSTA_PREFERENZA', chiave, valore });
    console.log(chiave, '|', valore, '→', JSON.stringify(r).slice(0, 400));
    return r;
  };
  await set('combinazione_tasto_destro', 'Traduci: Ctrl+J');
  await set('combinazione_tasto_destro', 'Copia: G poi I');
  await set('combinazione_tasto_destro', 'Taglia: Ctrl+T');
  await set('combinazione_tasto_destro', 'Taglia: Ctrl+J');
  await set('combinazione_tasto_destro', 'Taglia: G');
  await set('combinazione_tasto_destro', 'Nascondi: alt+h');
  await set('combinazione_tasto_destro', 'Copia: nessuna');
  await set('combinazione_tasto_destro', 'Pippo: alt+h');
  await set('combinazione_tasto_destro', '<b>x</b>: alt+h');
  await set('menu_icone_attesa_anteprima', '-5');
  await set('menu_icone_anteprima_ms', '500');
  await set('menu_icone_ordine_uso', 'no');
  console.log(JSON.stringify(await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); return [s.combinazioni, s.menuIcone]; })));
});

test('E combinazione: contenteditable, selezione, tab tenuto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  await app.evaluate(async () => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { copy: 'Alt+C', cut: 'Alt+X', share: 'G I', paste: 'Alt+V', hideBox: 'Alt+H' } }, { scelta: true }); });
  // Copia della selezione, col puntatore altrove (sul collegamento): come un tasto destro lì.
  await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('testo')));
  await page.locator('#testo').hover();
  await premi(app, ['C', ['alt']]);
  await page.waitForTimeout(700);
  console.log('copia', (await app.evaluate(({ clipboard }) => clipboard.readText())).slice(0, 40));
  // Taglia dentro il contenteditable.
  await page.locator('#ed').click();
  await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('ed')));
  await page.locator('#ed').hover();
  await premi(app, ['X', ['alt']]);
  await page.waitForTimeout(700);
  console.log('taglia ed', JSON.stringify(await page.locator('#ed').innerText()));
  await premi(app, ['V', ['alt']]);
  await page.waitForTimeout(700);
  console.log('incolla ed', JSON.stringify(await page.locator('#ed').innerText()));
  // Lettere nel contenteditable.
  await page.locator('#ed').click();
  await premi(app, ['g'], ['i']);
  await page.waitForTimeout(500);
  console.log('lettere ed', JSON.stringify(await page.locator('#ed').innerText()));
  await page.locator('#riquadro').hover();
  await premi(app, ['H', ['alt']]);
  await page.waitForTimeout(700);
  console.log('nascosto', await page.locator('#riquadro').isVisible(), 'tasti', JSON.stringify(await page.evaluate(() => window.tasti)));
});
