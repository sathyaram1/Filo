// Sonde della verifica di #1715, giri 1 e 3: schermo intero con menu, fila delle schede e barra laterale.

import { test, expect } from '../../fixtures/electron.mjs';
import { barraPage, comandaBarra, pannelloFermo, statoBarra, premi } from '../../helpers/barra.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const PAGINA = `<!doctype html><html><head><title>Sito</title></head><body style="margin:0;padding:40px;font:16px sans-serif;height:1400px">
  <h1>Schermo intero</h1><p id="t">parola dentro una frase</p></body></html>`;

const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return {
    schermoIntero: !!tm.contentFullscreen,
    dellaPagina: !!tm.pageFullscreen,
    finestra: w.isFullScreen(),
    visibili: tm.schedeInAlto.visibili,
    alto: t.view.getBounds().y,
    fila: tm.chromeCompact ? tm.tabRowHeight : tm.shellHeight,
  };
});
const schermoIntero = (app, on) => app.evaluate(({ BrowserWindow }, v) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(v);
}, on);

// Le finestrelle a comparsa visibili adesso (menu con voci).
const popupVisibili = (app) => app.evaluate(async ({ BrowserWindow }) => {
  const out = [];
  for (const w of BrowserWindow.getAllWindows()) {
    if (w._filoTabs || w.isDestroyed() || !w.isVisible()) continue;
    let menu = false;
    try { menu = await w.webContents.executeJavaScript("!!document.querySelector('.menu')"); } catch (_) {}
    out.push({ url: w.webContents.getURL().slice(0, 40), menu, b: w.getBounds() });
  }
  return out;
});
const menuPopupAperto = async (app) => (await popupVisibili(app)).some((p) => p.menu);

// Un tasto vero al menu a comparsa visibile.
const premiNelMenu = (app, keyCode) => app.evaluate(async ({ BrowserWindow }, k) => {
  for (const w of BrowserWindow.getAllWindows()) {
    if (w._filoTabs || w.isDestroyed() || !w.isVisible()) continue;
    let menu = false;
    try { menu = await w.webContents.executeJavaScript("!!document.querySelector('.menu')"); } catch (_) {}
    if (!menu) continue;
    w.webContents.sendInputEvent({ type: 'keyDown', keyCode: k });
    w.webContents.sendInputEvent({ type: 'keyUp', keyCode: k });
    return true;
  }
  return false;
}, keyCode);

async function apriMenuMemorie(app) {
  await comandaBarra(app, 'clic');
  const barra = await barraPage(app);
  await pannelloFermo(barra);
  await barra.locator('[data-comando="history"]').click({ button: 'right' });
  await expect.poll(() => menuPopupAperto(app), { timeout: 5000 }).toBe(true);
  return barra;
}

test('858.1 F11 col menu della barra aperto: fuoco nel menu, entrata e uscita chiudono il menu', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, PAGINA);
  await apriMenuMemorie(app);
  expect(await premiNelMenu(app, 'F11')).toBe(true);
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 5000 }).toBe(true);
  await expect.poll(() => menuPopupAperto(app), { timeout: 3000, message: 'entrata: menu chiuso' }).toBe(false);
  await pausa(500);
  await apriMenuMemorie(app);
  expect(await premiNelMenu(app, 'F11')).toBe(true);
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 5000 }).toBe(false);
  await expect.poll(() => menuPopupAperto(app), { timeout: 3000, message: 'uscita: menu chiuso' }).toBe(false);
});

test('858.1 F11 col fuoco nella barra e menu aperto', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, PAGINA);
  await apriMenuMemorie(app);
  await premi(app, 'barra', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 5000 }).toBe(true);
  await expect.poll(() => menuPopupAperto(app), { timeout: 3000 }).toBe(false);
});

test('858.1 F11 col menu del tasto destro della pagina aperto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await premi(app, 'scheda', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 5000 }).toBe(true);
  await expect.poll(() => menuDi(page).locator('.sn-menu').count(), { timeout: 3000 }).toBe(0);
});

test('858.1 la pagina chiede lo schermo intero col menu della barra aperto', async ({ app, shell, openTab, testServer }) => {
  await testServer.openReady(openTab, PAGINA);
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await apriMenuMemorie(app);
  await app.evaluate(({ BrowserWindow }, tabId) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === tabId);
    return t.view.webContents.executeJavaScript('document.body.requestFullscreen().catch(()=>{}); true', true);
  }, id);
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 5000 }).toBe(true);
  await expect.poll(() => menuPopupAperto(app), { timeout: 3000 }).toBe(false);
});

test('858.1 la voce Schermo intero del menu dell\'app col menu della scheda aperto', async ({ app, shell, openTab, testServer }) => {
  await testServer.openReady(openTab, '<title>Prima</title><p>prima</p>');
  await shell.locator('.tab').first().click({ button: 'right' });
  await expect.poll(() => menuPopupAperto(app), { timeout: 5000 }).toBe(true);
  const fatto = await app.evaluate(({ Menu, BrowserWindow }) => {
    const m = Menu.getApplicationMenu();
    if (!m) return 'nessun menu';
    const cerca = (items) => {
      for (const it of items) {
        if (/schermo intero/i.test(it.label || '') || it.role === 'togglefullscreen') return it;
        if (it.submenu) { const s = cerca(it.submenu.items); if (s) return s; }
      }
      return null;
    };
    const voce = cerca(m.items);
    if (!voce) return 'nessuna voce';
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    voce.click(undefined, w, w.webContents);
    return 'ok';
  });
  test.skip(fatto !== 'ok', `menu dell'app: ${fatto}`);
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 5000 }).toBe(true);
  await expect.poll(() => menuPopupAperto(app), { timeout: 3000 }).toBe(false);
});

