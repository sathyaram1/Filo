// #1720 (#1284, #1285, #1286) — LO ZOOM DELLA PAGINA DA OGNI GESTO.
// La percentuale compare con ogni gesto e se ne va da sola; rotella e tasti hanno lo stesso passo; il campo segue lo
// zoom vero; nell'Editor c'è un solo zoom; Ctrl+rotella va al sito che lo chiede (D65); la rotella premuta apre il
// riquadro anche dove la pagina spegne le pressioni; lo zoom del sito torna anche con Indietro.
// Regole: patterns/lo-zoom-lo-tiene-filo-non-la-pagina.md.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>zoom</title>
<style>html,body{margin:0;height:100%}</style></head>
<body><h1 style="margin:200px 0 0 40px">una pagina qualunque</h1><p>testo</p></body></html>`;

const percentuale = (app, page) => page.evaluate(() => location.href).then((u) => app.evaluate(({ webContents }, url) => {
  for (const wc of webContents.getAllWebContents()) {
    let qui = '';
    try { qui = wc.getURL(); } catch (_) {}
    if (qui === url) return Math.round(wc.getZoomFactor() * 100);
  }
  return null;
}, u));

const execAction = (app, action) =>
  app.evaluate(({ BrowserWindow }, { action }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    return globalThis.SN_EXECUTE_FILO_ACTION(action, { sender: { win, wc: win.webContents, url: 'filo://newtab/' } });
  }, { action });

const statoLetto = (app) => app.evaluate(async () => (await globalThis.SN_FILO_STATE.assemble()).stateText);

const badge = (page) => page.locator('#__filo-zoom-badge');
const campo = (page) => page.locator('#__filo-zoom-percent');

async function ctrlRotella(page, x, y, dy, attesa) {
  await page.mouse.move(x, y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, dy);
  await page.keyboard.up('Control');
  if (attesa) await attesa();
}

// ── #1284 ──────────────────────────────────────────────────────────────────

test('Ctrl+più e Ctrl+rotella mostrano la percentuale, che poi se ne va da sola', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await expect(badge(page)).toHaveCount(0);
  const t0 = Date.now();
  await page.keyboard.press('Control+Equal');
  await expect(badge(page)).toBeVisible();
  await expect(campo(page)).toHaveValue('110');
  await expect(badge(page)).not.toContainText('rotella per zoomare');
  // Di passaggio la rotella scorre la pagina: la pagina resta al 110%.
  expect(await percentuale(app, page)).toBe(110);
  await expect(badge(page)).toHaveCount(0, { timeout: 5000 });
  expect(Date.now() - t0).toBeGreaterThan(1500);

  await ctrlRotella(page, 300, 300, 100, () => expect.poll(() => percentuale(app, page)).toBe(100));
  await expect(badge(page)).toBeVisible();
  await expect(campo(page)).toHaveValue('100');
  await expect(badge(page)).toHaveCount(0, { timeout: 5000 });
});

test('quanto resta la percentuale si regola, e un clic sul numero lo apre per scriverlo', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ zoomPagina: { riquadroMs: 6000 } }));
  const page = await testServer.openReady(openTab, PAGINA);
  await page.keyboard.press('Control+Minus');
  await expect(campo(page)).toHaveValue('91');
  // Sotto il 100%: la foto della pagina prende tutta la scheda (sopra, Playwright la taglia ai px CSS).
  await page.screenshot({ path: 'tests/.shots/zoom-gesti-passaggio.png' });
  await page.waitForTimeout(3500);
  await expect(badge(page)).toBeVisible();

  await campo(page).click();
  await page.keyboard.type('150');
  await page.keyboard.press('Enter');
  await expect.poll(() => percentuale(app, page)).toBe(150);
  await expect(campo(page)).toHaveValue('150');
  await expect(badge(page)).toHaveCount(0, { timeout: 9000 });
});

test('Preferenze → Avanzate: la durata cambiata vale subito anche per la scheda già aperta', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const prefs = await openTab('filo://preferences/preferences.html#sec-zoom-pagina');
  const durata = prefs.locator('#zoomRiquadroDurata');
  await expect(durata).toHaveValue('2000');
  await expect(durata).toHaveAttribute('min', '500');
  await expect(durata).toHaveAttribute('max', '10000');
  await expect(prefs.locator('label[for="zoomRiquadroDurata"]')).toContainText('(millisecondi, da 500 a 10.000)');
  await prefs.locator('#sec-zoom-pagina').screenshot({ path: 'tests/.shots/zoom-riquadro-preferenze.png' });
  await durata.fill('7000');
  await durata.dispatchEvent('change');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).zoomPagina), { timeout: 5000 })
    .toEqual({ riquadroMs: 7000 });
  await durata.fill('50');
  await durata.dispatchEvent('change');
  await durata.blur();
  await expect(durata).toHaveValue('500');
  await durata.fill('7000');
  await durata.dispatchEvent('change');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).zoomPagina), { timeout: 5000 })
    .toEqual({ riquadroMs: 7000 });

  await page.keyboard.press('Control+Equal');
  await expect(campo(page)).toHaveValue('110');
  await page.waitForTimeout(4000);
  await expect(badge(page)).toBeVisible();
});

test('il campo segue lo zoom fatto dopo il clic: alla chiusura resta l\'ultima azione', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.mouse.click(300, 400, { button: 'middle' });
  await expect(badge(page)).toBeVisible();
  await campo(page).click();
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 100);
  await expect.poll(() => percentuale(app, page)).toBe(76);
  await expect(campo(page)).toHaveValue('76');
  await page.mouse.click(300, 400);
  await expect(badge(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await percentuale(app, page)).toBe(76);

  await page.keyboard.press('Control+0');
  await expect.poll(() => percentuale(app, page)).toBe(100);
  await page.mouse.click(300, 400, { button: 'middle' });
  await expect(badge(page)).toBeVisible();
  await campo(page).click();
  await page.keyboard.press('Control+Equal');
  await page.keyboard.press('Control+Equal');
  await expect(campo(page)).toHaveValue('120');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  expect(await percentuale(app, page)).toBe(120);
});

test('cinque scatti di Ctrl+rotella in giù danno gli stessi valori di cinque Ctrl-', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const tasti = [];
  for (let i = 0; i < 5; i++) {
    const prima = await percentuale(app, page);
    await page.keyboard.press('Control+Minus');
    await expect.poll(() => percentuale(app, page)).not.toBe(prima);
    tasti.push(await percentuale(app, page));
  }
  await page.keyboard.press('Control+0');
  await expect.poll(() => percentuale(app, page)).toBe(100);
  await page.waitForTimeout(1200);
  const rotella = [];
  for (let i = 0; i < 5; i++) {
    const prima = await percentuale(app, page);
    await ctrlRotella(page, 300, 300, 100, () => expect.poll(() => percentuale(app, page)).not.toBe(prima));
    rotella.push(await percentuale(app, page));
  }
  expect(tasti).toEqual([91, 83, 76, 69, 63]);
  expect(rotella).toEqual(tasti);
});

test('Editor: la modalità rotella scala il foglio, e chat, tasto destro e Ctrl+0 lo riportano al 100%', async ({ app, openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1500);
  // Un punto fuori dal foglio, dove la rotella premuta non incolla.
  const punto = await page.evaluate(() => {
    for (let y = 120; y < innerHeight; y += 40) {
      for (let x = 10; x < innerWidth; x += 40) {
        const el = document.elementFromPoint(x, y);
        if (el && !el.isContentEditable && !el.closest('a,button,input,textarea,[contenteditable]')) return { x, y };
      }
    }
    return null;
  });
  expect(punto).not.toBeNull();
  const foglio = () => page.evaluate(() => document.getElementById('doc').style.zoom);
  const ingrandisci = async () => {
    await page.mouse.click(punto.x, punto.y, { button: 'middle' });
    await expect(badge(page)).toBeVisible();
    await page.mouse.move(punto.x, punto.y);
    await page.mouse.wheel(0, -100);
    await expect.poll(foglio).toBe('1.1');
    await expect(campo(page)).toHaveValue('110');
    await page.mouse.click(punto.x, punto.y);
    await expect(badge(page)).toHaveCount(0);
    expect(await percentuale(app, page)).toBe(100);
  };

  await ingrandisci();
  expect(await statoLetto(app)).toMatch(/Scheda davanti: 110%/);
  await page.keyboard.press('Control+0');
  await expect.poll(foglio).toBe('');

  await ingrandisci();
  await page.locator('#doc').click({ button: 'right' });
  const m = menuDi(page);
  const icona = m.voce('Dimensione reale (ora 110%)').first();
  await expect(icona).toHaveCount(1);
  await m.scegli(icona);
  await m.locator('.sn-menu-sub .sn-menu-item', { hasText: 'Dimensione reale' }).click();
  await expect.poll(foglio).toBe('');

  await ingrandisci();
  await execAction(app, { type: 'ZOOM_PAGINA', verso: 'reset' });
  await expect.poll(foglio).toBe('');
  expect(await statoLetto(app)).toMatch(/Scheda davanti: 100%/);
});

test('Editor: cinque scatti di Ctrl+rotella in giù sul foglio danno gli stessi valori di cinque Ctrl-', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1500);
  const foglio = () => page.evaluate(() => document.getElementById('doc').style.zoom);
  const tasti = [];
  for (let i = 0; i < 5; i++) {
    const prima = await foglio();
    await page.keyboard.press('Control+Minus');
    await expect.poll(foglio).not.toBe(prima);
    tasti.push(await foglio());
  }
  await page.keyboard.press('Control+0');
  await expect.poll(foglio).toBe('');
  await page.waitForTimeout(1200);
  const r = await page.locator('#doc').boundingBox();
  const rotella = [];
  for (let i = 0; i < 5; i++) {
    const prima = await foglio();
    await ctrlRotella(page, r.x + 50, r.y + 50, 100, () => expect.poll(foglio).not.toBe(prima));
    rotella.push(await foglio());
  }
  expect(tasti).toEqual(['0.9', '0.8', '0.7', '0.6', '0.5']);
  expect(rotella).toEqual(tasti);
});

// ── #1285 ──────────────────────────────────────────────────────────────────

const MAPPA = `<!doctype html><html><head><meta charset="utf-8"><title>mappa</title>
<style>html,body{margin:0;height:100%}#mappa{position:absolute;left:0;top:0;width:400px;height:400px;background:#cde}</style></head>
<body><div id="mappa"></div><p style="position:absolute;left:500px;top:300px">fuori dalla mappa</p>
<script>window.__mappa=0;document.getElementById('mappa').addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();window.__mappa++;},{passive:false});</script>
</body></html>`;

test('D65: Ctrl+rotella sopra una mappa va alla mappa, fuori zooma la pagina; Ctrl+più zooma sempre', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, MAPPA);
  await ctrlRotella(page, 200, 200, -100);
  await expect.poll(() => page.evaluate(() => window.__mappa)).toBe(1);
  await page.waitForTimeout(600);
  expect(await percentuale(app, page)).toBe(100);
  await expect(badge(page)).toHaveCount(0);

  await page.mouse.move(200, 200);
  await page.keyboard.press('Control+Equal');
  await expect.poll(() => percentuale(app, page)).toBe(110);
  await page.keyboard.press('Control+0');
  await expect.poll(() => percentuale(app, page)).toBe(100);

  await page.waitForTimeout(1200);
  await ctrlRotella(page, 600, 500, -100, () => expect.poll(() => percentuale(app, page)).toBe(110));
  await page.waitForTimeout(600);
  expect(await percentuale(app, page)).toBe(110);
  expect(await page.evaluate(() => window.__mappa)).toBe(1);
});

// Il caso più comune di mappa: incorporata in un riquadro da un altro sito, che annulla il gesto lì dentro (#1720.1).
const MAPPA_DI_UN_ALTRO_SITO = `<!doctype html><html><head><meta charset="utf-8"><title>mappa</title>
<style>html,body{margin:0;height:100%}#mappa{position:absolute;left:0;top:0;width:300px;height:300px;background:#cde}</style></head>
<body><div id="mappa"></div>
<script>document.getElementById('mappa').addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();parent.postMessage('mappa','*');},{passive:false});</script>
</body></html>`;

test('D65: Ctrl+rotella sopra una mappa incorporata da un altro sito va alla mappa, fuori zooma la pagina', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html(MAPPA_DI_UN_ALTRO_SITO, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>con mappa</title>
<style>html,body{margin:0;height:100%}iframe{position:absolute;left:0;top:0;width:500px;height:500px;border:0}</style></head>
<body><iframe src="${dentro}"></iframe><p style="position:absolute;left:600px;top:300px">fuori</p>
<script>window.__mappa=0;addEventListener('message',e=>{if(e.data==='mappa')window.__mappa++;});</script></body></html>`);
  await page.waitForTimeout(1200);
  await ctrlRotella(page, 150, 150, -100);
  await expect.poll(() => page.evaluate(() => window.__mappa)).toBe(1);
  await page.waitForTimeout(700);
  expect(await percentuale(app, page)).toBe(100);
  await expect(badge(page)).toHaveCount(0);

  await page.waitForTimeout(800);
  await ctrlRotella(page, 400, 400, -100, () => expect.poll(() => percentuale(app, page)).toBe(110));
  await page.waitForTimeout(800);
  await ctrlRotella(page, 700, 400, -100, () => expect.poll(() => percentuale(app, page)).toBe(120));
  expect(await page.evaluate(() => window.__mappa)).toBe(1);
});

