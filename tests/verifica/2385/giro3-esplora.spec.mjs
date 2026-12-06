// Verifica #2385 giro 3: porte non ancora provate delle pagine nelle bolle.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const W = '(BrowserWindow) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)';
const aperte = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const nellaPagina = (app, id, js) => app.evaluate(({ BrowserWindow }, [i, codice]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return v && v.wc ? v.wc.executeJavaScript(codice) : null;
}, [id, js]);
const visibile = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return !!(v && v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0);
}, id);
const cornice = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w._filoTabs.pagineBolle.vive.get(i);
  const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
  if (!v || !v.cornice) return null;
  const c = v.cornice.getBounds();
  const h = t.view.getBounds();
  return { x: c.x - h.x, y: c.y - h.y, width: c.width, height: c.height, visibile: v.cornice.getVisible() };
}, id);
const clic = (app, id, selettore) => app.evaluate(async ({ BrowserWindow }, [i, sel]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  const r = await v.wc.executeJavaScript(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
  v.wc.focus();
  v.wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  v.wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  return r;
}, [id, selettore]);
const esiti = (app, id) => nellaPagina(app, id, 'JSON.parse(JSON.stringify(window.__esiti || {}))');
void W;

test('a: cambiando scheda la pagina non resta sopra il sito', async ({ app, testServer }) => {
  const sito = testServer.html('<title>Sito</title><p>un sito</p>');
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body style="margin:0"><div style="height:300px;background:#c33">pagina</div></body>')));
    await chiedi(page, 'una pagina');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await app.evaluate(({ BrowserWindow }, url) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.openTab(url), sito);
    await new Promise((r) => setTimeout(r, 1500));
    expect(await visibile(app, id), 'sopra un altro sito la pagina non si vede').toBe(false);
  } finally {
    await ripristina(app);
  }
});

test('b: il menu del tasto destro della home non finisce sotto la pagina', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body style="margin:0"><div style="height:420px;background:#c33">pagina</div></body>')));
    await chiedi(page, 'una pagina alta da guardare');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    const posto = await page.locator('.dash-bubble-filo .dash-pagina').boundingBox();
    // Tasto destro sulla domanda, appena sopra la pagina: il menu si apre verso il basso, sopra la pagina.
    const domanda = page.locator('.dash-bubble-user', { hasText: 'una pagina alta da guardare' });
    await domanda.click({ button: 'right' });
    const menu = menuDi(page);
    await expect(menu.principale).toBeVisible({ timeout: 8000 });
    await new Promise((r) => setTimeout(r, 800));
    const m = await menu.principale.boundingBox();
    const c = await cornice(app, id);
    const sovrapp = c && c.visibile ? Math.max(0, Math.min(m.x + m.width, c.x + c.width) - Math.max(m.x, c.x)) * Math.max(0, Math.min(m.y + m.height, c.y + c.height) - Math.max(m.y, c.y)) : 0;
    console.log('[esplora] menu', JSON.stringify(m), 'cornice', JSON.stringify(c), 'posto', JSON.stringify(posto), 'sovrapposizione', sovrapp);
    expect(sovrapp, 'il menu di Filo non è coperto dalla pagina').toBe(0);
  } finally {
    await ripristina(app);
  }
});

test('b2: il menu aperto sul testo della stessa bolla, sopra una pagina alta, non finisce sotto la pagina', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, [{ text: '', toolCalls: [pagina('p1', '<!doctype html><body style="margin:0"><div style="height:900px;background:#c33">pagina</div></body>')] }, { text: 'Ecco lo schema che hai chiesto.' }]);
    await chiedi(page, 'una pagina alta');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    const bolla = page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco lo schema' }).last();
    await expect(bolla).toBeVisible({ timeout: 15000 });
    await bolla.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    const testo = bolla.getByText('Ecco lo schema che hai chiesto.');
    const tb = await testo.boundingBox();
    await page.mouse.click(tb.x + 10, tb.y + tb.height / 2, { button: 'right' });
    const menu = menuDi(page);
    await expect(menu.principale).toBeVisible({ timeout: 8000 });
    await new Promise((r) => setTimeout(r, 1200));
    const m = await menu.principale.boundingBox();
    const c = await cornice(app, id);
    const sovrapp = c && c.visibile ? Math.max(0, Math.min(m.x + m.width, c.x + c.width) - Math.max(m.x, c.x)) * Math.max(0, Math.min(m.y + m.height, c.y + c.height) - Math.max(m.y, c.y)) : 0;
    console.log('[esplora] b2 menu', JSON.stringify(m), 'cornice', JSON.stringify(c), 'testo', JSON.stringify(tb), 'sovrapposizione', sovrapp);
    expect(sovrapp, 'il menu di Filo non è coperto dalla pagina').toBe(0);
  } finally {
    await ripristina(app);
  }
});

