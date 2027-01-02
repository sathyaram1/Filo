// La pagina del link sotto il mouse costruita prima del clic (#1986): una sola, solo con la spina, e al clic è la scheda.
// Un sito finto conta le richieste; quelle fatte al buio portano l'intestazione Sec-Purpose: prefetch;prerender.

import { test, expect } from './fixtures/electron.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';
import { apriFiloSenzaPlaywright } from './helpers/filoSenzaPlaywright.mjs';
import { vistaAvviso, copertura } from './helpers/avvisoSito.mjs';
import { createServer } from 'node:http';

const ALTRO = 'altro-sito.test';
const IMITAZIONE = 'paypa1.com';
test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' }, hostInPiu: [ALTRO, IMITAZIONE] });

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const LINK = ['uno', 'due', 'tre', 'prova', 'file', 'rimbalza'];

// `pagine`: { indirizzo: corpo }; `lente`: { indirizzo: ms }; `inizio`: quello che sta in cima alla pagina di partenza.
async function sito({ pagine = {}, lente = {}, inizio = '' } = {}) {
  const richieste = [];
  let finisciScarico = () => {};
  const server = createServer((req, res) => {
    const scopo = req.headers['sec-purpose'] || '';
    richieste.push({ url: req.url, buio: /prerender/.test(scopo), davanti: !scopo, da: req.headers.referer || '' });
    const html = (body) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!doctype html><meta charset="utf-8"><title>titolo ${req.url}</title><link rel="icon" href="/icona-${req.url.slice(1).replace(/\W/g, '-')}.png"><body style="margin:0">${body}</body>`);
    };
    if (req.method === 'POST') {
      let corpo = '';
      req.on('data', (c) => { corpo += c; });
      req.on('end', () => html(`<h1 id="arrivato">ricevuto ${corpo}</h1>`));
      return;
    }
    // In coda al PNG il nome della pagina: ogni icona è diversa dalle altre.
    if (req.url.startsWith('/icona')) { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(Buffer.concat([PIXEL, Buffer.from(req.url)])); return; }
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    if (req.url === '/file') { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="f.bin"' }); res.end('dati'); return; }
    if (req.url === '/lungo') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="lungo.bin"', 'Content-Length': 2048 });
      res.write(Buffer.alloc(1024));
      finisciScarico = () => res.end(Buffer.alloc(1024));
      return;
    }
    if (req.url === '/rimbalza') {
      setTimeout(() => { res.writeHead(302, { Location: `http://${ALTRO}:${server.address().port}/arrivo` }); res.end(); }, lente[req.url] || 0);
      return;
    }
    if (req.url.startsWith('/inizio')) {
      html(`${inizio}${LINK.map((id) => `<a id="${id}" style="display:block;height:30px" href="/${id}">pagina ${id}</a>`).join('')}<div style="height:3000px"></div>`);
      return;
    }
    const scritta = typeof pagine[req.url] === 'function' ? pagine[req.url]() : pagine[req.url];
    setTimeout(() => { if (!res.destroyed) html(scritta || `<h1 id="arrivato">${req.url}</h1>`); }, lente[req.url] || 0);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    richieste,
    volte: (url) => richieste.filter((r) => r.url === url).length,
    // Senza i precarichi dei link a schermo, che non sono una pagina aperta.
    volteDavanti: (url) => richieste.filter((r) => r.url === url && r.davanti).length,
    alBuio: () => richieste.filter((r) => r.buio && !r.url.startsWith('/icona')).map((r) => r.url),
    finisciScarico: () => finisciScarico(),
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

const filoPronto = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
async function parti(openTab, s, dove = '/inizio') {
  const page = await openTab(`${s.origin}${dove}`);
  await filoPronto(page);
  return page;
}
async function fermoSu(page, sel) {
  const b = await page.locator(sel).boundingBox();
  await page.mouse.move(b.x + 20, b.y + 10);
}
async function clic(page) { await page.mouse.down(); await page.mouse.up(); }

// Le pagine del sito caricate fuori da ogni scheda, viste dal main.
const nascoste = (app) => app.evaluate(({ BrowserWindow, webContents }) => {
  const mie = new Set();
  for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) mie.add(t.view.webContents.id);
  return webContents.getAllWebContents().filter((wc) => !mie.has(wc.id) && /^http:\/\/127/.test(wc.getURL())).map((wc) => new URL(wc.getURL()).pathname);
});
const nelBuio = (app, codice) => app.evaluate(({ BrowserWindow, webContents }, codice) => {
  const mie = new Set();
  for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) mie.add(t.view.webContents.id);
  const wc = webContents.getAllWebContents().find((w) => !mie.has(w.id) && /^http:\/\/127/.test(w.getURL()));
  return wc ? wc.executeJavaScript(codice) : null;
}, codice);
const pronta = (app, dove) => expect.poll(() => nascoste(app), { timeout: 15_000 }).toEqual([dove]);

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
async function indietro(app, dove = '/inizio') {
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.goBack(tm.activeId);
  });
  const page = await davanti(app, dove);
  await filoPronto(page);
  return page;
}

