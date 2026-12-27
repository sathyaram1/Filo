// Script e stili delle pagine di Filo serviti senza passare dal processo principale (src/main/fileDiretti.js): la pagina
// funziona e si vede uguale, resta protetta com'era, e da quella strada non si apre niente che prima fosse chiuso.
import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';

const STILI_DENTRO = readFileSync(new URL('../src/pages/dashboard/dashboard.html', import.meta.url), 'utf8').match(/<link[^>]* data-dentro \/>/g).length;

test('la home prende script e stili dalla strada diretta, e funziona', async ({ app, openTab }) => {
  await openTab('filo://history/history.html');
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeVisible();
  const dati = await home.evaluate(() => ({
    origine: location.origin,
    lenti: [...document.querySelectorAll('script[src], link[rel="stylesheet"]')].map((e) => e.src || e.href).filter((u) => !u.startsWith('filo-file://')),
    costanti: typeof SN_CONST,
  }));
  expect(dati.lenti).toEqual([]);
  expect(dati.origine).toBe('filo://newtab');
  expect(dati.costanti).toBe('object');
  // I nove fogli del tasto destro non si caricano due volte.
  const doppi = await home.evaluate(() => { const f = [...document.querySelectorAll('link[rel="stylesheet"], style[data-dentro]')].map((l) => (l.dataset.dentro || l.href).split('://')[1]); return f.filter((x, i) => f.indexOf(x) !== i); });
  expect(doppi).toEqual([]);
  expect(await app.evaluate(({ session }) => session.defaultSession.protocol.isProtocolHandled('filo-file'))).toBe(true);
});

test('la home porta dentro di sé stili e primi script, e uno script messo lì da altri non parte', async ({ openTab }) => {
  const home = await openTab('filo://newtab/');
  await expect(home.locator('#input')).toBeVisible();
  expect(await home.evaluate(() => ({
    fuori: document.querySelectorAll('link[data-dentro], script[data-dentro][src]').length,
    stili: document.querySelectorAll('style[data-dentro]').length,
    tema: typeof SN_THEME_TOKENS, avvio: typeof SN_PAGE_BOOTSTRAP,
  }))).toEqual({ fuori: 0, stili: STILI_DENTRO, tema: 'object', avvio: 'object' });
  expect(await home.evaluate(() => {
    const s = document.createElement('script');
    s.textContent = 'window.__intruso = 1';
    document.head.append(s);
    return window.__intruso;
  })).toBeUndefined();
});

test('un carattere fuori dall\'ASCII in uno stile arriva intero', async ({ openTab }) => {
  const home = await openTab('filo://newtab/');
  expect(await home.evaluate(() => {
    const r = document.createElement('div');
    r.className = 'dash-sis-box';
    r.innerHTML = '<div class="sn-select-option dash-sis-preferito">x</div>';
    document.body.append(r);
    const c = getComputedStyle(r.firstChild, '::after').content;
    r.remove();
    return c;
  })).toBe('"★"');
});

test('dalla strada diretta non si aprono le cartelle in pausa, un file fuori posto o una pagina che agisce', async ({ app, openTab, testServer }) => {
  const web = await testServer.openReady(openTab, '<h1>Sito</h1>');
  const carica = (p, url) => p.evaluate((u) => new Promise((ok) => {
    const s = document.createElement('script');
    s.onload = () => ok('caricato'); s.onerror = () => ok('rifiutato'); s.src = u; document.head.append(s);
  }), url);
  for (const url of ['filo-file://redteam/redteam.js', 'filo-file://decks/decks.js', 'filo-file://shared/%2e%2e/main/main.js',
    'filo-file://src/main/main.js', 'filo-file://asset/../package.json', 'filo-file://shared/%2e%2e%2f%2e%2e%2fpackage.json']) {
    expect(await carica(web, url), url).toBe('rifiutato');
  }
  // Un sito non legge i file, come non li legge da filo://.
  expect(await web.evaluate(() => fetch('filo-file://shared/constants.js').then((r) => r.text()).then(() => 'letto', () => 'rifiutato'))).toBe('rifiutato');
  // Un documento aperto da qui resta una pagina morta: nessuno script e nessuna origine di Filo.
  expect(await app.evaluate(async ({ BrowserWindow }) => {
    const w = new BrowserWindow({ show: false });
    try {
      await w.loadURL('filo-file://options/options.html').catch(() => {});
      const gira = w.webContents.executeJavaScript('typeof SN_CONST').catch(() => 'fermo');
      return [w.webContents.mainFrame.origin, await Promise.race([gira, new Promise((r) => setTimeout(() => r('fermo'), 1500))])];
    } finally { w.destroy(); }
  })).toEqual(['null', expect.stringMatching(/fermo|undefined/)]);
});
