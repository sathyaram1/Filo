// #1283 — «Salva per dopo»: la conferma si vede sopra lo schermo intero (da Alt+S e dalla voce del menu); sulle pagine di
// Filo la voce non compare e Alt+S avvisa senza salvare (la pagina d'errore resta l'eccezione); Alt+S a raffica salva
// tutte le schede.

import { test, expect } from './fixtures/electron.mjs';
import { mettiNellaBarra } from './helpers/barra.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

function dispatchAltS(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    globalThis.__filoShortcuts.dispatch('save-for-later', win);
  });
}

const salvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  return tm.tabs.map((t) => t.url);
});

const VOCE_SALVA = '.sn-menu-row:not(.sn-menu-altro) [data-sn-icon-id="saveForLater"]';

const PAGINA_VIDEO = (titolo) => `<!doctype html><html><head><title>${titolo}</title></head><body style="margin:0">
  <div id="stage" style="width:480px;height:320px;background:#000;position:relative">
    <video id="player" width="320" height="180" style="background:#111"></video>
  </div></body></html>`;

async function aSchermoIntero(page, id) {
  await page.evaluate((x) => { document.getElementById(x).requestFullscreen().catch(() => {}); }, id).catch(() => {});
  // Senza gesto dell'utente la richiesta va dal main, come il tasto del lettore.
  if (!(await page.evaluate(() => !!document.fullscreenElement))) {
    await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
  }
  await page.waitForFunction((x) => document.fullscreenElement && document.fullscreenElement.id === x, id, { timeout: 8000 });
}

async function entraASchermoIntero(app, page, id) {
  await app.evaluate(({ BrowserWindow }, x) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const tab = win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId);
    return tab.view.webContents.executeJavaScript(`document.getElementById(${JSON.stringify(x)}).requestFullscreen().catch(()=>{}); true`, true);
  }, id);
  await aSchermoIntero(page, id);
}

// Il centro della conferma è la conferma: niente le sta sopra, nemmeno l'elemento a schermo intero.
async function confermaInCima(page) {
  const pill = page.locator('.sn-save-confirm');
  await expect(pill, 'la conferma di «Salva per dopo» non è comparsa').toBeVisible({ timeout: 8000 });
  console.log('DEBUG', await pill.evaluate((el) => {
    const h = el.parentNode; const r = el.getBoundingClientRect();
    const s = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    h.hidePopover(); h.showPopover();
    const s2 = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return JSON.stringify({ tutti: document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).map((e) => e.tagName + '.' + e.className), pe: getComputedStyle(el).pointerEvents, z: getComputedStyle(h).zIndex, s2: s2 && s2.tagName, top: [...document.querySelectorAll(':modal, :popover-open, :fullscreen')].map((e) => e.tagName), parent: h.parentNode && h.parentNode.tagName, pop: h.getAttribute('popover'), open: h.matches(':popover-open'), r: [r.left, r.top, r.width, r.height], sopra: s && (s.tagName + '.' + s.className), fs: document.fullscreenElement && document.fullscreenElement.tagName, w: innerWidth, hh: innerHeight, hr: JSON.stringify(h.getBoundingClientRect()) });
  }));
  await expect.poll(() => pill.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const sopra = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!sopra && (sopra === el || el.contains(sopra));
  }), { timeout: 3000, message: 'la conferma resta dietro lo schermo intero' }).toBe(true);
}

test('a schermo intero la conferma di Alt+S si vede sopra il lettore', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA_VIDEO('Video intero'));
  await entraASchermoIntero(app, page, 'stage');
  await dispatchAltS(app);
  await confermaInCima(page);
  try { await page.screenshot({ path: 'tests/.shots/salva-per-dopo-schermo-intero.png' }); } catch (_) {}
});