const SPEGNE_PRESSIONI =`<!doctype html><html><head><meta charset="utf-8"><title>lavagna</title>
<style>html,body{margin:0;height:100%}</style></head>
<body><canvas width="600" height="500"></canvas><a id="link" href="/altrove" style="position:absolute;left:650px;top:100px">un link</a>
<script>for (const t of ['pointerdown','pointerup']) addEventListener(t, e => e.preventDefault(), true);
addEventListener('mousedown', e => { e.preventDefault(); e.stopImmediatePropagation(); }, true);</script>
</body></html>`;

test('la rotella premuta apre il riquadro anche su una lavagna che annulla le pressioni, ma non su un suo link', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SPEGNE_PRESSIONI);
  await page.mouse.click(300, 300, { button: 'middle' });
  await expect(badge(page)).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-filo-zoom-mode', '1');
  await page.mouse.click(300, 300, { button: 'middle' });
  await expect(badge(page)).toHaveCount(0);

  const r = await page.locator('#link').boundingBox();
  await page.mouse.click(r.x + 5, r.y + r.height / 2, { button: 'middle' });
  await page.waitForTimeout(500);
  await expect(badge(page)).toHaveCount(0);
});

const RIQUADRO_DEL_SITO = `<!doctype html><html><head><meta charset="utf-8"><title>editor ricco</title>
<style>html,body{margin:0;height:100%}iframe{position:absolute;left:0;top:0;width:600px;height:500px;border:0}</style></head>
<body><iframe id="r"></iframe>
<script>const r=document.getElementById('r');const d=r.contentDocument;d.open();d.write('<body style="margin:0;height:480px"><p>testo del riquadro</p></body>');d.close();
const w=r.contentWindow;window.__rotelle=0;
for (const t of ['pointerdown','pointerup']) w.addEventListener(t, e => e.preventDefault(), true);
w.addEventListener('wheel', () => { window.__rotelle++; }, { capture: true, passive: true });</script>
</body></html>`;