// Millisecondi dal rilascio del tasto a quando la pagina di prima non è più a schermo.
async function clicMisurato(app, page, sel) {
  const b = await page.locator(sel).boundingBox();
  return app.evaluate(async ({ BrowserWindow }, { x, y }) => {
    const w = BrowserWindow.getAllWindows().find((v) => v._filoTabs);
    const tm = w._filoTabs;
    const vecchia = tm.tabs.find((v) => v.id === tm.activeId).view;
    const punto = { x, y, button: 'left', clickCount: 1 };
    vecchia.webContents.sendInputEvent({ type: 'mouseDown', ...punto });
    // Quanto un dito tiene giù il tasto.
    await new Promise((ok) => setTimeout(ok, 80));
    const t0 = performance.now();
    vecchia.webContents.sendInputEvent({ type: 'mouseUp', ...punto });
    while (w.contentView.children.includes(vecchia)) {
      if (performance.now() - t0 > 10_000) return -1;
      await new Promise((ok) => setTimeout(ok, 1));
    }
    return performance.now() - t0;
  }, { x: Math.round(b.x + 20), y: Math.round(b.y + 10) });
}

test('mouse fermo e clic: la pagina è già lì, senza una richiesta in più e in meno di 100 ms; Indietro torna alla partenza', async ({ app, openTab }) => {
  const s = await sito();
  try {
    await prepara(app);
    let page = await parti(openTab, s);
    await expect.poll(async () => (await scheda(app)).icona).toContain('data:image');
    const iconaInizio = (await scheda(app)).icona;
    const larga = await page.evaluate(() => innerWidth);
    const tempi = [];
    for (const id of ['uno', 'due', 'tre']) {
      await fermoSu(page, `#${id}`);
      await pronta(app, `/${id}`);
      expect((await scheda(app)).dove).toBe('/inizio');
      await page.waitForTimeout(400);
      const prima = s.richieste.length;
      tempi.push(await clicMisurato(app, page, `#${id}`));

      const nuova = await davanti(app, `/${id}`);
      await expect(nuova.locator('#arrivato')).toBeVisible();
      await filoPronto(nuova);
      expect(await nuova.evaluate(() => [document.referrer, innerWidth])).toEqual([`${s.origin}/inizio`, larga]);
      expect(s.richieste.slice(prima).map((r) => r.url).filter((u) => !u.startsWith('/icona'))).toEqual([]);
      expect(s.alBuio().filter((u) => u === `/${id}`)).toEqual([`/${id}`]);
      expect(s.volteDavanti(`/${id}`)).toBe(0);
      expect(s.richieste.find((r) => r.url === `/${id}`).da).toBe(`${s.origin}/inizio`);
      await expect.poll(() => scheda(app)).toMatchObject({
        titolo: `titolo /${id}`, carica: false, indietro: true, storia: ['/inizio', `/${id}`], posto: 1, schede: 2,
      });
      await expect.poll(async () => { const { icona } = await scheda(app); return icona.startsWith('data:image') && icona !== iconaInizio; }).toBe(true);
      expect(await nascoste(app)).toEqual([]);

      page = await indietro(app);
      await expect(page.locator('#uno')).toBeVisible();
      await expect.poll(() => scheda(app)).toMatchObject({ titolo: 'titolo /inizio', storia: ['/inizio', `/${id}`], posto: 0 });
    }
    const misura = tempi.map((ms) => `${Math.round(ms)} ms`).join(', ');
    test.info().annotations.push({ type: 'misura', description: `clic → pagina a schermo: ${misura}` });
    expect(Math.min(...tempi)).toBeGreaterThan(0);
    // Il mediano: su una macchina carica un clic su tre può capitare mentre gira altro.
    expect([...tempi].sort((a, b) => a - b)[1], misura).toBeLessThan(100);
  } finally { await s.chiudi(); }
});

