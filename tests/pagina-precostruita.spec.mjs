// La pagina del link sotto il mouse costruita prima del clic (#1986): una sola, solo con la spina, e al clic è la scheda.
// Un sito finto conta le richieste; quelle fatte al buio portano l'intestazione Sec-Purpose: prefetch;prerender.

import { test, expect } from './fixtures/electron.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';
import { createServer } from 'node:http';

const ALTRO = 'altro-sito.test';
test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' }, hostInPiu: [ALTRO] });

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// `pagine`: { indirizzo: corpo }; `lente`: { indirizzo: ms }; `inizio`: quello che sta in cima alla pagina di partenza.
async function sito({ pagine = {}, lente = {}, inizio = '' } = {}) {
  const richieste = [];
  const server = createServer((req, res) => {
    richieste.push({ url: req.url, buio: /prerender/.test(req.headers['sec-purpose'] || ''), da: req.headers.referer || '' });
    const html = (body) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!doctype html><meta charset="utf-8"><title>titolo ${req.url}</title><link rel="icon" href="/icona-${req.url.slice(1).replace(/\W/g, '-')}.png"><body style="margin:0">${body}</body>`);
    };
    if (req.url.startsWith('/icona')) { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(PIXEL); return; }
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    if (req.url === '/file') { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="f.bin"' }); res.end('dati'); return; }
    if (req.url === '/rimbalza') { res.writeHead(302, { Location: `http://${ALTRO}:${server.address().port}/arrivo` }); res.end(); return; }
    if (req.url === '/inizio') {
      const link = (id, dove) => `<a id="${id}" style="display:block;height:30px" href="${dove}">pagina ${id}</a>`;
      html(`${inizio}${link('uno', '/uno')}${link('due', '/due')}${link('tre', '/tre')}${link('prova', '/prova')}${link('file', '/file')}${link('rimbalza', '/rimbalza')}<div style="height:3000px"></div>`);
      return;
    }
    setTimeout(() => { if (!res.destroyed) html(pagine[req.url] || `<h1 id="arrivato">${req.url}</h1>`); }, lente[req.url] || 0);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    richieste,
    volte: (url) => richieste.filter((r) => r.url === url).length,
    alBuio: () => richieste.filter((r) => r.buio).map((r) => r.url),
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}

// Il modello che giudica i link, finto: nessuno è un'azione. La spina c'è, salvo dirlo.
async function prepara(app, { batteria = false, modo = null } = {}) {
  await app.evaluate(async (_e, o) => {
    globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
    globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => o.batteria;
    if (o.modo) await globalThis.SN_STORAGE.updateSettings({ precarico: { paginaPronta: o.modo } });
  }, { batteria, modo });
}

async function parti(openTab, s) {
  const page = await openTab(`${s.origin}/inizio`);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  return page;
}
async function fermoSu(page, sel) {
  const b = await page.locator(sel).boundingBox();
  await page.mouse.move(b.x + 20, b.y + 10);
}
async function clic(page) { await page.mouse.down(); await page.mouse.up(); }

// Le viste nascoste nate per questo, viste dal main: indirizzo e titolo.
const nascoste = (app) => app.evaluate(({ BrowserWindow, webContents }) => {
  const mie = new Set();
  for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) mie.add(t.view.webContents.id);
  return webContents.getAllWebContents().filter((wc) => !mie.has(wc.id) && /^http:\/\/127/.test(wc.getURL())).map((wc) => new URL(wc.getURL()).pathname);
});
const scheda = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  const h = t.view.webContents.navigationHistory;
  return {
    id: t.id, dove: new URL(t.url).pathname, titolo: t.title, icona: t.favicon || '', carica: !!t.loading, indietro: !!t.canBack,
    storia: h.getAllEntries().map((e) => { try { return new URL(e.url).pathname; } catch (_) { return e.url; } }), posto: h.getActiveIndex(), schede: tm.tabs.length,
  };
});
async function davanti(app, dove) {
  await expect.poll(async () => (await scheda(app)).dove, { timeout: 10_000 }).toBe(dove);
  let page = null;
  const { id } = await scheda(app);
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, id, (p) => new URL(p.url()).pathname === dove)), { timeout: 10_000 }).toBe(true);
  return page;
}
const indietro = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.goBack(tm.activeId);
});

