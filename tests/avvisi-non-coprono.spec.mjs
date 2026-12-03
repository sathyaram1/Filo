// #1288 — La pila della barra sopra la pagina: non copre la riga per scrivere della Home né il menu, i tasti laterali
// del mouse nel vuoto non diventano clic sulla pagina, una carta ferma resta cliccabile quando se ne va quella sopra, e
// un avviso comparso sotto il puntatore fermo scade alla sua ora. Va corso anche con FILO_TEST_SCALE=1.25.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const finestra = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  const tm = win._filoTabs;
  const v = tm.avvisi.vista;
  return {
    vista: v ? v.getBounds() : null,
    visibile: !!v && v.getVisible(),
    scheda: tm.tabs.find((t) => t.id === tm.activeId).view.getBounds(),
    zoom: tm.tabs.find((t) => t.id === tm.activeId).view.webContents.getZoomFactor(),
  };
});

// Il rettangolo di un elemento della scheda attiva, in coordinate della finestra.
async function nellaFinestra(app, page, sel) {
  const g = await finestra(app);
  const r = await page.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; }, sel);
  return { x: g.scheda.x + r.x * g.zoom, y: g.scheda.y + r.y * g.zoom, r: g.scheda.x + r.r * g.zoom, b: g.scheda.y + r.b * g.zoom };
}

// Le carte a schermo, in coordinate della finestra; [] se la vista è nascosta.
async function carte(app, vista) {
  const g = await finestra(app);
  if (!g.visibile || !g.vista || !g.vista.height) return [];
  const rr = await vista.evaluate(() => [...document.querySelectorAll('.shell-notif.show')].map((c) => {
    const b = c.getBoundingClientRect();
    return { x: b.left, y: b.top, r: b.right, b: b.bottom };
  }));
  // La vista taglia quello che non ci sta: conta la parte che si vede.
  return rr.map((c) => ({
    x: g.vista.x + Math.max(0, c.x), y: g.vista.y + Math.max(0, c.y),
    r: g.vista.x + Math.min(g.vista.width, c.r), b: g.vista.y + Math.min(g.vista.height, c.b),
  })).filter((c) => c.r > c.x && c.b > c.y);
}

const interseca = (a, b) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;

async function home(app) {
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    return !!page;
  }, { timeout: 10_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8_000 });
  return page;
}

for (const [W, H, nome] of [[1280, 840, 'Fattura_Energia_Elettrica_settembre_2026.pdf'], [960, 760, 'preventivo-cucina-2026.pdf']]) {
  test(`Home a ${W}: «Scaricato: ${nome}» non copre la riga per scrivere né il tasto di invio`, async ({ app, shell, avvisi }) => {
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(w, h), [W, H]);
    const page = await home(app);
    await page.locator('#input').fill('una domanda abbastanza lunga da arrivare fino in fondo alla riga per scrivere della home');
    await shell.evaluate((n) => window.filoNotify(`Scaricato: ${n}`, {
      durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }, { label: 'Apri cartella', onClick: () => {} }],
    }), nome);
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
    await expect.poll(async () => (await carte(app, vista)).length, { timeout: 5000 }).toBe(1);
    const riga = await nellaFinestra(app, page, '#inputForm');
    const invio = await nellaFinestra(app, page, '#sendBtn');
    await expect.poll(async () => {
      const [c] = await carte(app, vista);
      return !!c && !interseca(c, riga) && !interseca(c, invio);
    }, { timeout: 5000, message: 'l’avviso copre la riga per scrivere' }).toBe(true);
    try { await shell.screenshot({ path: `tests/.shots/avvisi-home-${W}.png` }); } catch (_) {}
  });
}