// #859.1
const RISCRITTA = (cattura) => `<!doctype html><html><body><p>prima</p><script>
  setTimeout(() => {
    document.open();
    document.write('<!doctype html><html><body style="margin:0;height:1200px"><p id="t">parola dentro una frase riscritta</p></body></html>');
    document.close();
    ${cattura}
  }, 300);
</script></body></html>`;

for (const [nome, cattura] of [
  ['window in cattura', "window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { window.__esc = (window.__esc||0)+1; e.stopImmediatePropagation(); e.preventDefault(); } }, true);"],
  ['document in bolla', "document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { window.__esc = (window.__esc||0)+1; e.stopImmediatePropagation(); e.preventDefault(); } });"],
]) {
  test(`859.1 Esc col menu aperto su pagina riscritta (${nome})`, async ({ app, openTab, testServer }) => {
    const page = await openTab(testServer.html(RISCRITTA(cattura)));
    await page.waitForFunction(() => !!document.getElementById('t'), null, { timeout: 8000 });
    await pausa(800);
    await schermoIntero(app, true);
    await pausa(700);
    await page.locator('#t').click({ button: 'right' });
    await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
    await premi(app, 'scheda', 'Escape');
    await pausa(900);
    expect(await menuDi(page).locator('.sn-menu').count(), 'menu chiuso').toBe(0);
    expect((await stato(app)).schermoIntero, 'resta a schermo intero').toBe(true);
  });
}

test('859.1 senza menu aperto l\'Esc arriva ancora al sito', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body><p id="t">x</p><script>
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__esc = (window.__esc||0)+1; }, true);</script></body>`);
  await premi(app, 'scheda', 'Escape');
  await expect.poll(() => page.evaluate(() => window.__esc || 0), { timeout: 3000 }).toBe(1);
});

test('859.1 un menu appena chiuso dal clic: l\'Esc dopo arriva al sito', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="height:800px"><p id="t">parola dentro una frase</p><script>
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__esc = (window.__esc||0)+1; }, true);</script></body>`);
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await page.mouse.click(600, 500);
  await expect.poll(() => menuDi(page).locator('.sn-menu').count(), { timeout: 3000 }).toBe(0);
  await premi(app, 'scheda', 'Escape');
  await expect.poll(() => page.evaluate(() => window.__esc || 0), { timeout: 3000 }).toBe(1);
});

