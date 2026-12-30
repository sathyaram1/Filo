// #1246 — a schermo intero le schede compaiono col puntatore fermo sul bordo alto e spariscono portandolo sulla
// pagina, con le attese della barra laterale; non per uno sfioramento, non nello schermo pieno di un video, e si spengono.

import { test, expect } from './fixtures/electron.mjs';
import { barraPage, comandaBarra, menuAperto, statoBarra } from './helpers/barra.mjs';
import { aspettaGriglia, scegli } from './helpers/menuLinguetta.mjs';

const PAGINA = `<!doctype html><html><body style="margin:0;padding:40px;font:16px sans-serif;height:1400px">
  <h1>Schermo intero</h1><p id="p">Pagina di prova.</p></body></html>`;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return {
    schermoIntero: !!tm.contentFullscreen,
    visibili: tm.schedeInAlto.visibili,
    alto: t.view.getBounds().y,
    fila: tm.chromeCompact ? tm.tabRowHeight : tm.shellHeight,
    barraY: tm.barra.vista ? tm.barra.vista.getBounds().y : null,
  };
});
// #2097 — la vista delle schede scese sopra la pagina.
async function vistaDellaFila(app) {
  let p = null;
  await expect.poll(() => {
    p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } });
    return !!p;
  }, { timeout: 8000 }).toBe(true);
  return p;
}
// Il mouse di Playwright arriva alla scheda come quello vero, senza tasti premuti (sendInputEvent li dà per premuti).
const muovi = (page, x, y) => page.mouse.move(x, y);
const schermoIntero = (app, on) => app.evaluate(({ BrowserWindow }, v) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(v);
}, on);

test('a schermo intero, col puntatore fermo in alto le schede compaiono; portandolo sulla pagina spariscono', async ({ app, openTab, testServer, shell }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);

  await muovi(page, 400, 300);
  await muovi(page, 400, 0);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(true);
  const s = await stato(app);
  // #2097 — le schede scendono in una vista sopra la pagina, che non si sposta.
  expect(s.alto, 'la pagina resta in cima').toBe(0);
  expect(s.barraY, 'la barra laterale comincia sotto le schede').toBe(s.fila);
  const fila = await vistaDellaFila(app);
  await expect(fila.locator('.tab').first()).toBeVisible();
  // Sulla fila il puntatore la tiene giù.
  await fila.mouse.move(200, 10);
  await pausa(700);
  expect((await stato(app)).visibili).toBe(true);

  await muovi(page, 400, 300);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(false);
  expect((await stato(app)).alto).toBe(0);
  expect((await stato(app)).schermoIntero, 'resta a schermo intero').toBe(true);
});

test('uno sfioramento del bordo o un trascinamento non le fanno scendere, e fuori dallo schermo intero non c\'entrano', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  await muovi(page, 400, 0);
  await muovi(page, 400, 120);
  await pausa(700);
  expect((await stato(app)).visibili, 'passato di corsa').toBe(false);
  await page.mouse.down();
  await muovi(page, 400, 0);
  await pausa(700);
  expect((await stato(app)).visibili, 'col tasto premuto si seleziona, non si chiedono le schede').toBe(false);
  await page.mouse.up();
  await muovi(page, 400, 200);

  // Scese e poi Esc: fuori dallo schermo intero la cornice torna quella di sempre, senza schede «scese» rimaste.
  await muovi(page, 400, 0);
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(true);
  await schermoIntero(app, false);
  await expect.poll(async () => (await stato(app)).schermoIntero).toBe(false);
  expect((await stato(app)).visibili).toBe(false);
  await muovi(page, 400, 0);
  await pausa(700);
  expect((await stato(app)).visibili).toBe(false);
});

test('nello schermo pieno di un video le schede non scendono, e da Preferenze si spengono', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  // Lo schermo pieno lo «chiede la pagina»: lì in alto c'è solo l'avviso col nome del sito.
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    tm.pageFullscreen = true;
    tm.pageFullscreenTabId = tm.activeId;
  });
  await muovi(page, 400, 0);
  await pausa(700);
  expect((await stato(app)).visibili).toBe(false);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    tm.pageFullscreen = false;
    tm.pageFullscreenTabId = null;
  });

  await schermoIntero(app, false);

  const sito = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.activeId);
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#barraSchede')).toBeChecked();
  await pref.locator('#barraSchede').uncheck();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).barraLaterale.schede)).toBe(false);
  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.activate(id), sito);
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  await muovi(page, 400, 120);
  await muovi(page, 400, 0);
  await pausa(700);
  expect((await stato(app)).visibili, 'spente in Preferenze').toBe(false);
});