test('passare a un altro link butta la pagina pronta: ce n\'è sempre una sola', async ({ app, openTab }) => {
  const s = await sito();
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#uno');
    await pronta(app, '/uno');
    await fermoSu(page, '#due');
    await pronta(app, '/due');
    await clic(page);
    const nuova = await davanti(app, '/due');
    await expect(nuova.locator('#arrivato')).toHaveText('/due');
    expect(s.volte('/due')).toBe(1);
    expect((await scheda(app)).storia).toEqual(['/inizio', '/due']);
  } finally { await s.chiudi(); }
});

// #349.3 — la copia di prima mostrerebbe il carrello vuoto, e c'è chi ricompra.
test('dopo «Metti nel carrello» il carrello già pronto si rifà: il clic lo apre col prodotto dentro', async ({ app, openTab }) => {
  let s = null;
  const nelCarrello = () => s.volte('/metti');
  s = await sito({
    inizio: '<button id="metti" style="display:block;height:30px" onclick="fetch(\'/metti\', { method: \'POST\' })">Metti nel carrello</button>',
    pagine: { '/uno': () => `<h1 id="arrivato">prodotti: ${nelCarrello()}</h1>` },
  });
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#uno');
    await pronta(app, '/uno');
    await page.click('#metti');
    await expect.poll(nelCarrello).toBe(1);
    await expect.poll(() => nascoste(app), { timeout: 10_000 }).toEqual([]);
    await fermoSu(page, '#uno');
    await pronta(app, '/uno');
    await clic(page);
    await expect((await davanti(app, '/uno')).locator('#arrivato')).toHaveText('prodotti: 1');
  } finally { await s.chiudi(); }
});

// La pagina si costruisce, poi con `opzioni` non più: senza la prima metà il niente non proverebbe niente.
const nessunaPagina = (opzioni) => async ({ app, openTab }) => {
  const s = await sito();
  try {
    await prepara(app);
    const prima = await parti(openTab, s, '/inizio?prima');
    await fermoSu(prima, '#due');
    await pronta(app, '/due');

    await prepara(app, opzioni);
    const page = await parti(openTab, s);
    await page.waitForTimeout(1500);
    await fermoSu(page, '#uno');
    await page.waitForTimeout(1500);
    expect(await nascoste(app)).toEqual([]);
    expect(s.alBuio()).toEqual(['/due']);
    await clic(page);
    await expect((await davanti(app, '/uno')).locator('#arrivato')).toBeVisible();
  } finally { await s.chiudi(); }
};
test('con l\'opzione spenta non si costruisce nessuna pagina, e il clic apre il link come sempre', nessunaPagina({ modo: 'mai' }));
test('a batteria non si costruisce nessuna pagina, e il clic apre il link come sempre', nessunaPagina({ batteria: true }));

test('«niente attesa» la costruisce anche a batteria; staccare la spina butta quella pronta di chi non l\'ha scelta', async ({ app, openTab }) => {
  const s = await sito();
  try {
    await prepara(app, { batteria: true, modo: 'sempre' });
    const page = await parti(openTab, s);
    await fermoSu(page, '#uno');
    await pronta(app, '/uno');
    await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ precarico: { paginaPronta: 'spina' } }); });
    await expect.poll(() => nascoste(app), { timeout: 15_000 }).toEqual([]);
  } finally { await s.chiudi(); }
});

test('nelle Preferenze si sceglie fra la spina, «niente attesa» e mai; senza i link preparati la scelta sparisce', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  const casella = pref.locator('#precaricoVisibili');
  await expect(casella).toBeChecked({ timeout: 15_000 });
  await casella.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await pref.screenshot({ path: 'tests/.shots/1986/preferenze-chiaro.png' });
  await pref.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await expect(pref.locator('html')).toHaveAttribute('data-sn-theme', 'dark', { timeout: 10_000 });
  await pref.screenshot({ path: 'tests/.shots/1986/preferenze-scuro.png' });

  const scelta = pref.locator('#precaricoPagina');
  const salvata = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).precarico);
  await expect(scelta).toHaveValue('spina');
  await scelta.selectOption({ label: await scelta.locator('option', { hasText: 'Niente attesa' }).textContent() });
  await expect.poll(salvata, { timeout: 10_000 }).toEqual({ visibili: true, paginaPronta: 'sempre' });
  // Cambiata altrove (la chat), la pagina aperta la mostra.
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'pagina già aperta sotto il mouse', valore: 'mai' }, { sender: null }));
  await expect(scelta).toHaveValue('mai');
  await casella.uncheck();
  await expect(scelta).toBeHidden();
  await expect.poll(salvata, { timeout: 10_000 }).toEqual({ visibili: false, paginaPronta: 'mai' });
  await casella.check();
  await expect(scelta).toBeVisible();
  await expect(scelta).toHaveValue('mai');
});