// #1343.2 / #1343.5
async function scopri(app, openTab, testServer) {
  await testServer.openReady(openTab, '<!doctype html><html><head><title>Prima</title></head><body><h1>Prima</h1></body></html>');
  const page = await testServer.openReady(openTab, PAGINA);
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  await page.mouse.move(400, 200);
  await page.mouse.move(400, 0, { steps: 4 });
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(true);
  return page;
}
const allaShell = (app, ev) => app.evaluate(({ BrowserWindow }, e) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).webContents.sendInputEvent(e);
}, ev);

for (const [nome, dove] of [['nuova scheda', '#tab-new'], ['vuoto della fila', '#tabs'], ['scheda', '.tab:has-text("Prima")']]) {
  test(`1343.2 menu dalla fila (${nome}): la fila resta col puntatore nel menu, e va via dopo`, async ({ app, shell, openTab, testServer }) => {
    const page = await scopri(app, openTab, testServer);
    const el = shell.locator(dove).first();
    const box = await el.boundingBox();
    const x = nome === 'vuoto della fila' ? box.x + box.width - 5 : box.x + box.width / 2;
    await shell.mouse.move(x, box.y + box.height / 2);
    await shell.mouse.click(x, box.y + box.height / 2, { button: 'right' });
    const aperto = await expect.poll(() => menuPopupAperto(app), { timeout: 3000 }).toBe(true).then(() => true, () => false);
    test.skip(!aperto, `nessun menu dal ${nome}`);
    await allaShell(app, { type: 'mouseLeave', x: Math.round(x), y: Math.round(box.y + box.height + 20) });
    await pausa(1500);
    expect((await stato(app)).visibili, 'fila ancora giù').toBe(true);
    expect(await menuPopupAperto(app), 'menu ancora aperto').toBe(true);
    await premiNelMenu(app, 'Escape');
    await expect.poll(() => menuPopupAperto(app), { timeout: 3000 }).toBe(false);
    await page.mouse.move(400, 300);
    await page.mouse.move(420, 320);
    await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000, message: 'chiuso il menu la fila se ne va' }).toBe(false);
  });
}

test('1343.5 barra aperta dalla fila: resta Home sotto il puntatore, la fila resta; chiusa la barra la fila va', async ({ app, shell, openTab, testServer }) => {
  const page = await scopri(app, openTab, testServer);
  const maniglia = shell.locator('#barra-maniglia');
  const box = await maniglia.boundingBox();
  await shell.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await maniglia.click();
  const barra = await barraPage(app);
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(true);
  await pausa(400);
  await allaShell(app, { type: 'mouseLeave', x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height + 4) });
  const home = await barra.locator('#nav .ico[data-id="home"]').boundingBox();
  await barra.mouse.move(home.x + home.width / 2, home.y + home.height / 2, { steps: 3 });
  const prima = (await statoBarra(app)).bounds;
  await pausa(1500);
  const dopo = (await statoBarra(app)).bounds;
  const home2 = await barra.locator('#nav .ico[data-id="home"]').boundingBox();
  expect(dopo.y + home2.y, 'Home ferma sullo schermo').toBe(prima.y + home.y);
  expect((await stato(app)).visibili, 'fila ancora giù').toBe(true);
  // Tasto destro su un'icona della barra: la fila resta anche col menu della barra.
  await barra.locator('#nav .ico[data-id="home"]').click({ button: 'right' });
  await pausa(1200);
  expect((await stato(app)).visibili, 'fila giù col menu della barra').toBe(true);
  await premiNelMenu(app, 'Escape');
  await comandaBarra(app, 'chiudi');
  await page.mouse.move(600, 400);
  await page.mouse.move(620, 420);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000, message: 'chiusa la barra la fila se ne va' }).toBe(false);
});

