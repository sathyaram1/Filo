// #1438, #1560.1 — Un riquadro dello stesso sito che la pagina (o Filo stesso) tocca mentre carica eredita la finestra
// del suo documento vuoto iniziale e il preload non riparte: dentro, tasto destro e Alt+E erano muti. Qui ogni strada lo
// tocca prima che arrivi, e dopo il suo load Filo c'è. Regole: patterns/riquadri-incorporati-iframe-filo-gira-anche-li.md.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';
import { chiudiAccanto, spiegazioneAccanto } from './helpers/chatAccanto.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { riquadriInRitardo } from './helpers/riquadriInRitardo.mjs';

// `marca` distingue le righe di una tabella: la chat accanto resta la stessa da una all'altra.
const testoDentro = (marca) => `Testo dentro il riquadro ${marca}`;
const RIQUADRO = (marca = 'toccato') => `<!doctype html><html><body style="margin:0;padding:16px;font:16px sans-serif">
  <p id="dentro">${testoDentro(marca)}, arrivato dopo il tocco e lungo abbastanza da selezionarlo.</p>
</body></html>`;

// La pagina crea il riquadro e lo tocca subito, nel modo detto da `strada`.
const CORNICE = (strada, riquadro = RIQUADRO()) => `<!doctype html><html><body style="margin:0;padding:12px;font:16px sans-serif">
  <p id="fuori">Testo della pagina, fuori dal riquadro.</p>
  <script>
    const f = document.createElement('iframe');
    f.id = 'embed'; f.width = 600; f.height = 300;
    const strada = ${JSON.stringify(strada)};
    if (strada === 'srcdoc') f.srcdoc = ${JSON.stringify(riquadro)}; else f.src = '/riquadro/1';
    // In un componente il load del riquadro non esce dalla sua radice: chi lo ospita non lo sente.
    if (strada === 'inUnComponente') document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' }).appendChild(f);
    else document.body.appendChild(f);
    if (strada === 'inUnComponente') window.__tocco = typeof f.contentWindow.document;
    if (strada === 'contentWindow') window.__tocco = typeof f.contentWindow.document;
    if (strada === 'contentDocument' || strada === 'srcdoc') window.__tocco = f.contentDocument.readyState;
    if (strada === 'postMessage') f.contentWindow.postMessage('ciao', '*');
    if (strada === 'perIndice') window.__tocco = typeof window.frames[0].document;
    // 'soloInserito': la pagina non lo tocca; in Privacy massima lo copre Filo appena entra.
  </script>
</body></html>`;

// Una tabella su un avvio solo: ogni riga corre anche se una prima è rossa, e il rosso le nomina tutte.
async function perOgniRiga(app, righe, nome, prova) {
  const rosse = [];
  for (const riga of righe) {
    try {
      await test.step(nome(riga), async () => {
        await chiudiAccanto(app);
        await prova(riga);
      });
    } catch (e) { rosse.push(`${nome(riga)}: ${e && e.message}`); }
  }
  expect(rosse).toEqual([]);
}

async function protezione(openTab, modo) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${modo}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

// Uno script di Filo in ogni frame della scheda, come i suoi controlli che girano mentre un riquadro carica.
async function scriptDiFiloInOgniFrame(app, url) {
  return app.evaluate(async ({ webContents }, u) => {
    let toccati = 0;
    for (const wc of webContents.getAllWebContents()) {
      if (wc.getURL() !== u) continue;
      for (const f of wc.mainFrame.framesInSubtree) {
        if (f === wc.mainFrame) continue;
        await f.executeJavaScript('document.readyState').catch(() => '');
        toccati++;
      }
    }
    return toccati;
  }, url);
}

async function apri(app, openTab, sito, strada) {
  const page = await openTab(sito.url);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
  if (strada === 'srcdoc') {
    await expect.poll(() => page.frames().find((f) => f.url() === 'about:srcdoc')
      ?.evaluate(() => document.readyState).catch(() => '') ?? '', { timeout: 10_000 }).toBe('complete');
    return page;
  }
  expect(sito.serviti(), 'il riquadro doveva essere ancora in volo').toBe(0);
  if (strada === 'scriptDiFilo') expect(await scriptDiFiloInOgniFrame(app, sito.url)).toBeGreaterThan(0);
  sito.apri();
  await expect.poll(() => page.frames().find((f) => f.url().includes('/riquadro'))
    ?.evaluate(() => document.readyState).catch(() => '') ?? '', { timeout: 10_000 }).toBe('complete');
  return page;
}