test('c: un clic vale una sola azione', async ({ app }) => {
  const DUE = `<!doctype html><body style="font:15px system-ui"><button id="b">Due</button>
<script>
window.__esiti = {};
document.getElementById('b').onclick = async () => {
  window.__esiti.cliccato = true;
  window.__esiti.uno = await filo.azione('impostazioni', { azione: 'aspetto', token: 'background', valore: '#204060' });
  window.__esiti.due = await filo.azione('impostazioni', { azione: 'aspetto', token: 'background', valore: '#305070' });
};
</script></body>`;
  const page = await home(app);
  const sfondo = () => app.evaluate(async () => ((await globalThis.SN_STORAGE.getSettings()).themeTokens || {}).background || null);
  try {
    await modelloFinto(app, giri(pagina('p1', DUE, 'Due')));
    await chiedi(page, 'due azioni');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await clic(app, id, '#b');
    await new Promise((r) => setTimeout(r, 4000));
    if (await page.locator(CONFIRM_HOST).count()) console.log('[esplora] conferma', JSON.stringify(await confirmState(page)));
    await expect.poll(async () => (await esiti(app, id)).due, { timeout: 10000 }).toBeTruthy();
    const r = await esiti(app, id);
    console.log('[esplora] un clic due azioni', JSON.stringify(r), await sfondo());
    expect(r.uno.ok).toBe(true);
    expect(r.due.ok, 'la seconda azione dello stesso clic non parte').toBe(false);
    expect(await sfondo()).toBe('#204060');
  } finally {
    await ripristina(app);
  }
});

test('d: un titolo con markup si legge come testo', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body>x</body>', '<img src=x onerror="window.__rotto=1"><b>grassetto</b>')));
    await chiedi(page, 'una pagina dal titolo strano');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 1500));
    expect(await page.evaluate(() => window.__rotto || 0)).toBe(0);
    expect(await page.locator('#bubbles b', { hasText: 'grassetto' }).count()).toBe(0);
  } finally {
    await ripristina(app);
  }
});

