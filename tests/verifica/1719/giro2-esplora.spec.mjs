// Verifica #1719 giro 2: esplorazione.

import { test, expect } from '../../fixtures/electron.mjs';
import { premi } from '../../helpers/barra.mjs';

const salvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));
const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  return tm.tabs.map((t) => t.url);
});
const altS = (app) => premi(app, 'tab', 'S', ['alt']);
const pieno = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).isFullScreen());

const finestra = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  const tm = win._filoTabs;
  const v = tm.avvisi.vista;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return { vista: v ? v.getBounds() : null, visibile: !!v && v.getVisible(), scheda: t.view.getBounds(), zoom: t.view.webContents.getZoomFactor() };
});
async function nellaFinestra(app, page, sel) {
  const g = await finestra(app);
  const r = await page.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; }, sel);
  return { x: g.scheda.x + r.x * g.zoom, y: g.scheda.y + r.y * g.zoom, r: g.scheda.x + r.r * g.zoom, b: g.scheda.y + r.b * g.zoom };
}
async function carte(app, vista) {
  const g = await finestra(app);
  if (!g.visibile || !g.vista || !g.vista.height) return [];
  const rr = await vista.evaluate(() => [...document.querySelectorAll('.shell-notif.show')].map((c) => { const b = c.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; }));
  return rr.map((c) => ({ x: g.vista.x + Math.max(0, c.x), y: g.vista.y + Math.max(0, c.y), r: g.vista.x + Math.min(g.vista.width, c.r), b: g.vista.y + Math.min(g.vista.height, c.b) })).filter((c) => c.r > c.x && c.b > c.y);
}
const interseca = (a, b) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;
async function home(app) {
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } }); return !!page; }, { timeout: 10_000 }).toBe(true);
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8000 });
  return page;
}

test('cinque Alt+S su tre schede e la Home: tre salvate una volta, la Home resta', async ({ app, openTab, testServer, avvisi }) => {
  const indirizzi = ['Uno', 'Due', 'Tre'].map((t) => testServer.html(`<!doctype html><html><head><title>${t}</title></head><body style="margin:0;height:100vh"><h1>${t}</h1></body></html>`));
  for (const u of indirizzi) {
    const p = await openTab(u);
    await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  }
  for (let i = 0; i < 5; i += 1) { await altS(app); await new Promise((r) => setTimeout(r, 300)); }
  await expect.poll(async () => (await salvate(app)).sort(), { timeout: 15_000 }).toEqual([...indirizzi].sort());
  await expect.poll(async () => (await schede(app)).filter((u) => indirizzi.includes(u)), { timeout: 15_000 }).toEqual([]);
  await new Promise((r) => setTimeout(r, 2000));
  expect((await salvate(app)).length).toBe(3);
  const resto = await schede(app);
  expect(resto.some((u) => u.startsWith('filo://newtab')), 'la Home resta').toBe(true);
});

test('schermo intero: Alt+S, la scheda si chiude, la finestra non resta a schermo intero', async ({ app, openTab, testServer }) => {
  const altra = await testServer.openReady(openTab, '<!doctype html><html><head><title>Altra</title></head><body><h1>Altra</h1></body></html>');
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Video</title></head><body style="margin:0"><div id="stage" style="width:480px;height:320px;background:#000"></div></body></html>');
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const tab = win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId);
    return tab.view.webContents.executeJavaScript('document.getElementById("stage").requestFullscreen().catch(()=>{}); true', true);
  });
  await page.waitForFunction(() => !!document.fullscreenElement, null, { timeout: 8000 });
  await expect.poll(() => pieno(app), { timeout: 5000 }).toBe(true);
  await altS(app);
  await expect(page.locator('.sn-save-confirm')).toBeVisible({ timeout: 8000 });
  await expect.poll(async () => (await schede(app)).filter((u) => /Video|stage/.test(u) || u === page.url()).length, { timeout: 10_000 }).toBe(0);
  await new Promise((r) => setTimeout(r, 1000));
  expect(await pieno(app), 'la finestra è rimasta a schermo intero sulla scheda dopo').toBe(false);
  void altra;
});

test('finestra modale del sito che si chiude da sé dopo Alt+S: la conferma resta visibile', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Modale</title></head><body style="margin:0;height:100vh"><dialog id="m" style="width:300px;height:100px">Accetta i cookie</dialog><script>document.getElementById("m").showModal()</script></body></html>');
  await altS(app);
  const pill = page.locator('.sn-save-confirm');
  await expect(pill).toBeVisible({ timeout: 8000 });
  await page.evaluate(() => document.getElementById('m').close());
  await page.waitForTimeout(300);
  await expect(pill, 'chiusa la finestra del sito, la conferma è sparita').toBeVisible();
  const sopra = await pill.evaluate((el) => { const r = el.getBoundingClientRect(); const s = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!s && (s === el || el.contains(s)); });
  expect(sopra).toBe(true);
});

