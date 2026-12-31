import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const SHOTS = resolve('tests/.shots/v');
mkdirSync(SHOTS, { recursive: true });
const SITO = `<!doctype html><html><head><title>Combinazioni</title></head><body style="margin:0;padding:40px;font:16px sans-serif;background:#fdf6e3">
  <p id="testo">Un paragrafo di prova.</p><p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p></body></html>`;
const impo = (app) => app.evaluate(() => globalThis.SN_STORAGE.getSettings());
const usa = (app, c) => app.evaluate(async (_e, c) => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: c }, { scelta: true }); }, c);
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.tabs.length);
// tasti veri allo strato o alla scheda, dal main
const premiMain = (app, dove, keyCode, modifiers = []) => app.evaluate(({ BrowserWindow, webContents }, o) => {
  let wc;
  if (o.dove === 'strato') wc = webContents.getAllWebContents().find((x) => x.getURL().startsWith('filo://menu'));
  else { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito); wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents; }
  wc.sendInputEvent({ type: 'keyDown', keyCode: o.keyCode, modifiers: o.modifiers });
  wc.sendInputEvent({ type: 'keyUp', keyCode: o.keyCode, modifiers: o.modifiers });
}, { dove, keyCode, modifiers });

test('menu: molte combinazioni', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  await usa(app, { search: 'Alt+K', translate: 'G I', explain: 'Q', copy: 'Alt+L X' });
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  const prima = await schede(app);
  await page.locator('#vai').click({ button: 'right' });
  const ic = menu.icona('share');
  await expect(ic).toBeAttached();
  if (!(await ic.isVisible())) await menu.piu.click();
  await ic.click({ button: 'right' });
  const riga = menu.sottomenu.locator('.sn-menu-combinazione');
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'menu-0.png') });
  await riga.click();
  await menu.superficie.screenshot({ path: resolve(SHOTS, 'menu-1.png') });
  let i = 0;
  for (const via of ['tastiera', 'strato', 'scheda']) {
    for (const [nome, k, mod] of [['Control+t', 'T', ['control']], ['Control+c', 'C', ['control']], ['F5', 'F5', []], ['Alt+F4', 'F4', ['alt']], ['Alt+k', 'K', ['alt']], ['g', 'G', []], ['q', 'Q', []], ['Alt+l', 'L', ['alt']], ['Control+w', 'W', ['control']], ['a', 'A', []], ['Tab', 'Tab', []], ['Enter', 'Enter', []], ['Backspace', 'Backspace', []]]) {
      if (via !== 'tastiera' && nome.length === 1) continue;
      const t = Date.now();
      if (via === 'tastiera') await menu.tastiera.press(nome); else await premiMain(app, via, k, mod);
      await page.waitForTimeout(150);
      const subito = (await menu.sottomenu.innerText().catch(() => 'SPARITO')).replace(/\n+/g, ' | ');
      const h1 = await menu.sottomenu.boundingBox().catch(() => null);
      if (via === 'tastiera') await menu.superficie.screenshot({ path: resolve(SHOTS, `menu-t${i++}-${nome}.png`) });
      await page.waitForTimeout(1600);
      const dopo = (await menu.sottomenu.innerText().catch(() => 'SPARITO')).replace(/\n+/g, ' | ');
      const h2 = await menu.sottomenu.boundingBox().catch(() => null);
      console.log(`[${via}] ${nome}: ${Date.now() - t}\n   subito: ${subito} h=${h1?.height} w=${h1?.width}\n   dopo:   ${dopo} h=${h2?.height} w=${h2?.width}\n   salvate ${JSON.stringify((await impo(app)).combinazioni)} schede ${await schede(app) - prima}`);
      if (dopo === 'SPARITO') {
        await page.locator('#vai').click({ button: 'right' });
        await expect(ic).toBeAttached();
        if (!(await ic.isVisible())) await menu.piu.click();
        await ic.click({ button: 'right' });
      }
      if (!/Premi|già|scegli/i.test(await riga.innerText().catch(() => ''))) await riga.click().catch(() => {});
    }
  }
});