// #1343 — un riquadro di un altro sito in cima alla pagina non nasconde il bordo; quello a metà pagina non lo imita.
test('sopra un riquadro di un altro sito in cima le schede compaiono; sul bordo alto di uno a metà pagina no', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><html><body style="margin:0;background:#cde;height:100vh">Riquadro</body></html>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0">
    <iframe id="cima" src="${dentro}" style="display:block;width:100%;height:250px;border:0"></iframe>
    <div style="height:250px">Articolo</div>
    <iframe id="meta" src="${dentro}" style="display:block;width:600px;height:250px;border:0;margin-left:100px"></iframe>
    <div style="height:900px"></div></body></html>`);
  await expect.poll(() => page.frames().length).toBeGreaterThan(2);
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);

  const meta = await page.locator('#meta').boundingBox();
  await muovi(page, 400, meta.y + 100);
  await page.mouse.move(400, meta.y + 1, { steps: 4 });
  await pausa(1200);
  expect((await stato(app)).visibili, 'a metà pagina il bordo di un riquadro non è il bordo dello schermo').toBe(false);

  await muovi(page, 400, 150);
  await page.mouse.move(400, 0, { steps: 4 });
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(true);
});

// #1343.5 — durante l'entrata la pagina è già in cima alla finestra e la finestra non ancora in cima allo schermo (su Mac
// l'animazione dura quasi un secondo): una cima della pagina misurata lì e tenuta faceva scendere le schede col puntatore
// fermo sulla prima riga di un riquadro a metà pagina. Qui il sistema che conferma lo fa la prova, spostando la finestra.
test('entrando a schermo intero col puntatore fermo sulla prima riga di un riquadro a metà pagina le schede non scendono (#1343.5)', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><html><body style="margin:0;background:#cde;height:100vh">Video</body></html>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0">
    <div style="height:200px">Articolo</div>
    <iframe id="meta" src="${dentro}" style="display:block;width:600px;height:250px;border:0;margin-left:100px"></iframe>
    <div style="height:900px"></div></body></html>`);
  await expect.poll(() => page.frames().length).toBeGreaterThan(1);
  const prima = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const b = w.getBounds();
    w.setBounds({ x: b.x, y: 320, width: b.width, height: b.height });
    // L'entrata resta a metà finché la prova non la finisce.
    globalThis.__veroSchermoIntero = w.setFullScreen;
    w.setFullScreen = () => {};
    return b;
  });
  try {
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).getContentBounds().y)).toBeGreaterThan(250);
    await pausa(300);
    await schermoIntero(app, true);
    await expect.poll(async () => (await stato(app)).alto).toBe(0);
    const meta = await page.locator('#meta').boundingBox();
    const x = Math.round(meta.x + 200);
    const y = Math.round(meta.y + 1);
    await muovi(page, x, y);
    await muovi(page, x + 1, y);
    await pausa(400);

    // L'entrata finisce: la finestra va in cima allo schermo, sotto il puntatore fermo.
    await app.evaluate(({ BrowserWindow }, b) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      w.setBounds({ x: b.x, y: 0, width: b.width, height: b.height });
    }, prima);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).getContentBounds().y)).toBeLessThan(5);
    await pausa(300);
    for (let i = 0; i < 4; i += 1) { await muovi(page, x + (i % 2), y); await pausa(80); }
    await pausa(1000);
    expect((await stato(app)).visibili, 'il puntatore sulla prima riga di un riquadro a metà pagina non è sul bordo dello schermo').toBe(false);
  } finally {
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      if (globalThis.__veroSchermoIntero) w.setFullScreen = globalThis.__veroSchermoIntero;
    });
  }
});

// Le schede scoperte: due schede, così la fila ha una scheda su cui aprire il menu.
async function scopri(app, openTab, testServer) {
  await testServer.openReady(openTab, '<!doctype html><html><head><title>Prima</title></head><body><h1>Prima</h1></body></html>');
  const page = await testServer.openReady(openTab, PAGINA);
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  await muovi(page, 400, 200);
  await page.mouse.move(400, 0, { steps: 4 });
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(true);
  return page;
}
const allaPagina = (app, ev) => app.evaluate(({ BrowserWindow }, e) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  tm.tabs.find((x) => x.id === tm.activeId).view.webContents.sendInputEvent(e);
}, ev);