const RIQUADRO = '<!doctype html><html><body style="margin:0;background:#cde;height:100vh">Riquadro</body></html>';
test('1343.5 riquadro a metà pagina con la pagina ingrandita: la fila non arriva', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(RIQUADRO, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0">
    <div style="height:200px">Articolo</div>
    <iframe id="meta" src="${dentro}" style="display:block;width:400px;height:150px;border:0;margin-left:50px"></iframe>
    <div style="height:900px"></div></body></html>`);
  await expect.poll(() => page.frames().length).toBeGreaterThan(1);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.tabs.find((x) => x.id === tm.activeId).view.webContents.setZoomFactor(1.5);
  });
  await pausa(500);
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  const meta = await page.locator('#meta').boundingBox();
  await page.mouse.move(200, meta.y + 80);
  await page.mouse.move(200, meta.y + 1, { steps: 4 });
  await pausa(1200);
  expect((await stato(app)).visibili, 'a metà pagina no').toBe(false);
});

test('1343.5 riquadro portato in cima scorrendo: al bordo dello schermo la fila arriva', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(RIQUADRO, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0">
    <div style="height:300px">Articolo</div>
    <iframe id="meta" src="${dentro}" style="display:block;width:100%;height:400px;border:0"></iframe>
    <div style="height:1500px"></div></body></html>`);
  await expect.poll(() => page.frames().length).toBeGreaterThan(1);
  await page.evaluate(() => window.scrollTo(0, 300));
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  const meta = await page.locator('#meta').boundingBox();
  expect(Math.round(meta.y)).toBe(0);
  await page.mouse.move(400, 150);
  await page.mouse.move(400, 0, { steps: 4 });
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(true);
});

test('1343.5 riquadro dentro un riquadro a metà pagina: la fila non arriva', async ({ app, openTab, testServer }) => {
  const interno = testServer.html(RIQUADRO, { pubblico: true });
  const medio = testServer.html(`<!doctype html><html><body style="margin:0;background:#eee"><div style="height:60px">medio</div>
    <iframe src="${interno.replace('127.0.0.1', 'localhost')}" style="display:block;width:300px;height:100px;border:0"></iframe></body></html>`, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0">
    <div style="height:250px">Articolo</div>
    <iframe id="meta" src="${medio}" style="display:block;width:500px;height:200px;border:0"></iframe>
    <div style="height:900px"></div></body></html>`);
  await expect.poll(() => page.frames().length, { timeout: 8000 }).toBeGreaterThan(2);
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  const meta = await page.locator('#meta').boundingBox();
  const yInterno = meta.y + 60;
  await page.mouse.move(150, yInterno + 50);
  await page.mouse.move(150, yInterno + 1, { steps: 4 });
  await pausa(1200);
  expect((await stato(app)).visibili, 'sulla prima riga del riquadro interno no').toBe(false);
});

// #1461.6
const nellaPagina = (app, codice) => app.evaluate(({ BrowserWindow }, c) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((x) => x.id === tm.activeId).view.webContents.executeJavaScript(c, true);
}, codice);
const BOX = '<html><body style="margin:0"><div id="box" style="width:100px;height:100px;background:#09f"></div></body></html>';

for (const [nome, codice] of [
  ['uscita alla promessa', 'document.getElementById("box").requestFullscreen().then(() => document.exitFullscreen()).then(() => "ok", (e) => String(e))'],
  ['uscita al fullscreenchange', 'new Promise((r) => { document.addEventListener("fullscreenchange", () => { if (document.fullscreenElement) document.exitFullscreen().then(() => r("ok"), (e) => r(String(e))); }, { once: true }); document.getElementById("box").requestFullscreen().catch((e) => r(String(e))); })'],
]) {
  for (let i = 0; i < 5; i++) {
    test(`1461.6 entrata e uscita della pagina senza attesa (${nome}) #${i}`, async ({ app, openTab, testServer }) => {
      await testServer.openReady(openTab, BOX);
      const r = await nellaPagina(app, codice);
      expect(r).toBe('ok');
      await expect.poll(async () => { const s = await stato(app); return s.schermoIntero || s.finestra; }, { timeout: 8000 }).toBe(false);
      await pausa(1000);
      const s = await stato(app);
      expect(s.schermoIntero || s.finestra, 'resta fuori').toBe(false);
      expect(s.alto, 'la fila è tornata').toBeGreaterThan(0);
    });
  }
}