test('col menu aperto vicino all’angolo l’avviso non gli copre le ultime voci', async ({ app, shell, openTab, testServer, avvisi }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><body style="margin:0;height:100vh"></body></html>');
  await shell.evaluate(() => window.filoNotify('Scaricato: Relazione trimestrale definitiva 2026.pdf', {
    durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }],
  }));
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
  const g = await finestra(app);
  // Tasto destro nell'angolo in basso a destra della pagina: il menu si apre verso l'alto e a sinistra, sotto la carta.
  await page.mouse.click(Math.floor(g.scheda.width / g.zoom) - 30, Math.floor(g.scheda.height / g.zoom) - 30, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(300);
  // Tutto il menu, ultime voci comprese, fuori dalla carta.
  const m = await menu.locator('.sn-menu').first().boundingBox();
  const sulMenu = { x: g.scheda.x + m.x * g.zoom, y: g.scheda.y + m.y * g.zoom, r: g.scheda.x + (m.x + m.width) * g.zoom, b: g.scheda.y + (m.y + m.height) * g.zoom };
  await expect.poll(async () => (await carte(app, vista)).some((c) => interseca(c, sulMenu)),
    { timeout: 3000, message: 'l’avviso resta sopra il menu' }).toBe(false);
  // Chiuso il menu, l'avviso torna, e nel frattempo non è scaduto.
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await carte(app, vista)).length, { timeout: 5000 }).toBe(1);
});

// #1719 — nascosto sotto il menu, un avviso con la sua durata aspetta: chiuso il menu c'è ancora, e poi scade da sé.
test('sotto il menu un avviso che scade aspetta, e chiuso il menu torna e poi scade', async ({ app, shell, openTab, testServer, avvisi }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><body style="margin:0;height:100vh"></body></html>');
  const g = await finestra(app);
  await page.mouse.click(Math.floor(g.scheda.width / g.zoom) - 30, Math.floor(g.scheda.height / g.zoom) - 30, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu').first()).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(300);
  await shell.evaluate(() => window.filoNotify('Scaricato: report.pdf', { durationSec: 2 }));
  const vista = await avvisi();
  // Oltre il doppio della durata col menu aperto: nascosto, non scade.
  await page.waitForTimeout(4500);
  await expect(shell.locator('.shell-notif'), 'l’avviso è scaduto mentre il menu lo nascondeva').toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await carte(app, vista)).length, { timeout: 5000 }).toBe(1);
  await expect(shell.locator('.shell-notif'), 'tornato visibile, l’avviso non scade più').toHaveCount(0, { timeout: 6000 });
});

// Il respiro sopra la riga per scrivere lo legge anche la home, per il volo delle carte: una fonte sola.
test('la home legge il respiro della pila sopra la riga per scrivere dalla stessa fonte del main', async ({ app }) => {
  let home = null;
  await expect.poll(() => { home = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } }); return !!home; }, { timeout: 10_000 }).toBe(true);
  await home.waitForLoadState('domcontentloaded');
  const nellaHome = await home.evaluate(() => globalThis.SN_AVVISI && globalThis.SN_AVVISI.MARGINE_SOPRA_RIGA);
  const nelMain = await app.evaluate(() => globalThis.SN_AVVISI && globalThis.SN_AVVISI.MARGINE_SOPRA_RIGA);
  expect(Number.isFinite(nellaHome)).toBe(true);
  expect(nellaHome).toBe(nelMain);
});