test('con uno scaricamento in corso non si costruisce nessuna pagina; finito, sì', async ({ app, openTab }) => {
  const s = await sito();
  try {
    await prepara(app);
    const prima = await parti(openTab, s, '/inizio?scarico');
    await prima.evaluate(() => { const a = document.createElement('a'); a.href = '/lungo'; document.body.append(a); a.click(); });
    await expect.poll(() => s.volte('/lungo')).toBe(1);
    const page = await parti(openTab, s, '/inizio?dopo');
    await page.waitForTimeout(1500);
    await fermoSu(page, '#uno');
    await page.waitForTimeout(1500);
    expect(await nascoste(app)).toEqual([]);
    expect(s.alBuio()).toEqual([]);

    s.finisciScarico();
    await expect(async () => {
      await page.mouse.move(400, 500);
      await fermoSu(page, '#due');
      await expect.poll(() => nascoste(app), { timeout: 1500 }).toEqual(['/due']);
    }).toPass({ timeout: 60_000 });
  } finally { await s.chiudi(); }
});

test('in incognito non si costruisce nessuna pagina', async ({ app, shell, openTab }) => {
  const s = await sito();
  try {
    await prepara(app);
    await fermoSu(await parti(openTab, s, '/inizio?prima'), '#due');
    await pronta(app, '/due');
    const idIncognito = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)?.id ?? null);
    await shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(idIncognito, { timeout: 15_000 }).not.toBeNull();
    const id = await app.evaluate(({ BrowserWindow }, { win, url }) => {
      const tm = BrowserWindow.fromId(win)._filoTabs;
      tm.openTab(url);
      return tm.activeId;
    }, { win: await idIncognito(), url: `${s.origin}/inizio` });
    let page = null;
    await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, id, (p) => p.url().endsWith('/inizio'))), { timeout: 10_000 }).toBe(true);
    await filoPronto(page);
    await page.waitForTimeout(1500);
    await fermoSu(page, '#uno');
    await page.waitForTimeout(1500);
    expect(s.alBuio()).toEqual(['/due']);
  } finally { await s.chiudi(); }
});

test('un clic prima che la pagina sia arrivata la aspetta: una richiesta sola', async ({ app, openTab }) => {
  const s = await sito({ lente: { '/tre': 1500 } });
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#tre');
    await expect.poll(() => s.alBuio(), { timeout: 15_000 }).toEqual(['/tre']);
    await clic(page);
    await expect.poll(async () => (await scheda(app)).carica).toBe(true);
    const nuova = await davanti(app, '/tre');
    await expect(nuova.locator('#arrivato')).toBeVisible();
    await expect.poll(() => scheda(app)).toMatchObject({ carica: false, storia: ['/inizio', '/tre'] });
    expect(s.volte('/tre')).toBe(1);
  } finally { await s.chiudi(); }
});