test('a tasto giù sulla pagina le schede restano: un clic dato subito su un collegamento in cima lo segue (#1343)', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0;font:16px sans-serif;height:1400px">
    <div style="height:100px"></div><a id="link" href="#arrivato" style="display:inline-block;height:20px;margin-left:200px">vai</a>
    <div style="height:400px"></div><h2 id="arrivato">Capitolo</h2></body></html>`);
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  await muovi(page, 400, 200);
  await page.mouse.move(400, 0, { steps: 4 });
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(true);
  await pausa(300);
  const box = await page.locator('#link').boundingBox();
  const x = Math.round(box.x + 20);
  const y = Math.round(box.y + 10);
  // Arrivo sul collegamento e pressione con i tempi di una mano: l'uscita delle schede scade a tasto giù.
  await allaPagina(app, { type: 'mouseMove', x, y });
  await pausa(300);
  await allaPagina(app, { type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
  await pausa(700);
  expect((await stato(app)).visibili, 'a tasto giù la pagina non si sposta sotto il puntatore').toBe(true);
  await allaPagina(app, { type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
  await expect.poll(() => page.evaluate(() => location.hash), { timeout: 3000 }).toBe('#arrivato');
  // Dopo il rilascio se ne vanno con l'attesa di sempre.
  await expect.poll(async () => (await stato(app)).visibili, { timeout: 4000 }).toBe(false);
});

test('un collegamento trascinato contro il bordo alto fa arrivare le schede; una selezione di testo no (#1343)', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0;font:20px sans-serif;height:1400px">
    <p id="testo" style="margin:200px 0 0 300px">Un paragrafo da selezionare col mouse.</p>
    <a id="link" href="https://example.org/" style="display:inline-block;margin:100px 0 0 300px">collegamento da portare</a></body></html>`);
  await page.evaluate(() => document.addEventListener('dragstart', () => { window.__trascina = true; }));
  await schermoIntero(app, true);
  await expect.poll(async () => (await stato(app)).alto).toBe(0);
  await pausa(400);

  const t = await page.locator('#testo').boundingBox();
  await page.mouse.move(t.x + 5, t.y + 10);
  await page.mouse.down();
  await page.mouse.move(t.x + 5, 0, { steps: 8 });
  await pausa(1000);
  expect((await stato(app)).visibili, 'chi seleziona arrivando in alto non chiede le schede').toBe(false);
  await page.mouse.up();
  await pausa(300);

  const l = await page.locator('#link').boundingBox();
  await page.mouse.move(l.x + 20, l.y + 8);
  await page.mouse.down();
  await page.mouse.move(l.x + 30, l.y + 4, { steps: 3 });
  await page.mouse.move(l.x + 30, 0, { steps: 8 });
  // Fermo contro il bordo: Chromium ripete il passaggio sopra la pagina finché il tasto resta giù.
  await expect.poll(async () => { await page.mouse.move(l.x + 30, 0); return (await stato(app)).visibili; }, { timeout: 4000 }).toBe(true);
  expect(await page.evaluate(() => !!window.__trascina), 'era un trascinamento').toBe(true);
  await page.mouse.up();
});

test('il quadrato fra le schede scoperte dice «Esci da schermo intero» e ne esce; fuori torna «Massimizza» (#1343)', async ({ app, shell, openTab, testServer }) => {
  await scopri(app, openTab, testServer);
  // #2097 — scese, le schede stanno nella vista sopra la pagina, col suo quadrato.
  const fila = await vistaDellaFila(app);
  const esci = fila.locator('#esci');
  await expect(esci).toHaveAttribute('aria-label', 'Esci da schermo intero');
  await expect(shell.locator('#win-max')).toHaveAttribute('aria-label', 'Esci da schermo intero');
  await esci.click();
  await expect.poll(async () => (await stato(app)).schermoIntero, { timeout: 3000 }).toBe(false);
  const max = shell.locator('#win-max');
  await expect(max).toHaveAttribute('aria-label', 'Massimizza');
  await expect(max).toHaveAttribute('data-tip', 'Massimizza');
});