test('e: una pagina sporcata non scrive una pagina pulita', async ({ app, testServer }) => {
  const u = testServer.html('<p>destinazione</p>');
  const altra = testServer.html('<title>Una scheda aperta</title><p>scheda</p>');
  const FIGLIA = `<!doctype html><body style="font:15px system-ui"><button id="apri">Apri</button>
<script>window.__esiti = {}; document.getElementById('apri').onclick = async () => { window.__esiti.apri = await filo.azione('scheda', { azione: 'apri', url: ${JSON.stringify(u)} }); };</script></body>`;
  const MADRE = `<!doctype html><body style="font:15px system-ui"><button id="leggi">Leggi</button> <button id="figlia">Figlia</button>
<script>
window.__esiti = {};
document.getElementById('leggi').onclick = async () => { window.__esiti.leggi = await filo.leggi('schede'); };
document.getElementById('figlia').onclick = async () => { window.__esiti.figlia = await filo.azione('home', { azione: 'pagina', titolo: 'Figlia', html: ${JSON.stringify(FIGLIA).replace(/<\//g, '<\\/')} }); };
</script></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', MADRE, 'Madre')));
    await app.evaluate(({ BrowserWindow }, url) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.openTab(url, { activate: false }), altra);
    await chiedi(page, 'una pagina madre');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    console.log('[esplora] prima del clic', JSON.stringify(await esiti(app, id)), await nellaPagina(app, id, 'typeof filo'));
    await clic(app, id, '#leggi');
    await new Promise((r) => setTimeout(r, 3000));
    console.log('[esplora] dopo leggi', JSON.stringify(await esiti(app, id)));
    await expect.poll(async () => (await esiti(app, id)).leggi?.ok, { timeout: 8000 }).toBe(true);
    await clic(app, id, '#figlia');
    await expect.poll(async () => (await esiti(app, id)).figlia, { timeout: 10000 }).toBeTruthy();
    console.log('[esplora] figlia', JSON.stringify((await esiti(app, id)).figlia));
    await new Promise((r) => setTimeout(r, 2000));
    const tutte = await aperte(app);
    console.log('[esplora] aperte', JSON.stringify(tutte), await page.locator('.dash-pagina').count());
    const figlia = tutte.find((x) => x !== id);
    if (!figlia) return; // la porta non scrive pagine: chiusa
    await page.locator('.dash-pagina').last().scrollIntoViewIfNeeded();
    await expect.poll(() => visibile(app, figlia), { timeout: 10000 }).toBe(true);
    await clic(app, figlia, '#apri');
    await expect.poll(async () => ((await page.locator(CONFIRM_HOST).count()) > 0 ? 'conferma'
      : JSON.stringify((await esiti(app, figlia)).apri || null)), { timeout: 10000 }).toBe('conferma');
    await clickConfirm(page, 'cancel');
  } finally {
    await ripristina(app);
  }
});

test('f: una pagina che trattiene l\'uscita si chiude lo stesso fuori vista', async ({ app }) => {
  const alta = (n, trattiene) => `<!doctype html><body style="margin:0"><div style="height:520px;background:hsl(${n * 36},60%,85%);font:40px system-ui">pagina ${n}</div>${trattiene ? '<script>addEventListener("beforeunload", (e) => { e.preventDefault(); e.returnValue = "resta"; return "resta"; });</script>' : ''}</body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, giri(...Array.from({ length: 8 }, (_, i) => pagina(`p${i}`, alta(i, true), `Pagina ${i}`))));
    await chiedi(page, 'otto pagine');
    await expect(page.locator('.dash-pagina')).toHaveCount(8, { timeout: 20000 });
    await page.locator('.dash-pagina').first().scrollIntoViewIfNeeded();
    await expect.poll(async () => (await aperte(app)).length, { timeout: 10000 }).toBeGreaterThan(0);
    const inCima = await aperte(app);
    // un clic in ognuna, così il beforeunload vale
    for (const i of inCima) { try { await clic(app, i, 'div'); } catch (_) {} }
    await page.locator('#bubbles').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await new Promise((r) => setTimeout(r, 3000));
    const inFondo = await aperte(app);
    const processi = await app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((w) => !w.isDestroyed() && String(w.getURL()).startsWith('filo-pagina:')).length);
    console.log('[esplora] in cima', JSON.stringify(inCima), 'in fondo', JSON.stringify(inFondo), 'processi', processi);
    expect(inFondo.filter((x) => inCima.includes(x)).length, 'quelle in cima si sono chiuse').toBeLessThan(inCima.length);
    expect(processi).toBeLessThan(6);
  } finally {
    await ripristina(app);
  }
});

test('g: chat nuova, le pagine della chat di prima si chiudono', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body style="margin:0"><div style="height:300px;background:#3c3">pagina</div></body>')));
    await chiedi(page, 'una pagina');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await page.locator('#input').fill('/clear');
    await page.locator('#input').press('Enter');
    await new Promise((r) => setTimeout(r, 2500));
    console.log('[esplora] posto dopo /clear', JSON.stringify(await page.locator('.dash-pagina').first().boundingBox()), await page.locator('.dash-pagina').first().isVisible(), JSON.stringify(await cornice(app, id)));
    await page.screenshot({ path: 'tests/.shots/giro3-dopo-clear-home.png' });
    console.log('[esplora] dopo /clear',await page.locator('.dash-bubble').count(), await page.locator('.dash-pagina').count(), await visibile(app, id), JSON.stringify(await aperte(app)), await page.locator('#bubbles').innerText().catch(() => '?'));
    await expect(page.locator('.dash-pagina')).toHaveCount(0, { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 1500));
    expect(await visibile(app, id)).toBe(false);
  } finally {
    await ripristina(app);
  }
});