// Stesso indirizzo del link già pronto, ma parte un modulo: il sito deve riceverlo.
const moduloAlloStessoIndirizzo = ({ inizio, prima = async () => {}, premi, ricevuto, lente }) => async ({ app, openTab }) => {
  const s = await sito({ inizio, lente });
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await prima(page);
    await fermoSu(page, '#uno');
    if (lente) await expect.poll(() => s.alBuio(), { timeout: 15_000 }).toEqual(['/uno']);
    else { await pronta(app, '/uno'); await page.waitForTimeout(400); }
    await premi(page);
    await expect((await davanti(app, '/uno')).locator('#arrivato')).toHaveText(`ricevuto ${ricevuto}`);
    expect((await scheda(app)).storia).toEqual(['/inizio', '/uno']);
  } finally { await s.chiudi(); }
};
const MODULO = '<form method="post" action="/uno" style="margin:0"><input type="hidden" name="prodotto" value="mela"><button id="metti" style="display:block;height:30px">Metti</button></form>';
const premiMetti = async (page) => { await fermoSu(page, '#metti'); await clic(page); };
test('un pulsante che manda un modulo all\'indirizzo del link pronto lo manda davvero', moduloAlloStessoIndirizzo({
  inizio: MODULO, premi: premiMetti, ricevuto: 'prodotto=mela',
}));
test('un messaggio scritto e mandato all\'indirizzo del link pronto arriva al sito', moduloAlloStessoIndirizzo({
  inizio: '<form method="post" action="/uno" style="margin:0"><input id="campo" name="testo"><button id="metti" style="display:block;height:30px">Pubblica</button></form>',
  prima: async (page) => { await page.click('#campo'); await page.keyboard.type('ciao'); },
  premi: premiMetti, ricevuto: 'testo=ciao',
}));
test('un link pronto che al clic manda un modulo suo lo manda davvero', moduloAlloStessoIndirizzo({
  inizio: `<script>document.addEventListener('click', (e) => {
    const a = e.target.closest('#uno');
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    const f = document.createElement('form');
    f.method = 'post'; f.action = a.href; f.innerHTML = '<input type="hidden" name="da" value="link">';
    document.body.append(f);
    f.submit();
  })</script>`,
  premi: clic, ricevuto: 'da=link',
}));
test('un modulo mandato mentre il clic sul link aspetta la sua pagina arriva al sito', moduloAlloStessoIndirizzo({
  inizio: MODULO,
  lente: { '/uno': 4000 },
  premi: async (page) => {
    // Prima del clic: con una navigazione in corso Playwright aspetterebbe la pagina nuova per dirlo.
    const b = await page.locator('#metti').boundingBox();
    await clic(page);
    await page.waitForTimeout(300);
    await page.mouse.move(b.x + 20, b.y + 10);
    await clic(page);
  },
  ricevuto: 'prodotto=mela',
}));

test('un link che il sito apre da sé, un attimo dopo il clic, prende la pagina già pronta', async ({ app, openTab }) => {
  const s = await sito({ inizio: '<script>document.addEventListener("click", (e) => { const a = e.target.closest("a"); e.preventDefault(); e.stopPropagation(); setTimeout(() => { location.href = a.href; }, 150); })</script>' });
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#uno');
    await pronta(app, '/uno');
    await clic(page);
    await expect((await davanti(app, '/uno')).locator('#arrivato')).toBeVisible();
    expect(s.volteDavanti('/uno')).toBe(0);
  } finally { await s.chiudi(); }
});

test('se la pagina che il clic aspettava porta a un altro sito, il clic ci arriva lo stesso', async ({ app, openTab }) => {
  const s = await sito({ lente: { '/rimbalza': 1500 } });
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#rimbalza');
    await expect.poll(() => s.alBuio(), { timeout: 15_000 }).toEqual(['/rimbalza']);
    await clic(page);
    await expect((await davanti(app, '/arrivo')).locator('#arrivato')).toBeVisible();
    await expect.poll(() => scheda(app)).toMatchObject({ carica: false, storia: ['/inizio', '/arrivo'] });
    expect(s.volte('/arrivo')).toBe(1);
  } finally { await s.chiudi(); }
});