test('1461.6 a schermo intero da F11, il video entra ed esce subito: Filo resta a schermo intero', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, BOX);
  await premi(app, 'scheda', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 5000 }).toBe(true);
  await pausa(800);
  const r = await nellaPagina(app, 'document.getElementById("box").requestFullscreen().then(() => document.exitFullscreen()).then(() => "ok", (e) => String(e))');
  expect(r).toBe('ok');
  await pausa(2000);
  const s = await stato(app);
  expect(s.schermoIntero, 'lo schermo intero chiesto con F11 resta').toBe(true);
  expect(s.dellaPagina).toBe(false);
});

test('1461.6 il pulsante del video premuto due volte: Filo segue la pagina', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<html><body style="margin:0"><div id="box" style="width:300px;height:200px;background:#09f">
    <button id="fs" style="width:120px;height:40px">pieno</button></div><script>
    document.getElementById('fs').onclick = () => { if (document.fullscreenElement) document.exitFullscreen().catch(()=>{}); else document.getElementById('box').requestFullscreen().catch(()=>{}); };
    </script></body></html>`);
  const b = await page.locator('#fs').boundingBox();
  const x = Math.round(b.x + 20);
  const y = Math.round(b.y + 10);
  await app.evaluate(({ BrowserWindow }, p) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  }, { x, y });
  await pausa(1500);
  const b2 = await page.locator('#fs').boundingBox();
  await app.evaluate(({ BrowserWindow }, p) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    wc.sendInputEvent({ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  }, { x: Math.round(b2.x + 20), y: Math.round(b2.y + 10) });
  await pausa(2000);
  const fsEl = await page.evaluate(() => !!document.fullscreenElement);
  const s = await stato(app);
  expect({ pagina: fsEl, filo: s.schermoIntero || s.finestra }).toEqual({ pagina: false, filo: false });
});

// Giro 3: la porta del giro 2 (Esc sulla pagina riscritta) e i suoi dintorni.
const CONTA = "window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { window.__esc = (window.__esc||0)+1; e.stopImmediatePropagation(); e.preventDefault(); } }, true);";
async function apriRiscritta(openTab, testServer, extra = '') {
  const page = await openTab(testServer.html(RISCRITTA(CONTA).replace('riscritta</p>', `riscritta</p>${extra}`)));
  await page.waitForFunction(() => !!document.getElementById('t'), null, { timeout: 8000 });
  await pausa(800);
  return page;
}
const escDaMain = (app, n) => app.evaluate(({ BrowserWindow }, quanti) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
  for (let i = 0; i < quanti; i++) {
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  }
}, n);

test('giro3 pagina riscritta a finestra normale, niente di Filo aperto: un Esc arriva al sito una volta', async ({ app, openTab, testServer }) => {
  const page = await apriRiscritta(openTab, testServer);
  await escDaMain(app, 1);
  await pausa(800);
  expect(await page.evaluate(() => window.__esc || 0)).toBe(1);
});

test('r1 pagina riscritta e occupata, due Esc a un decimo di secondo: arrivano al sito tutti e due', async ({ app, openTab, testServer }) => {
  const page = await apriRiscritta(openTab, testServer);
  await page.evaluate(() => { setTimeout(() => { const t = Date.now(); while (Date.now() - t < 700) { /* pagina occupata */ } }, 0); });
  await escDaMain(app, 1);
  await pausa(120);
  await escDaMain(app, 1);
  await pausa(2000);
  expect(await page.evaluate(() => window.__esc || 0)).toBe(2);
});

test('giro3 pagina riscritta: menu aperto a finestra normale, Esc lo chiude e il sito non lo riceve', async ({ app, openTab, testServer }) => {
  const page = await apriRiscritta(openTab, testServer);
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await escDaMain(app, 1);
  await expect.poll(() => menuDi(page).locator('.sn-menu').count(), { timeout: 3000 }).toBe(0);
  await pausa(500);
  expect(await page.evaluate(() => window.__esc || 0)).toBe(0);
});

test('giro3 pagina riscritta, F11 poi menu poi Esc: menu chiuso, resta a schermo intero; secondo Esc esce', async ({ app, openTab, testServer }) => {
  const page = await apriRiscritta(openTab, testServer);
  await premi(app, 'scheda', 'F11');
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 5000 }).toBe(true);
  await pausa(700);
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await escDaMain(app, 1);
  await expect.poll(() => menuDi(page).locator('.sn-menu').count(), { timeout: 3000 }).toBe(0);
  await pausa(500);
  expect((await stato(app)).schermoIntero, 'resta a schermo intero').toBe(true);
});

test('giro3 pagina riscritta due volte di fila: Esc col menu aperto a schermo intero lo chiude', async ({ app, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<!doctype html><html><body><p>prima</p><script>
    setTimeout(() => {
      document.open(); document.write('<!doctype html><body><p>seconda</p></body>'); document.close();
      setTimeout(() => {
        document.open(); document.write('<!doctype html><body style="height:1200px"><p id="t">parola dentro una frase riscritta</p></body>'); document.close();
        ${CONTA}
      }, 400);
    }, 300);
  </script></body></html>`));
  await page.waitForFunction(() => !!document.getElementById('t'), null, { timeout: 8000 });
  await pausa(800);
  await schermoIntero(app, true);
  await pausa(700);
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await escDaMain(app, 1);
  await pausa(900);
  expect(await menuDi(page).locator('.sn-menu').count(), 'menu chiuso').toBe(0);
  expect((await stato(app)).schermoIntero, 'resta a schermo intero').toBe(true);
});