test('col <video> stesso a schermo intero (tasto del lettore) la conferma si vede sopra', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA_VIDEO('Solo video'));
  await entraASchermoIntero(app, page, 'player');
  await dispatchAltS(app);
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/.shots/debug-video.png' });
  await page.evaluate(() => { window.__t = []; for (const t of ['pointerdown', 'click']) document.addEventListener(t, (e) => window.__t.push(t + ':' + e.composedPath()[0].tagName + '.' + (e.composedPath()[0].className || '')), true); });
  await page.mouse.click(300, 300);
  await page.mouse.click(1100, 800);
  await page.waitForTimeout(300);
  console.log('DEBUG2', JSON.stringify(await page.evaluate(() => window.__t)));
  await confermaInCima(page);
});

test('a schermo intero la voce «Salva per dopo» del menu mostra la conferma sopra', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA_VIDEO('Video dal menu'));
  await mettiNellaBarra(app, ['saveForLater'], 'fila:pagina');
  await entraASchermoIntero(app, page, 'stage');
  await page.locator('#stage').click({ button: 'right', position: { x: 420, y: 280 } });
  await menuDi(page).locator(VOCE_SALVA).click();
  await confermaInCima(page);
});

test('sull\'Editor la voce non c\'è e Alt+S avvisa senza salvare né chiudere', async ({ app, openTab, testServer, avvisi }) => {
  await mettiNellaBarra(app, ['saveForLater'], 'fila:pagina');
  // Sulla pagina web la voce c'è: è la fila dell'utente.
  const web = await testServer.openReady(openTab, '<!doctype html><html><head><title>Web</title></head><body style="margin:0;height:100vh"></body></html>');
  await web.mouse.click(300, 300, { button: 'right' });
  await expect(menuDi(web).locator(VOCE_SALVA)).toBeVisible({ timeout: 8000 });
  await web.keyboard.press('Escape');

  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  await editor.mouse.click(600, 400, { button: 'right' });
  const menu = menuDi(editor);
  await expect(menu.locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await expect(menu.locator(VOCE_SALVA)).toHaveCount(0);
  await editor.keyboard.press('Escape');

  const prima = await schede(app);
  await dispatchAltS(app);
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show .shell-notif-msg')).toHaveText('Le pagine di Filo non si salvano per dopo: qui non c\'è niente da mettere da parte', { timeout: 8000 });
  await editor.waitForTimeout(500);
  expect(await schede(app), 'l\'Editor resta aperto').toEqual(prima);
  expect(await salvate(app), '«Aperti per dopo» non cambia').toEqual([]);
});

test('sulla pagina d\'errore la voce del menu mette da parte il sito non caricato', async ({ app, shell }) => {
  await mettiNellaBarra(app, ['saveForLater'], 'fila:pagina');
  const url = 'http://127.0.0.1:9/sito-giu';
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let errore = null;
  await expect.poll(() => { errore = app.windows().find((w) => { try { return w.url().startsWith('filo://error/'); } catch (_) { return false; } }); return !!errore; }, { timeout: 10_000 }).toBe(true);
  await errore.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await errore.mouse.click(40, 40, { button: 'right' });
  await menuDi(errore).locator(VOCE_SALVA).click();
  await expect(errore.locator('.sn-save-confirm')).toBeVisible({ timeout: 5000 });
  expect(await salvate(app)).toEqual([url]);
});

test('tre Alt+S a mezzo secondo salvano e chiudono tre schede', async ({ app, openTab, testServer }) => {
  const indirizzi = [];
  for (const t of ['Uno', 'Due', 'Tre']) {
    const html = `<!doctype html><html><head><title>${t}</title></head><body style="margin:0;height:100vh"><h1>${t}</h1></body></html>`;
    indirizzi.push(testServer.html(html));
  }
  for (const u of indirizzi) {
    const p = await openTab(u);
    await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  }
  for (let i = 0; i < 3; i += 1) {
    await dispatchAltS(app);
    await new Promise((r) => setTimeout(r, 500));
  }
  await expect.poll(async () => (await salvate(app)).sort(), { timeout: 15_000 }).toEqual([...indirizzi].sort());
  await expect.poll(async () => (await schede(app)).filter((u) => indirizzi.includes(u)), { timeout: 15_000 }).toEqual([]);
});