// SUCCESSO per chi usa il riquadro: il tasto destro lì dentro apre il menu di Filo, e Alt+E sul testo selezionato apre
// la chat accanto alla pagina con la spiegazione di quel testo (#2259).
async function filoNelRiquadro(app, page, marca) {
  const frame = page.frameLocator('#embed');
  await frame.locator('#dentro').click({ button: 'right' });
  const menu = menuDi(frame).locator('.sn-menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByText('Invia feedback', { exact: true })).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  const riquadro = page.frames().find((f) => f.parentFrame() === page.mainFrame());
  await frame.locator('#dentro').click({ clickCount: 3 });
  expect(await riquadro.evaluate(() => String(getSelection()).trim())).toContain(testoDentro(marca));
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'E', modifiers: ['alt'] });
  });
  await spiegazioneAccanto(app, testoDentro(marca));
}

async function ospitatiNellaScheda(app, url) {
  return app.evaluate(({ webContents }, u) => {
    const wc = webContents.getAllWebContents().find((x) => x.getURL() === u);
    return wc && wc._filoRiquadriOspitati ? wc._filoRiquadriOspitati.size : 0;
  }, url);
}

const STRADE = ['contentWindow', 'contentDocument', 'postMessage', 'perIndice', 'scriptDiFilo', 'srcdoc', 'inUnComponente'];
const TOCCHI = [
  ...STRADE.map((strada) => ['default', strada]),
  ...STRADE.map((strada) => ['off', strada]),
  // #1726.1 — In Privacy massima Filo stesso tocca ogni riquadro inserito da uno script.
  ...['soloInserito', 'contentWindow', 'srcdoc'].map((strada) => ['privacy', strada]),
];
test('riquadro dello stesso sito toccato prima che arrivi, per ogni protezione e ogni strada: dentro ci sono menu e Alt+E', async ({ app, openTab }) => {
  test.setTimeout(300_000);
  let attuale = 'default';
  await perOgniRiga(app, TOCCHI, (riga) => riga.join(' '), async ([modo, strada]) => {
    if (modo !== attuale) await protezione(openTab, modo);
    attuale = modo;
    const marca = `${modo} ${strada}`;
    const sito = await riquadriInRitardo(CORNICE(strada, RIQUADRO(marca)), RIQUADRO(marca));
    try {
      const page = await apri(app, openTab, sito, strada);
      await filoNelRiquadro(app, page, marca);
      // Il riquadro che la pagina non tocca l'ha toccato Filo: qui il menu l'ha portato chi lo ospita.
      if (strada === 'soloInserito') expect(await ospitatiNellaScheda(app, sito.url)).toBeGreaterThan(0);
    } finally { await sito.chiudi(); }
  });
});

// Un sito il cui riquadro dello stesso sito arriva in fretta col testo, toccato appena creato, con una risorsa lenta o
// con regole strette sugli script.
async function sitoConRiquadro({ immagineMs = 0, csp = '', marca = 'toccato' } = {}) {
  const corpo = RIQUADRO(marca).replace('</body>', immagineMs ? `<img src="/immagine" width="10" height="10"></body>` : '</body>');
  const server = createServer((req, res) => {
    const rispondi = (html, intestazioni = {}) => {
      try { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...intestazioni }); res.end(html); } catch (_) {}
    };
    if (req.url === '/immagine') { setTimeout(() => rispondi(''), immagineMs).unref?.(); return; }
    if (req.url.startsWith('/riquadro')) {
      setTimeout(() => rispondi(corpo, csp ? { 'Content-Security-Policy': csp } : {}), 500).unref?.();
      return;
    }
    rispondi(CORNICE('contentWindow'));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }),
  };
}

const statoDelRiquadro = (page) => page.frames().find((f) => f.url().includes('/riquadro'))
  ?.evaluate(() => document.readyState).catch(() => '') ?? '';