// #2817.3 — il nome dell'uscita è quello dell'azione, scritto in un posto solo: se l'azione cambia nome il quadrato lo
// segue, senza una frase sua di riserva.
test('il quadrato fra le schede si chiama come l\'azione che esce dallo schermo intero, anche quando quel nome cambia', async ({ app, shell, openTab, testServer }) => {
  await app.evaluate(() => { globalThis.SN_I18N.STRINGS.menu_exit_fullscreen = 'Torna alla finestra'; });
  await scopri(app, openTab, testServer);
  const max = shell.locator('#win-max');
  await expect(max).toHaveAttribute('aria-label', 'Torna alla finestra');
  await expect(max).toHaveAttribute('data-tip', 'Torna alla finestra');
  const esci = (await vistaDellaFila(app)).locator('#esci');
  await expect(esci).toHaveAttribute('aria-label', 'Torna alla finestra');
});

// #2097 — scese, le schede stanno nella vista sopra la pagina: i menu si aprono da lì.
async function menuDallaFilaLaTiene(app, openTab, testServer, dove) {
  {
    await scopri(app, openTab, testServer);
    const fila = await vistaDellaFila(app);
    const bersaglio = fila.locator(dove).first();
    const box = await bersaglio.boundingBox();
    await fila.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await bersaglio.click({ button: 'right' });
    const menu = await menuAperto(app);
    expect(menu, 'il menu si apre').not.toBeNull();
    // Il puntatore scende nel menu: la fila sotto lo sente uscire.
    await app.evaluate(({ BrowserWindow }, e) => {
      BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.filaSchermoIntero.vista.webContents.sendInputEvent(e);
    }, { type: 'mouseLeave', x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height + 20) });
    await menu.mouse.move(20, 20);
    await menu.mouse.move(30, 40, { steps: 3 });
    await pausa(1200);
    expect((await stato(app)).visibili).toBe(true);
  }
}
test('col menu di una scheda aperto dalla fila le schede restano finché il menu è aperto (#1343)', async ({ app, openTab, testServer }) => {
  await menuDallaFilaLaTiene(app, openTab, testServer, '.tab:has-text("Prima")');
});
test('col menu della fila aperto dalla fila le schede restano finché il menu è aperto (#1343)', async ({ app, openTab, testServer }) => {
  await menuDallaFilaLaTiene(app, openTab, testServer, '.vuoto');
});

// #2097 — scese sopra la pagina, la fila apre la barra laterale dal suo tasto destro (la linguetta sta nella shell).
test('la barra laterale aperta dalla fila resta ferma sotto il puntatore (#1343)', async ({ app, openTab, testServer }) => {
  await scopri(app, openTab, testServer);
  const fila = await vistaDellaFila(app);
  const vuoto = fila.locator('.vuoto');
  const box = await vuoto.boundingBox();
  await fila.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await vuoto.click({ button: 'right' });
  await aspettaGriglia(app, ['Barra laterale']);
  await scegli(app, 'Barra laterale');
  const barra = await barraPage(app);
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(true);
  await pausa(400);
  const prima = await statoBarra(app);
  await app.evaluate(({ BrowserWindow }, e) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.filaSchermoIntero.vista.webContents.sendInputEvent(e);
  }, { type: 'mouseLeave', x: 20, y: Math.round(box.y + box.height + 4) });
  const home = await barra.locator('#nav .ico[data-id="home"]').boundingBox();
  const x = home.x + home.width / 2;
  const y = home.y + home.height / 2;
  await barra.mouse.move(x, y, { steps: 3 });
  await pausa(1500);
  const dopo = await statoBarra(app);
  const sotto = await barra.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest('.ico')?.dataset.id || null,
    [x, y + (prima.bounds.y - dopo.bounds.y)]);
  expect(dopo.aperta).toBe(true);
  expect(sotto, 'sotto il puntatore fermo c\'è ancora Home').toBe('home');
});

test('la barra laterale aperta sotto le schede scoperte resta ferma quando le schede se ne vanno (#1343)', async ({ app, openTab, testServer }) => {
  await scopri(app, openTab, testServer);
  await comandaBarra(app, 'spinta');
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(true);
  const prima = await stato(app);
  expect(prima.barraY, 'aperta sotto la fila').toBe(prima.fila);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.schedeInAlto.nascondi());
  const dopo = await stato(app);
  expect(dopo.visibili).toBe(false);
  expect(dopo.barraY, 'la barra aperta non sale sotto il puntatore').toBe(prima.barraY);
  await comandaBarra(app, 'chiudi');
  await expect.poll(async () => (await stato(app)).barraY, { message: 'chiusa, torna in cima' }).toBe(0);
});
