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

// Con un gesto dell'utente, come il tasto del lettore.
async function entraASchermoIntero(app, page, id) {
  await app.evaluate(({ BrowserWindow }, x) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const tab = win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId);
    return tab.view.webContents.executeJavaScript(`document.getElementById(${JSON.stringify(x)}).requestFullscreen().catch(()=>{}); true`, true);
  }, id);
  await page.waitForFunction((x) => document.fullscreenElement && document.fullscreenElement.id === x, id, { timeout: 8000 });
}

// Il centro della conferma è la conferma: niente le sta sopra, nemmeno l'elemento a schermo intero.
async function confermaInCima(page) {
  const pill = page.locator('.sn-save-confirm');
  await expect(pill, 'la conferma di «Salva per dopo» non è comparsa').toBeVisible({ timeout: 8000 });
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

// Un <video> o un <iframe> non disegnano figli, e fuori dall'elemento pieno il browser non dà i clic (#1719): la conferma
// si vede E risponde, e il clic apre la lista invece di andare al video.
const apertaLaLista = (app) => expect.poll(() => app.windows().some((w) => { try { return /highlight=/.test(w.url()); } catch (_) { return false; } }),
  { timeout: 8000, message: 'il clic sulla conferma non apre la lista' }).toBe(true);
async function clicNelCentro(page) {
  const r = await page.locator('.sn-save-confirm').boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
}

test('col <video> stesso a schermo intero (tasto del lettore) la conferma si vede sopra e risponde al clic', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA_VIDEO('Solo video'));
  await entraASchermoIntero(app, page, 'player');
  await dispatchAltS(app);
  await confermaInCima(page);
  try { await page.screenshot({ path: 'tests/.shots/salva-per-dopo-video-intero.png' }); } catch (_) {}
  await clicNelCentro(page);
  await apertaLaLista(app);
});

test('con un <iframe> a schermo intero (video incorporato) la conferma si vede sopra e risponde al clic', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><html><body style="margin:0;background:#000"></body></html>');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Incorporato</title></head><body style="margin:0"><iframe id="f" src="${dentro}" allowfullscreen width="480" height="270"></iframe></body></html>`);
  await entraASchermoIntero(app, page, 'f');
  await dispatchAltS(app);
  await confermaInCima(page);
  await clicNelCentro(page);
  await apertaLaLista(app);
});

test('con una finestra modale del sito aperta la conferma di Alt+S sta sopra e risponde al clic', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Modale</title></head><body style="margin:0;height:100vh"><dialog id="m" style="width:300px;height:100px">Accetta i cookie</dialog><script>document.getElementById("m").showModal()</script></body></html>');
  await dispatchAltS(app);
  await confermaInCima(page);
  await clicNelCentro(page);
  await apertaLaLista(app);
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
  // Nel documento, senza selezione: la fila di chi scrive, dove l'utente l'ha portata.
  await mettiNellaBarra(app, ['saveForLater'], 'fila:cursore');
  await editor.locator('#doc').click({ button: 'right' });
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

for (const [nome, passoMs] of [['a mezzo secondo', 500], ['quasi insieme', 120]]) {
test(`tre Alt+S ${nome} salvano e chiudono tre schede`, async ({ app, openTab, testServer }) => {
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
    await new Promise((r) => setTimeout(r, passoMs));
  }
  await expect.poll(async () => (await salvate(app)).sort(), { timeout: 15_000 }).toEqual([...indirizzi].sort());
  await expect.poll(async () => (await schede(app)).filter((u) => indirizzi.includes(u)), { timeout: 15_000 }).toEqual([]);
});
}

// #1719 — la scheda davanti non risponde (bloccata, o ancora in caricamento): gli Alt+S arrivati mentre Filo la aspetta
// non si perdono, valgono dopo la sua risposta per le schede che restano davanti.
test('tre Alt+S partendo da una scheda che non risponde salvano e chiudono tre schede', async ({ app, openTab, testServer }) => {
  const indirizzi = [];
  for (const t of ['Prima', 'Seconda', 'Bloccata']) {
    indirizzi.push(testServer.html(`<!doctype html><html><head><title>${t}</title></head><body style="margin:0;height:100vh"><h1>${t}</h1></body></html>`));
  }
  let ultima = null;
  for (const u of indirizzi) {
    ultima = await openTab(u);
    await ultima.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  }
  await ultima.evaluate(() => { setTimeout(() => { const t = Date.now(); while (Date.now() - t < 6000) { /* occupata */ } }, 50); });
  await ultima.waitForTimeout(200);
  for (let i = 0; i < 3; i += 1) {
    await dispatchAltS(app);
    await new Promise((r) => setTimeout(r, 300));
  }
  await expect.poll(async () => (await salvate(app)).sort(), { timeout: 25_000 }).toEqual([...indirizzi].sort());
  await expect.poll(async () => (await schede(app)).filter((u) => indirizzi.includes(u)), { timeout: 15_000 }).toEqual([]);
});