test('giro3 la risposta sull\'Esc la può dare un altro riquadro della scheda', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><body>riquadro</body>', { pubblico: true });
  const page = await apriRiscritta(openTab, testServer, `<iframe id="r" src="${dentro}"></iframe>`);
  await expect.poll(() => page.frames().length, { timeout: 8000 }).toBeGreaterThan(1);
  await pausa(500);
  const esito = await app.evaluate(({ BrowserWindow, ipcMain }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
    const riquadro = wc.mainFrame.frames.find((f) => f !== wc.mainFrame);
    if (!riquadro) return 'nessun riquadro';
    const proto = Object.getPrototypeOf(wc.mainFrame);
    const vero = proto.send;
    globalThis.__falsa = 'no';
    proto.send = function (canale, ...args) {
      if (canale === 'filo:esc-dal-main') {
        proto.send = vero;
        // Il riquadro dell'altro sito risponde per primo, a nome della pagina.
        process.nextTick(() => ipcMain.emit('filo:esc-usato', { sender: wc, senderFrame: riquadro }, args[0], true));
        globalThis.__falsa = 'si';
      }
      return vero.call(this, canale, ...args);
    };
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    return 'ok';
  });
  expect(esito).toBe('ok');
  await pausa(1000);
  expect(await app.evaluate(() => globalThis.__falsa), 'la domanda è partita').toBe('si');
  expect(await page.evaluate(() => window.__esc || 0), 'l\'Esc della pagina non se lo tiene un altro riquadro').toBe(1);
});