test('Preferenze: combinazioni e scorciatoie di Filo', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await usa(app, { search: 'Alt+K', translate: 'G I', explain: 'Q', share: 'Alt+J', copy: 'Alt+L X' });
  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const prima = await schede(app);
  for (const sel of ['[data-combinazione="share"]', '[data-azione="translate-selection"]']) {
    const riga = pref.locator(`#scorciatoieFilo ${sel}`);
    let i = 0;
    for (const [nome, k, mod] of [['Control+t', 'T', ['control']], ['Control+c', 'C', ['control']], ['F5', 'F5', []], ['Alt+F4', 'F4', ['alt']], ['Alt+k', 'K', ['alt']], ['g', 'G', []], ['q', 'Q', []], ['Alt+l', 'L', ['alt']], ['Alt+s', 'S', ['alt']], ['a', 'A', []]]) {
      const inAscolto = await riga.evaluate((r) => r.classList.contains('sc-registra') || !!r.querySelector('.sc-registra'));
      if (!inAscolto) await riga.locator('.sc-tasti').click();
      const b0 = await riga.boundingBox();
      await premiMain(app, 'scheda', k, mod);
      await pref.waitForTimeout(150);
      const s = (await riga.innerText()).replace(/\n+/g, ' | ');
      const b1 = await riga.boundingBox();
      if (i++ < 5) await pref.screenshot({ path: resolve(SHOTS, `pref-${sel.replace(/\W/g, '')}-${nome}.png`) });
      await pref.waitForTimeout(1600);
      const d = (await riga.innerText()).replace(/\n+/g, ' | ');
      console.log(`${sel} ${nome} (ascoltava ${inAscolto}) h ${b0.height}->${b1.height}\n   subito: ${s}\n   dopo: ${d}\n   ${JSON.stringify((await impo(app)).combinazioni)} ${JSON.stringify((await impo(app)).scorciatoie)} schede ${await schede(app) - prima}`);
    }
    // rifiutata poi una buona
    await pref.keyboard.press('Escape');
  }
});

test('Preferenze: rifiutata, poi clic fuori / Esc / combinazione buona', async ({ app, openTab }) => {
  await usa(app, { search: 'Alt+K', share: 'Alt+J' });
  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const riga = pref.locator('#scorciatoieFilo [data-combinazione="share"]');
  await riga.locator('.sc-tasti').click();
  await pref.keyboard.press('Alt+K');
  await pref.waitForTimeout(200);
  await pref.keyboard.press('Alt+U');
  await pref.waitForTimeout(200);
  console.log('dopo buona subito', (await riga.innerText()).replace(/\n+/g, ' | '));
  await pref.waitForTimeout(1600);
  console.log('dopo buona', (await riga.innerText()).replace(/\n+/g, ' | '), JSON.stringify((await impo(app)).combinazioni));
  await riga.locator('.sc-tasti').click();
  await pref.keyboard.press('Alt+K');
  await pref.waitForTimeout(200);
  await pref.locator('#sec-scorciatoie').click({ position: { x: 3, y: 3 } });
  await pref.waitForTimeout(500);
  console.log('dopo clic fuori', (await riga.innerText()).replace(/\n+/g, ' | '), JSON.stringify((await impo(app)).combinazioni));
  // Alt+U poi Alt+K: la seconda è di Cerca, ma come passo di una sequenza
  await riga.locator('.sc-tasti').click();
  await pref.keyboard.press('Alt+P');
  await pref.keyboard.press('Alt+K');
  await pref.waitForTimeout(200);
  console.log('sequenza buona+presa', (await riga.innerText()).replace(/\n+/g, ' | '));
  await pref.waitForTimeout(1600);
  console.log('   poi', (await riga.innerText()).replace(/\n+/g, ' | '), JSON.stringify((await impo(app)).combinazioni));
  // la propria combinazione ripremuta
  await riga.locator('.sc-tasti').click();
  await pref.keyboard.press('Alt+U');
  await pref.waitForTimeout(1700);
  console.log('ripremuta', (await riga.innerText()).replace(/\n+/g, ' | '), JSON.stringify((await impo(app)).combinazioni));
  // tenuto premuto
  await riga.locator('.sc-tasti').click();
  await pref.keyboard.down('Alt'); for (let i = 0; i < 5; i++) await pref.keyboard.down('KeyK'); await pref.keyboard.up('KeyK'); await pref.keyboard.up('Alt');
  await pref.waitForTimeout(200);
  console.log('tenuto', (await riga.innerText()).replace(/\n+/g, ' | '));
});