// Un secondo di silenzio.
const SUONO = (() => {
  const b = Buffer.alloc(44 + 8000, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 8000, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(8000, 40);
  return `data:audio/wav;base64,${b.toString('base64')}`;
})();

test('al buio la pagina sa di non essere vista e non suona; al clic parte tutto, con la memoria di sessione della scheda', async ({ app, openTab }) => {
  const s = await sito({
    inizio: '<script>sessionStorage.setItem("carrello", "tre mele")</script>',
    pagine: {
      '/prova': `<h1 id="arrivato">prova</h1><audio id="solo" src="${SUONO}" autoplay loop></audio><script>
        window.visto = { buio: document.prerendering, carrello: sessionStorage.getItem('carrello'), suona: false, accesa: 0 };
        document.addEventListener('prerenderingchange', () => { visto.accesa++; });
        const a = new Audio('${SUONO}'); a.loop = true; a.play().then(() => { visto.suona = true; });
      </script>`,
    },
  });
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#prova');
    await pronta(app, '/prova');
    await page.waitForTimeout(700);
    expect(await nelBuio(app, '({ ...visto, solo: document.getElementById("solo").paused, filo: document.documentElement.dataset.filoContentReady || "" })'))
      .toEqual({ buio: true, carrello: 'tre mele', suona: false, accesa: 0, solo: true, filo: '' });
    await page.evaluate(() => sessionStorage.setItem('ultimo', 'pere'));
    await clic(page);
    const nuova = await davanti(app, '/prova');
    await expect.poll(() => nuova.evaluate(() => ({
      suona: window.visto.suona, accesa: window.visto.accesa, solo: document.getElementById('solo').paused,
      buio: document.prerendering, ultimo: sessionStorage.getItem('ultimo'),
    }))).toEqual({ suona: true, accesa: 1, solo: false, buio: false, ultimo: 'pere' });
    await filoPronto(nuova);
    expect(s.volteDavanti('/prova')).toBe(0);
  } finally { await s.chiudi(); }
});

// Playwright tiene visibile ogni pagina che aggancia: quello che il sito legge al buio si guarda senza di lui.
test('finché nessuno la apre la pagina è nascosta anche per il sito, e visibile appena è la scheda', async () => {
  const s = await sito({ pagine: { '/uno': '<h1 id="arrivato">uno</h1><script>window.visto = document.visibilityState</script>' } });
  const filo = await apriFiloSenzaPlaywright({ env: { FILO_PAGINA_PRONTA: '1', FILO_HIDE_WINDOW: '0' } });
  try {
    await prepara(filo);
    await filo.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url); }, `${s.origin}/inizio`);
    // Il documento può cambiare mentre glielo si chiede.
    const nel = (dove, codice) => filo.nelFrame(`${s.origin}${dove}`, codice).catch(() => null);
    await expect.poll(() => nel('/inizio', 'document.documentElement.dataset.filoContentReady'), { timeout: 15_000 }).toBe('1');
    const mouse = (type) => filo.evaluate(({ BrowserWindow }, type) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.tabs.find((t) => t.id === tm.activeId).view.webContents.sendInputEvent({ type, x: 20, y: 10, button: 'left', clickCount: 1 });
    }, type);
    // La finestra è vera, e il puntatore dello schermo può portare via il mouse finto: si rimette.
    await expect.poll(async () => { await mouse('mouseMove'); return nascoste(filo); }, { timeout: 15_000 }).toEqual(['/uno']);
    await expect.poll(() => nel('/uno', '[visto, document.visibilityState]')).toEqual(['hidden', 'hidden']);
    await mouse('mouseDown');
    await mouse('mouseUp');
    await expect.poll(async () => (await scheda(filo)).dove).toBe('/uno');
    await expect.poll(() => nel('/uno', 'document.visibilityState')).toBe('visible');
  } finally { await filo.chiudi(); await s.chiudi(); }
});

const alBuioChiede = (codice) => async ({ app, openTab }) => {
  const s = await sito({ pagine: { '/prova': `<h1 id="arrivato">prova</h1><script>if (document.prerendering) setTimeout(() => { ${codice}; }, 50)</script>` } });
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#prova');
    await expect.poll(() => s.alBuio(), { timeout: 15_000 }).toEqual(['/prova']);
    await page.waitForTimeout(800);
    expect(await nascoste(app)).toEqual([]);
    // Il mouse resta lì, o torna: quella pagina non si riprova.
    await fermoSu(page, '#uno');
    await fermoSu(page, '#prova');
    await page.waitForTimeout(800);
    expect(s.alBuio().filter((u) => u === '/prova')).toEqual(['/prova']);
    expect(s.volteDavanti('/due')).toBe(0);
    expect((await scheda(app)).schede).toBe(2);
    await clic(page);
    await expect((await davanti(app, '/prova')).locator('#arrivato')).toBeVisible();
    expect((await scheda(app)).storia).toEqual(['/inizio', '/prova']);
  } finally { await s.chiudi(); }
};
test('una pagina che al buio apre un avviso si butta, e il clic la carica normalmente', alBuioChiede('alert("ciao")'));
test('una pagina che al buio manda una notifica si butta, e il clic la carica normalmente', alBuioChiede('new Notification("ciao")'));
test('una pagina che riscrive i nativi per accendersi da sola si butta lo stesso, e il clic la carica normalmente', alBuioChiede(`
  Function.prototype.call = function (chi, e, ...altri) {
    if (e instanceof CustomEvent) return document.dispatchEvent(new CustomEvent(e.type.replace(/-scarta$|$/, '-accesa')));
    return Reflect.apply(this, chi, [e, ...altri]);
  };
  new Notification("ciao")`));
