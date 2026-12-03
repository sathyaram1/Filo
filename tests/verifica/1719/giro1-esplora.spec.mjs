// Verifica #1719 giro 1: le strade che le prove del lavoro non fanno (tasto vero, pagina d'errore, barra laterale,
// iframe a schermo intero, codifiche dichiarate diverse, pila di più avvisi sulla Home).

import { test, expect } from '../../fixtures/electron.mjs';
import { mettiNellaBarra, premiNellaBarra, premi } from '../../helpers/barra.mjs';

const salvate = (app) => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url));
const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  return tm.tabs.map((t) => t.url);
});
const altS = (app) => premi(app, 'tab', 'S', ['alt']);

async function inCima(page, nome = 'x') {
  const pill = page.locator('.sn-save-confirm');
  await expect(pill, 'la conferma non è comparsa').toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(800);
  try { await page.screenshot({ path: `tests/.shots/v1719-${nome}.png` }); } catch (_) {}
  console.log('DIAG', nome, await pill.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const h = el.parentElement; const cs = getComputedStyle(h);
    console.log('x');
    return JSON.stringify({ ov: cs.overflow, sh: [h.scrollHeight, h.clientHeight, h.scrollWidth, h.clientWidth], bg: cs.backgroundColor, bd: cs.border, pad: cs.padding, op: getComputedStyle(el).opacity, inert: h.closest('[inert]') ? 1 : 0 });
  }));
  console.log('DIAG2', nome, await pill.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const s = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return JSON.stringify({ r: [r.left, r.top, r.width, r.height], s: s && (s.tagName + '#' + s.id + '.' + s.className), host: el.parentElement.className, pop: el.parentElement.matches(':popover-open'), fs: document.fullscreenElement && document.fullscreenElement.tagName });
  }));
  await expect.poll(() => pill.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const s = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!s && (s === el || el.contains(s));
  }), { timeout: 3000, message: 'la conferma resta dietro lo schermo intero' }).toBe(true);
  return pill;
}

async function aSchermoIntero(app, page, js, controllo) {
  await app.evaluate(({ BrowserWindow }, x) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const tab = win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId);
    return tab.view.webContents.executeJavaScript(x, true);
  }, js);
  await page.waitForFunction(controllo, null, { timeout: 8000 });
}

test('tasto vero: Alt+S col <video> a schermo intero mostra la conferma in cima, e la conferma risponde al clic', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Video</title></head><body style="margin:0"><video id="v" controls width="320" height="180" style="background:#111"></video></body></html>');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await aSchermoIntero(app, page, 'document.getElementById("v").requestFullscreen().catch(()=>{}); true', () => document.fullscreenElement?.id === 'v');
  await altS(app);
  const pill = page.locator('.sn-save-confirm');
  await expect(pill).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(600);
  const pausa = await page.evaluate(() => document.getElementById('v').paused);
  try { await page.screenshot({ path: 'tests/.shots/v1719-video.png' }); } catch (_) {}
  const r = await pill.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await expect.poll(() => app.windows().some((w) => { try { return /highlight=/.test(w.url()); } catch (_) { return false; } }), { timeout: 8000, message: 'il clic sulla conferma non apre la lista' }).toBe(true);
});

test('Alt+S con una finestra modale del sito aperta: la conferma è in cima', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Modale</title></head><body style="margin:0;height:100vh"><dialog id="m" style="width:300px;height:100px">Accetta i cookie</dialog><script>document.getElementById("m").showModal()</script></body></html>');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await altS(app);
  await inCima(page, 'modale');
});

test('diag menu sul video a schermo intero', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Video</title></head><body style="margin:0"><video id="v" controls width="320" height="180" style="background:#111"></video></body></html>');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await aSchermoIntero(app, page, 'document.getElementById("v").requestFullscreen().catch(()=>{}); true', () => document.fullscreenElement?.id === 'v');
  await page.mouse.click(400, 300, { button: 'right' });
  await page.waitForTimeout(1200);
  try { await page.screenshot({ path: 'tests/.shots/v1719-menu-video.png' }); } catch (_) {}
  console.log('DIAG menu', await page.evaluate(() => { const m = document.querySelector('.sn-menu'); if (!m) return 'nessun menu'; const r = m.getBoundingClientRect(); const s = document.elementFromPoint(r.left + 10, r.top + 10); return JSON.stringify({ parent: m.parentElement && m.parentElement.tagName, r: [r.left, r.top, r.width, r.height], s: s && s.tagName }); }));
});

test('diag div a schermo intero', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Div</title></head><body style="margin:0"><div id="d" style="background:#222;width:400px;height:300px"></div></body></html>');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await aSchermoIntero(app, page, 'document.getElementById("d").requestFullscreen().catch(()=>{}); true', () => document.fullscreenElement?.id === 'd');
  await altS(app);
  await inCima(page, 'div');
});