// Il puntatore parte già dentro il riquadro (in alto a sinistra): non ci «entra» mai dalla pagina.
test('in un riquadro riempito dalla pagina che ascolta prima di Filo, rotella premuta e Ctrl+rotella funzionano', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, RIQUADRO_DEL_SITO);
  await page.mouse.move(300, 300);
  await page.mouse.click(300, 300, { button: 'middle' });
  await expect(badge(page)).toBeVisible();
  await page.mouse.click(300, 300, { button: 'middle' });
  await expect(badge(page)).toHaveCount(0);

  await page.waitForTimeout(1200);
  await ctrlRotella(page, 300, 300, -100, () => expect.poll(() => percentuale(app, page)).toBe(110));
  expect(await page.evaluate(() => window.__rotelle)).toBe(1);
});

// ── #1286 ──────────────────────────────────────────────────────────────────

test('lo zoom del sito torna con Indietro dopo un altro sito', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+Equal');
  await expect.poll(() => percentuale(app, page)).toBe(131);
  await page.goto(testServer.html(PAGINA, { pubblico: true }));
  await expect.poll(() => percentuale(app, page)).toBe(100);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    tm.goBack(tm.activeId);
  });
  await expect.poll(() => page.evaluate(() => location.hostname).catch(() => '')).toBe('127.0.0.1');
  await expect.poll(() => percentuale(app, page).catch(() => null)).toBe(131);
});