// Le zone le dicono solo le pagine di Filo e il menu che Filo ha disegnato: un sito non nasconde gli avvisi di Filo.
test('un sito che si segna come zona di Filo non nasconde né sposta gli avvisi', async ({ app, shell, openTab, testServer, avvisi }) => {
  // menu-dal-sito: è il sito finto a travestirsi da menu di Filo, nessuno cerca il menu vero.
  await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0;height:100vh">
    <div data-filo-sopra-avvisi="copre" style="position:fixed;inset:0"></div>
    <div data-filo-sopra-avvisi="spinge" class="sn-menu" data-sn-ui="1" style="position:fixed;left:0;right:0;bottom:0;height:500px"></div>
    </body></html>`);
  await shell.evaluate(() => window.filoNotify('Bloccato popup', { durationSec: 0, actions: [{ label: 'Apri', onClick: () => {} }] }));
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
  await expect.poll(async () => (await finestra(app)).visibile).toBe(true);
  await vista.waitForTimeout(800);
  const g = await finestra(app);
  expect(g.visibile).toBe(true);
  expect(g.vista.y + g.vista.height, 'la pila resta nell’angolo in basso').toBeGreaterThan(g.scheda.y + g.scheda.height - 4);
});

test('i tasti laterali del mouse nel vuoto attorno a un avviso non cliccano la pagina sotto', async ({ app, shell, openTab, testServer, avvisi }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0;height:100vh">
    <button id="elimina" style="position:fixed;right:0;bottom:0;width:600px;height:400px">Elimina</button>
    <script>window.__clic = 0; document.getElementById('elimina').addEventListener('click', () => { window.__clic++; });</script>
    </body></html>`);
  await shell.evaluate(() => window.filoNotify('Bloccato popup', { durationSec: 0, actions: [{ label: 'Apri', onClick: () => {} }] }));
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
  await expect.poll(async () => (await finestra(app)).visibile).toBe(true);
  // Nel margine della vista, fuori dalla carta: sotto c'è «Elimina».
  const premi = (button) => vista.evaluate((b) => {
    for (const tipo of ['mousedown', 'mouseup']) {
      document.getElementById('vassoio').dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, button: b, buttons: tipo === 'mousedown' ? (b === 3 ? 8 : b === 4 ? 16 : 1) : 0, clientX: 3, clientY: 3, detail: 1 }));
    }
  }, button);
  await premi(3);
  await premi(4);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__clic), 'il tasto indietro è arrivato alla pagina come clic sinistro').toBe(0);
  // Il tasto sinistro nello stesso punto invece è della pagina.
  await premi(0);
  await expect.poll(() => page.evaluate(() => window.__clic)).toBe(1);
});

test('chiuso l’avviso sopra, «Apri file» in quello sotto risponde subito', async ({ shell, avvisi }) => {
  await shell.evaluate(() => {
    window.__aperto = 0;
    window.filoNotify('Bloccato popup di esempio.it', { durationSec: 0, actions: [{ label: 'Apri', onClick: () => {} }] });
    window.filoNotify('Scaricato: report.pdf', { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => { window.__aperto++; } }] });
  });
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show')).toHaveCount(2);
  const apri = vista.locator('.shell-notif.show', { hasText: 'report.pdf' }).locator('.shell-notif-action', { hasText: 'Apri file' });
  await expect(apri).toBeEnabled({ timeout: 3000 });
  await vista.locator('.shell-notif.show', { hasText: 'esempio.it' }).locator('.shell-notif-close').click();
  await apri.click({ timeout: 500 });
  await expect.poll(() => shell.evaluate(() => window.__aperto), { timeout: 3000 }).toBe(1);
});

test('un avviso comparso sotto il puntatore fermo scade alla sua ora', async ({ shell, avvisi, openTab, testServer }) => {
  await testServer.openReady(openTab, '<h1>Una pagina</h1>');
  // Dove comparirà: lo si misura con un primo avviso uguale, poi il puntatore aspetta lì, fermo.
  await shell.evaluate(() => window.filoNotify('Scaricato: report.pdf', { durationSec: 0 }));
  const vista = await avvisi();
  const carta = vista.locator('.shell-notif.show');
  await expect(carta).toHaveCount(1);
  await vista.waitForTimeout(300);
  const b = await vista.locator('.shell-notif-msg').boundingBox();
  await vista.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await vista.mouse.move(1, 1);
  await vista.locator('.shell-notif-close').evaluate((el) => el.click());
  await expect(shell.locator('.shell-notif')).toHaveCount(0, { timeout: 4000 });
  await vista.mouse.move(b.x + b.width / 2, b.y + b.height / 2);

  await shell.evaluate(() => window.filoNotify('Scaricato: report.pdf', { durationSec: 2 }));
  await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
  // Due secondi di durata: oltre il doppio vorrebbe dire che si è fermata come se la si leggesse.
  await expect(shell.locator('.shell-notif'), 'l’avviso comparso sotto il puntatore fermo non se ne va').toHaveCount(0, { timeout: 4000 });
});