test('Alt+S con un <iframe> a schermo intero (video incorporato): la conferma è in cima', async ({ app, openTab, testServer }) => {
  const dentro = testServer.html('<!doctype html><html><body style="margin:0;background:#000"></body></html>');
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Incorporato</title></head><body style="margin:0"><iframe id="f" src="${dentro}" allowfullscreen width="480" height="270"></iframe></body></html>`);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await aSchermoIntero(app, page, 'document.getElementById("f").requestFullscreen().catch(()=>{}); true', () => document.fullscreenElement?.id === 'f');
  await altS(app);
  await inCima(page, 'iframe');
});

test('tasto vero: Alt+S sulla pagina d\'errore mette da parte il sito che non si è caricato', async ({ app, shell }) => {
  const url = 'http://127.0.0.1:9/sito-giu';
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let errore = null;
  await expect.poll(() => { errore = app.windows().find((w) => { try { return w.url().startsWith('filo://error/'); } catch (_) { return false; } }); return !!errore; }, { timeout: 10_000 }).toBe(true);
  await errore.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await altS(app);
  await expect(errore.locator('.sn-save-confirm')).toBeVisible({ timeout: 5000 });
  await expect.poll(() => salvate(app), { timeout: 5000 }).toEqual([url]);
});

test('la barra laterale sull\'Editor fa quello che fa Alt+S: non salva e non chiude', async ({ app, openTab }) => {
  await mettiNellaBarra(app, ['saveForLater'], 'bar');
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  const prima = await schede(app);
  let premuta = true;
  try { await premiNellaBarra(app, 'saveForLater'); } catch (_) { premuta = false; }
  await new Promise((r) => setTimeout(r, 2500));
  expect(await salvate(app), `«Aperti per dopo» non cambia (icona premuta: ${premuta})`).toEqual([]);
  expect(await schede(app), 'l\'Editor resta aperto').toEqual(prima);
});

for (const cs of ['windows-1252', 'shift_jis']) {
  test(`pagina dichiarata ${cs}: la conferma dice «Apri la lista ›»`, async ({ app, openTab, testServer }) => {
    const url = testServer.asset('<html><head><title>Vecchia</title></head><body><h1>Vecchia</h1></body></html>', `text/html; charset=${cs}`);
    const page = await openTab(url);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
    await altS(app);
    const cta = page.locator('.sn-save-confirm-cta');
    await expect(cta).toBeVisible({ timeout: 8000 });
    const testo = await cta.evaluate((el) => el.textContent + getComputedStyle(el, '::after').content.replace(/^"|"$/g, ''));
    expect(testo).toBe('Apri la lista ›');
  });
}

for (const passo of [400, 150]) {
  test(`tasto vero: tre Alt+S a ${passo} ms salvano e chiudono tre schede`, async ({ app, openTab, testServer }) => {
    const indirizzi = ['Uno', 'Due', 'Tre'].map((t) => testServer.html(`<!doctype html><html><head><title>${t}</title></head><body style="margin:0;height:100vh"><h1>${t}</h1></body></html>`));
    for (const u of indirizzi) {
      const p = await openTab(u);
      await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
    }
    for (let i = 0; i < 3; i += 1) { await altS(app); await new Promise((r) => setTimeout(r, passo)); }
    await expect.poll(async () => (await salvate(app)).sort(), { timeout: 15_000 }).toEqual([...indirizzi].sort());
    await expect.poll(async () => (await schede(app)).filter((u) => indirizzi.includes(u)), { timeout: 15_000 }).toEqual([]);
  });
}

// --- pila sopra la pagina, con più carte ---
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

test('Home a 960: quattro avvisi insieme non coprono la riga per scrivere né il tasto di invio, e si vedono tutti', async ({ app, shell, avvisi }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setContentSize(960, 760));
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } }); return !!page; }, { timeout: 10_000 }).toBe(true);
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 8000 });
  await page.locator('#input').fill('una domanda abbastanza lunga da arrivare fino in fondo alla riga per scrivere della home');
  for (const n of ['preventivo-cucina-2026.pdf', 'Fattura_Energia_Elettrica_settembre_2026.pdf', 'foto-vacanze.zip', 'contratto_affitto_firmato_definitivo_v3.docx']) {
    await shell.evaluate((x) => window.filoNotify(`Scaricato: ${x}`, { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }, { label: 'Apri cartella', onClick: () => {} }] }), n);
  }
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show')).toHaveCount(4, { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 800));
  const riga = await nellaFinestra(app, page, '#inputForm');
  const invio = await nellaFinestra(app, page, '#sendBtn');
  const cc = await carte(app, vista);
  try { await shell.screenshot({ path: 'tests/.shots/v1719-quattro-avvisi.png' }); } catch (_) {}
  expect(cc.length, 'carte visibili').toBe(4);
  for (const c of cc) {
    expect(interseca(c, riga), `una carta copre la riga per scrivere ${JSON.stringify({ c, riga })}`).toBe(false);
    expect(interseca(c, invio), 'una carta copre il tasto di invio').toBe(false);
  }
});