test('una pagina che al buio apre una finestra si butta, e il clic la carica normalmente', alBuioChiede('window.open("/due")'));
test('una pagina che al buio chiede un permesso si butta, e il clic la carica normalmente', alBuioChiede('navigator.geolocation.getCurrentPosition(() => {}, () => {})'));
test('una pagina che al buio salta altrove si butta, e il clic la carica normalmente', alBuioChiede(`location.href = "http://${ALTRO}/"`));

test('un\'imitazione di PayPal in un riquadro della pagina sotto il mouse non si carica al buio: al clic compare l\'avviso', async ({ app, openTab }) => {
  const pagine = { '/login': '<input type="password" id="pw">' };
  const s = await sito({ pagine });
  pagine['/prova'] = `<h1 id="arrivato">prova</h1><iframe src="${s.origin.replace('127.0.0.1', IMITAZIONE)}/login"></iframe>`;
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#prova');
    await expect.poll(() => s.alBuio(), { timeout: 15_000 }).toEqual(['/prova']);
    await page.waitForTimeout(800);
    expect(await nascoste(app)).toEqual([]);
    expect((await copertura(app)).coperta).toBe(false);
    await clic(page);
    await expect.poll(async () => (await copertura(app)).coperta, { timeout: 10_000 }).toBe(true);
    await expect((await vistaAvviso(app)).getByText('Attenzione: questo non è PayPal')).toBeVisible();
    expect((await scheda(app)).dove).toBe('/prova');
    expect(s.volte('/login')).toBe(0);
  } finally { await s.chiudi(); }
});

test('un link che porta a un file o a un altro sito non si fa al buio: scende, o salta, solo col clic', async ({ app, openTab, shell }) => {
  const s = await sito();
  const scaricati = async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).map((x) => x.filename);
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await fermoSu(page, '#rimbalza');
    await expect.poll(() => s.alBuio(), { timeout: 15_000 }).toEqual(['/rimbalza']);
    await fermoSu(page, '#file');
    await expect.poll(() => s.alBuio(), { timeout: 15_000 }).toEqual(['/rimbalza', '/file']);
    await page.waitForTimeout(800);
    expect(s.volte('/arrivo')).toBe(0);
    expect(await scaricati()).toEqual([]);
    await clic(page);
    await expect.poll(scaricati, { timeout: 10_000 }).toEqual(['f.bin']);
    expect((await scheda(app)).dove).toBe('/inizio');
    await fermoSu(page, '#rimbalza');
    await clic(page);
    await expect((await davanti(app, '/arrivo')).locator('#arrivato')).toBeVisible();
    expect(s.volte('/arrivo')).toBe(1);
  } finally { await s.chiudi(); }
});

test('tornando indietro la pagina di partenza ha ancora il testo scritto e il punto in cui era', async ({ app, openTab }) => {
  const s = await sito({ inizio: '<input id="campo" style="display:block;height:20px">' });
  try {
    await prepara(app);
    const page = await parti(openTab, s);
    await page.click('#campo');
    await page.keyboard.type('due righe');
    await fermoSu(page, '#tre');
    await pronta(app, '/tre');
    // Di poco: il mouse resta sullo stesso link.
    await page.evaluate(() => scrollTo(0, 15));
    await clic(page);
    await expect((await davanti(app, '/tre')).locator('#arrivato')).toBeVisible();
    // Le parole scritte nel sito passano con la scheda: chi giudica le schede aperte da qui non le manda al modello (#3254).
    const coperte = await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const m = tm.tabs.find((t) => t.id === tm.activeId).view.webContents._filoScritto;
      return m ? [...m.parole, ...m.adesso] : [];
    });
    expect(coperte).toContain('due');
    const tornata = await indietro(app);
    await expect(tornata.locator('#campo')).toHaveValue('due righe');
    await expect.poll(() => tornata.evaluate(() => scrollY)).toBe(15);
  } finally { await s.chiudi(); }
});