test('mouse fermo e clic: la pagina è già lì, senza una richiesta in più e in meno di 100 ms; Indietro torna alla partenza', async ({ app, openTab }) => {
  const s = await sito();
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#uno');
    await expect.poll(() => nascoste(app), { timeout: 15_000 }).toEqual(['/uno']);
    expect(s.alBuio()).toContain('/uno');
    expect((await scheda(app)).dove).toBe('/inizio');
    const prima = s.richieste.length;

    // Dal rilascio del tasto a quando la pagina di prima non è più a schermo.
    const b = await page.locator('#uno').boundingBox();
    await page.waitForTimeout(500);
    const ms = await app.evaluate(async ({ BrowserWindow, contentTracing }, { x, y }) => {
      if (process.env.TRACCIA) { await contentTracing.startRecording({ included_categories: ['*', 'disabled-by-default-devtools.timeline'] }); setTimeout(() => contentTracing.stopRecording(process.env.TRACCIA), 600); }
      const w = BrowserWindow.getAllWindows().find((v) => v._filoTabs);
      const tm = w._filoTabs;
      const t = tm.tabs.find((v) => v.id === tm.activeId);
      const vecchia = t.view;
      globalThis.__t = [];
      const segna = (o, k) => { const f = o[k]; o[k] = function (...a) { const p = performance.now(); try { return f.apply(this, a); } finally { globalThis.__t.push([k, Math.round(p - globalThis.__t0), Math.round(performance.now() - p)]); } }; };
      for (const k of ['_sbOrigineDelSalto', '_wireEvents', 'layout', '_tastieraAllaSchedaAttiva', '_broadcast', '_sbPrimaDelClic', '_catSaltoDaCoprire']) segna(tm, k);
      const punto = { x, y, button: 'left', clickCount: 1 };
      vecchia.webContents.sendInputEvent({ type: 'mouseDown', ...punto });
      const t0 = globalThis.__t0 = performance.now();
      vecchia.webContents.sendInputEvent({ type: 'mouseUp', ...punto });
      while (w.contentView.children.includes(vecchia)) {
        if (performance.now() - t0 > 10_000) return -1;
        await new Promise((ok) => setTimeout(ok, 1));
      }
      return performance.now() - t0;
    }, { x: Math.round(b.x + 20), y: Math.round(b.y + 10) });
    if (process.env.TRACCIA) await page.waitForTimeout(2500).catch(() => new Promise((ok) => setTimeout(ok, 2500)));
    console.log(`clic →pagina a schermo: ${Math.round(ms)} ms`);
    test.info().annotations.push({ type: 'misura', description: `clic → pagina a schermo: ${Math.round(ms)} ms` });
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThan(100);

    const nuova = await davanti(app, '/uno');
    await expect(nuova.locator('#arrivato')).toBeVisible();
    await nuova.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    expect(s.richieste.slice(prima).map((r) => r.url).filter((u) => !u.startsWith('/icona'))).toEqual([]);
    expect(s.volte('/uno')).toBe(1);
    await expect.poll(() => scheda(app)).toMatchObject({
      titolo: 'titolo /uno', carica: false, indietro: true, storia: ['/inizio', '/uno'], posto: 1, schede: 1 + 1,
    });
    expect((await scheda(app)).icona).toContain('icona-uno');
    expect(await nascoste(app)).toEqual([]);

    await indietro(app);
    const tornata = await davanti(app, '/inizio');
    await expect(tornata.locator('#uno')).toBeVisible();
    await expect.poll(() => scheda(app)).toMatchObject({ titolo: 'titolo /inizio', storia: ['/inizio', '/uno'], posto: 0 });
  } finally { await s.chiudi(); }
});

test('passare a un altro link butta la pagina pronta: ce n\'è sempre una sola', async ({ app, openTab }) => {
  const s = await sito();
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#uno');
    await expect.poll(() => nascoste(app), { timeout: 15_000 }).toEqual(['/uno']);
    await fermoSu(page, '#due');
    await expect.poll(() => nascoste(app), { timeout: 15_000 }).toEqual(['/due']);
    await clic(page);
    const nuova = await davanti(app, '/due');
    await expect(nuova.locator('#arrivato')).toHaveText('/due');
    expect(s.volte('/due')).toBe(1);
    expect((await scheda(app)).storia).toEqual(['/inizio', '/due']);
  } finally { await s.chiudi(); }
});