// #1726.1 — Filo arriva quando il documento c'è, non quando l'ultima risorsa è arrivata (o mai, se non arriva).
test('riquadro toccato con un\'immagine che non arriva mai: il menu di Filo c\'è mentre l\'immagine carica', async ({ openTab }) => {
  test.setTimeout(60_000);
  const sito = await sitoConRiquadro({ immagineMs: 600_000 });
  try {
    const page = await openTab(sito.url);
    await expect.poll(() => statoDelRiquadro(page), { timeout: 15_000 }).toBe('interactive');
    const frame = page.frameLocator('#embed');
    await frame.locator('#dentro').click({ button: 'right' });
    await expect(menuDi(frame).locator('.sn-menu')).toBeVisible({ timeout: 4000 });
    expect(await statoDelRiquadro(page), 'l\'immagine è ancora in arrivo').toBe('interactive');
  } finally { await sito.chiudi(); }
});

// #1726.1 — Chi ospita compila Filo da testo nel riquadro: le regole strette dei riquadri di posta ed editor non lo fermano.
test('riquadro toccato con regole strette sugli script (niente codice come testo, tipi fidati): dentro ci sono menu e Alt+E', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await perOgniRiga(app, [
    ['senza codice come testo', "script-src 'self'"],
    ['coi tipi fidati', "script-src 'self'; require-trusted-types-for 'script'; trusted-types 'none'"],
  ], ([marca]) => marca, async ([marca, csp]) => {
    const sito = await sitoConRiquadro({ csp, marca });
    try {
      const page = await openTab(sito.url);
      await expect.poll(() => statoDelRiquadro(page), { timeout: 15_000 }).toBe('complete');
      await filoNelRiquadro(app, page, marca);
      expect(await ospitatiNellaScheda(app, sito.url)).toBeGreaterThan(0);
    } finally { await sito.chiudi(); }
  });
});

// Il riquadro toccato ne tocca uno suo, anch'esso in arrivo: Filo arriva anche lì, passando da due genitori.
test('riquadro toccato dentro un riquadro toccato: anche il più interno ha il menu di Filo', async ({ openTab }) => {
  test.setTimeout(60_000);
  const crea = (src) => `<script>const f = document.createElement('iframe'); f.id = 'embed'; f.src = '${src}';
    f.width = 560; f.height = 220; document.body.appendChild(f); window.__tocco = typeof f.contentWindow.document;</script>`;
  const pagine = {
    '/': `<!doctype html><body style="margin:0">${crea('/figlio')}</body>`,
    '/figlio': `<!doctype html><body style="margin:0"><p>figlio</p>${crea('/nipote')}</body>`,
    '/nipote': RIQUADRO(),
  };
  const server = createServer((req, res) => {
    const html = pagine[req.url] || '';
    setTimeout(() => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); }, req.url === '/' ? 0 : 700);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const page = await openTab(`http://127.0.0.1:${server.address().port}/`);
    await expect.poll(() => page.frames().find((f) => f.url().endsWith('/nipote'))
      ?.evaluate(() => document.readyState).catch(() => '') ?? '', { timeout: 15_000 }).toBe('complete');
    const nipote = page.frameLocator('#embed').frameLocator('#embed');
    await nipote.locator('#dentro').click({ button: 'right' });
    await expect(menuDi(nipote).locator('.sn-menu')).toBeVisible();
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});

// Il riquadro a cui Filo l'ha portato chi lo ospita cambia pagina: quella nuova ha il suo, e un menu solo.
test('il riquadro toccato che cambia pagina ha di nuovo il menu di Filo, uno solo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const sito = await riquadriInRitardo(CORNICE('contentWindow'),
    RIQUADRO().replace('</body>', '<a id="via" href="/riquadro/2">avanti</a></body>'));
  try {
    const page = await apri(app, openTab, sito, 'contentWindow');
    const frame = page.frameLocator('#embed');
    await frame.locator('#via').click();
    await expect.poll(() => page.frames().find((f) => f.url().endsWith('/riquadro/2'))
      ?.evaluate(() => document.readyState).catch(() => '') ?? '', { timeout: 10_000 }).toBe('complete');
    await frame.locator('#dentro').click({ button: 'right' });
    const menu = menuDi(frame).locator('.sn-menu');
    await expect(menu).toBeVisible();
    await expect(menu).toHaveCount(1);
  } finally { await sito.chiudi(); }
});