test('finestra modale aperta dal sito mentre la conferma è a schermo: la conferma risponde ancora', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Modale dopo</title></head><body style="margin:0;height:100vh"><dialog id="m" style="width:300px;height:100px">Iscriviti</dialog></body></html>');
  await altS(app);
  const pill = page.locator('.sn-save-confirm');
  await expect(pill).toBeVisible({ timeout: 8000 });
  await page.evaluate(() => document.getElementById('m').showModal());
  await page.waitForTimeout(300);
  const r = await pill.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await expect.poll(() => app.windows().some((w) => { try { return /highlight=/.test(w.url()); } catch (_) { return false; } }), { timeout: 6000, message: 'il clic sulla conferma non apre la lista' }).toBe(true);
});

test('Alt+S sulla Home: avviso breve, niente salvato', async ({ app, avvisi }) => {
  await home(app);
  await altS(app);
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show .shell-notif-msg')).toContainText('non si salvano', { timeout: 8000 });
  expect(await salvate(app)).toEqual([]);
});

for (const [W, H] of [[1093, 560], [960, 520], [1280, 600]]) {
  test(`Home bassa ${W}x${H}: l'avviso si vede e non copre la riga`, async ({ app, shell, avvisi }) => {
    await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(w, h), [W, H]);
    const page = await home(app);
    await shell.evaluate(() => window.filoNotify('Scaricato: preventivo-cucina-2026.pdf', { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }] }));
    const vista = await avvisi();
    await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
    await page.waitForTimeout(1000);
    try { await shell.screenshot({ path: `tests/.shots/giro2-home-${W}x${H}.png` }); } catch (_) {}
    const cc = await carte(app, vista);
    expect(cc.length, 'l\'avviso non si vede').toBe(1);
    const riga = await nellaFinestra(app, page, '#inputForm');
    expect(interseca(cc[0], riga)).toBe(false);
  });
}

test('Home: la riga per scrivere che cresce su più righe non finisce sotto l\'avviso', async ({ app, shell, avvisi }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(1280, 840));
  const page = await home(app);
  await shell.evaluate(() => window.filoNotify('Scaricato: Fattura_Energia_Elettrica_settembre_2026.pdf', { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }] }));
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
  await page.waitForTimeout(600);
  await page.locator('#input').click();
  for (let i = 0; i < 6; i += 1) { await page.keyboard.type('una riga lunga per vedere se la riga per scrivere cresce verso l alto o verso il basso'); await page.keyboard.press('Shift+Enter'); }
  await page.waitForTimeout(1200);
  try { await shell.screenshot({ path: 'tests/.shots/giro2-home-righe.png' }); } catch (_) {}
  const riga = await nellaFinestra(app, page, '#inputForm');
  const cc = await carte(app, vista);
  for (const c of cc) expect(interseca(c, riga), 'l\'avviso copre la riga cresciuta').toBe(false);
});

test('riquadro della selezione di testo vicino all\'angolo: l\'avviso non lo copre', async ({ app, shell, openTab, testServer, avvisi }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="margin:0;height:100vh;position:relative">
    <p id="t" style="position:absolute;right:20px;bottom:20px;font-size:18px">parola finale da selezionare</p></body></html>`);
  await shell.evaluate(() => window.filoNotify('Scaricato: Relazione trimestrale definitiva 2026.pdf', { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }] }));
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show')).toHaveCount(1);
  const b = await page.locator('#t').boundingBox();
  await page.mouse.move(b.x + 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(1500);
  try { await shell.screenshot({ path: 'tests/.shots/giro2-selezione.png' }); } catch (_) {}
  const riquadro = await page.evaluate(() => {
    const host = [...document.querySelectorAll('[data-sn-ui]')].map((h) => h.shadowRoot ? [h, ...h.shadowRoot.querySelectorAll('*')] : [h]).flat()
      .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 30 && r.height > 20 && getComputedStyle(el).visibility !== 'hidden'; });
    return host.map((el) => { const r = el.getBoundingClientRect(); return { cls: String(el.className || el.tagName), x: r.left, y: r.top, r: r.right, b: r.bottom }; });
  });
  console.log('riquadri', JSON.stringify(riquadro));
  const g = await finestra(app);
  const cc = await carte(app, vista);
  for (const q of riquadro) {
    const w = { x: g.scheda.x + q.x * g.zoom, y: g.scheda.y + q.y * g.zoom, r: g.scheda.x + q.r * g.zoom, b: g.scheda.y + q.b * g.zoom };
    for (const c of cc) expect(interseca(c, w), `l'avviso copre ${q.cls}`).toBe(false);
  }
});
