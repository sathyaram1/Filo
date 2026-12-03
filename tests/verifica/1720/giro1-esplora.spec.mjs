// Verifica #1720 giro 1: lo zoom della pagina da ogni strada, provato dalla parte dell'utente.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>zoom</title>
<style>html,body{margin:0;height:100%}</style></head>
<body><h1 style="margin:200px 0 0 40px">una pagina qualunque</h1><p>testo</p>
<input id="campo" style="position:absolute;left:40px;top:400px;width:300px"><a id="altra" href="/altra">altra</a></body></html>`;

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

const badge = (page) => page.locator('#__filo-zoom-badge');
const campo = (page) => page.locator('#__filo-zoom-percent');

async function ctrlRotella(page, x, y, dy) {
  await page.mouse.move(x, y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, dy);
  await page.keyboard.up('Control');
}

test('chat: la percentuale compare anche chiedendo lo zoom a parole', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await execAction(app, { type: 'ZOOM_PAGINA', verso: 'in' });
  await expect.poll(() => percentuale(app, page)).toBe(110);
  await expect(badge(page)).toBeVisible();
  await expect(campo(page)).toHaveValue('110');
});

test('barra dei menu: Ingrandisci mostra la percentuale', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const fatto = await app.evaluate(({ Menu }) => {
    const cerca = (m) => {
      for (const it of (m && m.items) || []) {
        if (it.label === 'Ingrandisci' && it.visible !== false) return it;
        const s = cerca(it.submenu);
        if (s) return s;
      }
      return null;
    };
    const it = cerca(Menu.getApplicationMenu());
    if (!it) return false;
    it.click();
    return true;
  });
  expect(fatto).toBe(true);
  await expect.poll(() => percentuale(app, page)).toBe(110);
  await expect(badge(page)).toBeVisible();
});

test('cinque scatti di Ctrl+rotella in su danno gli stessi valori di cinque Ctrl+', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const rotella = [];
  for (let i = 0; i < 5; i++) {
    const prima = await percentuale(app, page);
    await ctrlRotella(page, 300, 300, -100);
    await expect.poll(() => percentuale(app, page)).not.toBe(prima);
    rotella.push(await percentuale(app, page));
  }
  expect(rotella).toEqual([110, 120, 131, 144, 157]);
});

test('cinque scatti di Ctrl+rotella in fretta danno cinque passi', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.mouse.move(300, 300);
  await page.keyboard.down('Control');
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 100);
  await page.keyboard.up('Control');
  await expect.poll(() => percentuale(app, page)).toBe(63);
  await page.waitForTimeout(800);
  expect(await percentuale(app, page)).toBe(63);
});

test('pizzico (delta piccoli continui) zooma la pagina nel verso giusto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.mouse.move(300, 300);
  await page.keyboard.down('Control');
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, -10);
  await page.keyboard.up('Control');
  await page.waitForTimeout(600);
  const p = await percentuale(app, page);
  expect(p).toBeGreaterThan(102);
  expect(p).toBeLessThan(130);
});

test('scrivendo in un campo, Ctrl+più mostra la percentuale ma le lettere restano nel campo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#campo').click();
  await page.keyboard.type('ab');
  await page.keyboard.press('Control+Equal');
  await expect(badge(page)).toBeVisible();
  await page.keyboard.type('c1');
  await expect(page.locator('#campo')).toHaveValue('abc1');
  expect(await percentuale(app, page)).toBe(110);
  await page.waitForTimeout(3000);
  expect(await percentuale(app, page)).toBe(110);
});

test('una pagina nuova dello stesso sito, già zoomato, non rimostra la percentuale', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.keyboard.press('Control+Equal');
  await expect(badge(page)).toBeVisible();
  await expect(badge(page)).toHaveCount(0, { timeout: 6000 });
  await page.goto(testServer.html(PAGINA));
  await expect.poll(() => percentuale(app, page)).toBe(110);
  await page.waitForTimeout(700);
  await expect(badge(page)).toHaveCount(0);
});

test('zoom chiesto in chat resta tornando indietro e riscrivendo l\'indirizzo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const indirizzo = page.url();
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentuale(app, page)).toBe(150);
  await page.goto(testServer.html(PAGINA, { pubblico: true }));
  await expect.poll(() => percentuale(app, page)).toBe(100);
  await page.goto(indirizzo);
  await expect.poll(() => percentuale(app, page)).toBe(150);
  const nuova = await openTab(testServer.html(PAGINA));
  await expect.poll(() => percentuale(app, nuova)).toBe(150);
});

test('rotella premuta due e tre volte in fretta: chiusa, poi aperta (pagina normale)', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.mouse.click(600, 300, { button: 'middle' });
  await page.mouse.click(600, 300, { button: 'middle' });
  await page.waitForTimeout(500);
  await expect(badge(page)).toHaveCount(0);
  await page.mouse.click(600, 300, { button: 'middle' });
  await page.waitForTimeout(500);
  await expect(badge(page)).toBeVisible();
});

const SPEGNE_PRESSIONI = `<!doctype html><html><head><meta charset="utf-8"><title>lavagna</title>
<style>html,body{margin:0;height:100%}</style></head>
<body><canvas width="600" height="500"></canvas><a id="link" href="/altrove" style="position:absolute;left:650px;top:100px">un link lungo da cliccare</a>
<script>for (const t of ['pointerdown','pointerup']) addEventListener(t, e => e.preventDefault(), true);
addEventListener('mousedown', e => { e.preventDefault(); e.stopImmediatePropagation(); }, true);</script>
</body></html>`;

test('lavagna che spegne le pressioni: due rotelle premute in fretta chiudono, tre aprono', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SPEGNE_PRESSIONI);
  await page.mouse.click(300, 300, { button: 'middle' });
  await page.mouse.click(300, 300, { button: 'middle' });
  await page.waitForTimeout(600);
  await expect(badge(page)).toHaveCount(0);
  await page.mouse.click(300, 300, { button: 'middle' });
  await page.waitForTimeout(600);
  await expect(badge(page)).toBeVisible();
});

test('lavagna che spegne le pressioni, pagina al 150%: il link resta al sito, la tela apre lo zoom', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SPEGNE_PRESSIONI);
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentuale(app, page)).toBe(150);
  await expect(badge(page)).toHaveCount(0, { timeout: 6000 });
  const r = await page.locator('#link').boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'middle' });
  await page.waitForTimeout(600);
  await expect(badge(page)).toHaveCount(0);
  await page.mouse.click(200, 200, { button: 'middle' });
  await expect(badge(page)).toBeVisible();
});

const MAPPA_DOC = `<!doctype html><html><head><meta charset="utf-8"><title>mappa</title>
<style>html,body{margin:0;height:100%}#mappa{position:absolute;left:0;top:0;width:400px;height:400px;background:#cde}</style></head>
<body><div id="mappa"></div><div id="lista" style="position:absolute;left:500px;top:300px;width:200px;height:200px">lista</div>
<script>window.__mappa=0;document.addEventListener('wheel',e=>{if(!e.ctrlKey||!e.target.closest('#mappa'))return;e.preventDefault();window.__mappa++;},{passive:false});
document.getElementById('lista').addEventListener('wheel',e=>{e.stopPropagation();},{passive:true});</script>
</body></html>`;

test('D65: mappa che annulla dal documento tiene la rotella; un elemento che ferma solo la propagazione lascia zoomare', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, MAPPA_DOC);
  await ctrlRotella(page, 200, 200, -100);
  await expect.poll(() => page.evaluate(() => window.__mappa)).toBe(1);
  await page.waitForTimeout(600);
  expect(await percentuale(app, page)).toBe(100);
  await page.waitForTimeout(800);
  await ctrlRotella(page, 600, 400, -100);
  await expect.poll(() => percentuale(app, page)).toBe(110);
});

test('campo aperto e zoom chiesto in chat: alla chiusura resta quello della chat', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await page.mouse.click(600, 300, { button: 'middle' });
  await expect(badge(page)).toBeVisible();
  await campo(page).click();
  await execAction(app, { type: 'ZOOM_PAGINA', percentuale: 150 });
  await expect.poll(() => percentuale(app, page)).toBe(150);
  await expect(campo(page)).toHaveValue('150');
  await page.mouse.click(600, 300);
  await page.waitForTimeout(400);
  expect(await percentuale(app, page)).toBe(150);
});

test('Editor: Ctrl+rotella e Ctrl+più scalano il foglio, mostrano la percentuale, e Filo legge quella', async ({ app, openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1500);
  const foglio = () => page.evaluate(() => document.getElementById('doc').style.zoom);
  const stato = () => app.evaluate(async () => (await globalThis.SN_FILO_STATE.assemble()).stateText);
  await page.keyboard.press('Control+Equal');
  await expect.poll(foglio).toBe('1.1');
  await expect(badge(page)).toBeVisible();
  await expect(campo(page)).toHaveValue('110');
  expect(await stato()).toMatch(/Scheda davanti: 110%/);
  const r = await page.locator('#doc').boundingBox();
  await ctrlRotella(page, r.x + 50, r.y + 50, -100);
  await expect.poll(foglio).not.toBe('1.1');
  const z = await foglio();
  expect(await stato()).toMatch(new RegExp(`Scheda davanti: ${Math.round(Number(z) * 100)}%`));
  expect(await percentuale(app, page)).toBe(100);
});
