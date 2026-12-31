// #3179 — il colore delle viste delle schede e il tema dato alla pagina interna prima del primo disegno
// (src/main/sfondoDelTema.js, src/shared/pageBootstrap.js). Lo spec: tests/sfondo-scheda-nuova.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'themeTokens.js'));
const S = require(join(ROOT, 'src', 'main', 'sfondoDelTema.js'));

test('il colore segue il tema scelto, e «come il sistema» quello del sistema', () => {
  assert.equal(S.colore({ theme: 'dark' }, false), '#1e1d1b');
  assert.equal(S.colore({ theme: 'light' }, true), '#f8f6f0');
  assert.equal(S.colore({ theme: 'system' }, true), '#1e1d1b');
  assert.equal(S.colore({ theme: 'system' }, false), '#f8f6f0');
  assert.equal(S.colore(null, true), '#1e1d1b');
});

test('lo sfondo personalizzato vince, in forma opaca che Electron legge giusta', () => {
  assert.equal(S.colore({ theme: 'dark', themeTokens: { background: '#2A3B4C' } }), '#2a3b4c');
  assert.equal(S.colore({ theme: 'dark', themeTokens: { background: '#abc' } }), '#aabbcc');
  // #rrggbbaa in CSS: Electron lo leggerebbe come #aarrggbb, l'alfa si toglie.
  assert.equal(S.colore({ theme: 'light', themeTokens: { background: '#11223380' } }), '#112233');
  assert.equal(S.colore({ theme: 'light', themeTokens: { background: 'rgba(10, 20, 30, 0.5)' } }), '#0a141e');
  // Un valore che le Preferenze non accetterebbero non entra.
  assert.equal(S.colore({ theme: 'light', themeTokens: { background: 'red;}' } }), '#f8f6f0');
});

test('una vista senza pagina o su una pagina di Filo ha il tema, su un sito il bianco', () => {
  const s = { theme: 'dark' };
  assert.equal(S.coloreDellaVista('', s), '#1e1d1b');
  assert.equal(S.coloreDellaVista('filo://downloads/downloads.html', s), '#1e1d1b');
  assert.equal(S.coloreDellaVista('https://esempio.it/', s), '#ffffff');
  assert.equal(S.coloreDellaVista('about:blank', s), '#ffffff');
});

test('la finestra segue il tema, quella incognito tiene il suo viola', () => {
  assert.equal(S.coloreDellaFinestra({}, { theme: 'dark' }), '#1e1d1b');
  assert.equal(S.coloreDellaFinestra({ _filoIncognito: true }, { theme: 'light' }), S.SFONDO_FINESTRA_INCOGNITO);
});

test('alla pagina va la scelta del tema, la dimensione del testo e i soli token validi', () => {
  const p = S.perLaPagina({ theme: 'dark', textScale: 1.2, themeTokens: { background: '#123456', accent: 'url(x)' }, apiKeys: { openrouter: 'k' } });
  assert.deepEqual(p, { theme: 'dark', textScale: 1.2, themeTokens: { background: '#123456' } });
  assert.deepEqual(S.perLaPagina(null), { theme: 'system', textScale: 1, themeTokens: {} });
});

test('il tema sincrono risponde con le impostazioni seguite, e passa dal cancello di ipc.js', () => {
  let gestore = null;
  S.ascolta({ on: (canale, fn) => { if (canale === 'filo:tema-pagina') gestore = fn; } });
  assert.ok(gestore, 'il canale è registrato');
  S.segui({ theme: 'dark', themeTokens: { background: '#123456' } });
  const e = {};
  gestore(e);
  assert.deepEqual(e.returnValue, { theme: 'dark', textScale: 1, themeTokens: { background: '#123456' } });
  // Il cancello (passaDa in ipc.js) lascia passare solo le pagine di Filo: il canale si registra lì, non con Electron.
  const ipc = readFileSync(join(ROOT, 'src', 'main', 'ipc.js'), 'utf8');
  assert.match(ipc, /require\('\.\/sfondoDelTema'\)\.ascolta\(ipcMain\)/);
  assert.doesNotMatch(ipc, /'filo:tema-pagina'/, 'non è un canale dei siti (CANALI_WEB) né della barra');
});

// Una pagina finta quanto basta a pageBootstrap.js: niente chrome.*, quindi le impostazioni asincrone non arrivano mai.
function paginaFinta({ sistemaScuro, iniziale }) {
  const stili = [];
  const head = { appendChild: (el) => { stili.push(el); } };
  const documentElement = { dataset: {}, style: { zoom: '', setProperty() {} } };
  const document = {
    documentElement, head, readyState: 'loading',
    addEventListener() {},
    getElementById: (id) => stili.find((s) => s.id === id) || null,
    createElement: () => ({ id: '', textContent: '', remove() {} }),
  };
  const ctx = {
    document,
    location: { hostname: 'downloads' },
    MutationObserver: class { observe() {} },
    matchMedia: () => ({ matches: sistemaScuro, addEventListener() {} }),
    SN_THEME_TOKENS: globalThis.SN_THEME_TOKENS,
    SN_TEMA_INIZIALE: iniziale,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(ROOT, 'src', 'shared', 'pageBootstrap.js'), 'utf8'), ctx);
  return { documentElement, stili, ctx };
}

test('la pagina interna ha il tema e i colori scelti già alla fine del suo script, senza aspettare le impostazioni', () => {
  const { documentElement, stili, ctx } = paginaFinta({
    sistemaScuro: false,
    iniziale: { theme: 'dark', textScale: 1, themeTokens: { background: '#2a3b4c' } },
  });
  assert.equal(documentElement.dataset.snTheme, 'dark', 'sistema chiaro e tema scuro: niente passaggio dal chiaro');
  assert.equal(ctx.SN_PAGE_THEME, 'dark');
  assert.match(stili.map((s) => s.textContent).join('\n'), /--sn-bg: #2a3b4c;/);
});

test('senza il tema dal preload la pagina parte dal tema del sistema, come prima', () => {
  const { documentElement } = paginaFinta({ sistemaScuro: true, iniziale: undefined });
  assert.equal(documentElement.dataset.snTheme, 'dark');
});
