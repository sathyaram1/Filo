// Unit test per src/main/protocol.js (filoHandler) — il path traversal e la CSP
// sui documenti filo://. Electron è mockato (net.fetch → file system reale,
// protocol → no-op) così la logica gira sotto node:test senza avviare Electron.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join, sep } from 'node:path';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath as toPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));

// Mock del modulo 'electron': net.fetch legge davvero dal file system locale
// (la risorsa risolta è un file://), così il test verifica l'intero percorso.
const schemiRegistrati = [];
const electronMock = {
  protocol: { registerSchemesAsPrivileged(schemi) { schemiRegistrati.push(...schemi); }, handle() {} },
  net: {
    async fetch(href) {
      const p = toPath(href);
      const buf = await readFile(p);
      const ct = p.endsWith('.html') ? 'text/html; charset=utf-8'
        : p.endsWith('.css') ? 'text/css'
        : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';
      return new Response(buf, { status: 200, headers: { 'content-type': ct } });
    },
  },
};
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronMock;
  return origLoad.call(this, request, parent, isMain);
};

const { filoHandler, relIsUnsafe, FILO_PAGE_CSP, registerProtocolSchemes, CARTELLE_IN_PAUSA } = require(
  join(__dirname, '..', '..', 'src', 'main', 'protocol.js'),
);
const Diretti = require('../../src/main/fileDiretti.js');
Module._load = origLoad;

test('serve una pagina HTML interna con header CSP', async () => {
  const res = await filoHandler({ url: 'filo://newtab/dashboard.html' });
  assert.equal(res.status, 200);
  const csp = res.headers.get('content-security-policy');
  assert.ok(csp, 'CSP presente sui documenti HTML');
  assert.equal(csp, FILO_PAGE_CSP);
  assert.match(csp, /script-src 'self' filo:/);
  assert.match(csp, /object-src 'none'/);
  // #1506 — un sito non incornicia una pagina di Filo.
  assert.match(csp, /(^|; )frame-ancestors 'self' filo:(;|$)/);
});

// #830.4: le altre pagine si scrivono <host>/<host>.html, e chi scrive così l'indirizzo della home la deve trovare.
test('l\'indirizzo della home scritto come «newtab.html» apre la home', async () => {
  const home = await (await filoHandler({ url: 'filo://newtab/' })).text();
  assert.match(home, /id="input"/, 'filo://newtab/ non è più la home');
  for (const url of ['filo://newtab/newtab.html', 'filo://newtab/NewTab.html', 'filo://newtab/newtab.html?accoglienza=1']) {
    const res = await filoHandler({ url });
    assert.equal(res.status, 200, `${url} non si apre`);
    assert.equal(await res.text(), home, `${url} non apre la home`);
    assert.equal(res.headers.get('content-security-policy'), FILO_PAGE_CSP, `${url} senza CSP`);
  }
});

test('NON aggiunge CSP a risorse non-HTML (es. CSS)', async () => {
  const res = await filoHandler({ url: 'filo://style/theme.css' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-security-policy'), null);
});

// NB: il parser URL di Node collassa i segmenti dot (%2e%2e) già in fase di
// parsing, quindi qui la traversal è neutralizzata a monte e non serve mai un
// file fuori dalla cartella attesa. Sotto Electron (schema "standard") il
// %2e%2e sopravvive: lì interviene il guard /\.\./ + il boundary ROOT+sep
// aggiunti in protocol.js. In entrambi i runtime, l'invariante osservabile è
// che la richiesta NON restituisce mai (status 200) un file fuori root.
test('una traversal verso la root non serve il file (no leak)', async () => {
  const res = await filoHandler({ url: 'filo://asset/%2e%2e/%2e%2e/package.json' });
  assert.notEqual(res.status, 200);
});

test('una traversal verso un sorgente fuori cartella non serve il file', async () => {
  const res = await filoHandler({ url: 'filo://style/%2e%2e/main/protocol.js' });
  assert.notEqual(res.status, 200);
});

// #1378 — i giochi preinstallati stanno in giochi/<gioco>/, con la stessa CSP delle altre pagine, e non ne escono.
test('un gioco si serve dalla sua cartella in giochi/, con la CSP, e non ne esce', async () => {
  const pagina = await filoHandler({ url: 'filo://scacchissimi/' });
  assert.equal(pagina.status, 200);
  assert.equal(pagina.headers.get('content-security-policy'), FILO_PAGE_CSP);
  assert.match(await pagina.text(), /<title>Scacchissimi<\/title>/);
  assert.equal((await filoHandler({ url: 'filo://scacchissimi/js/filo.js' })).status, 200);
  for (const url of ['filo://scacchissimi/%2e%2e/%2e%2e/package.json', 'filo://scacchissimi/..%2fscacchissimi.html']) {
    assert.notEqual((await filoHandler({ url })).status, 200, url);
  }
  // Un host che non è un gioco resta una pagina di src/pages.
  assert.notEqual((await filoHandler({ url: 'filo://giochi/scacchissimi/scacchissimi.html' })).status, 200);
});

// #1378.1 — un video servito da filo:// si sposta: il lettore chiede un pezzo e riceve quel pezzo (206), non il file intero.
test('un video di filo:// risponde a pezzi: 206 col pezzo chiesto, 416 fuori dal file', async () => {
  const url = 'filo://scacchissimi/tutorial/generale.mp4';
  const file = join(__dirname, '..', '..', 'giochi', 'scacchissimi', 'tutorial', 'generale.mp4');
  const intero = await readFile(file);
  const chiedi = (range) => filoHandler({ url, headers: new Headers(range ? { Range: range } : {}) });

  const tutto = await chiedi(null);
  assert.equal(tutto.status, 200);
  assert.equal(tutto.headers.get('accept-ranges'), 'bytes');
  assert.equal(tutto.headers.get('content-type'), 'video/mp4');
  assert.equal(Number(tutto.headers.get('content-length')), intero.length);
  await tutto.body.cancel();

  const meta = Math.floor(intero.length / 2);
  const pezzo = await chiedi(`bytes=${meta}-${meta + 99}`);
  assert.equal(pezzo.status, 206);
  assert.equal(pezzo.headers.get('content-range'), `bytes ${meta}-${meta + 99}/${intero.length}`);
  assert.deepEqual(Buffer.from(await pezzo.arrayBuffer()), intero.subarray(meta, meta + 100));

  const finoAllaFine = await chiedi(`bytes=${intero.length - 10}-`);
  assert.equal(finoAllaFine.status, 206);
  assert.deepEqual(Buffer.from(await finoAllaFine.arrayBuffer()), intero.subarray(intero.length - 10));
  const coda = await chiedi('bytes=-5');
  assert.deepEqual(Buffer.from(await coda.arrayBuffer()), intero.subarray(intero.length - 5));

  const fuori = await chiedi(`bytes=${intero.length + 10}-`);
  assert.equal(fuori.status, 416);
  assert.equal(fuori.headers.get('content-range'), `bytes */${intero.length}`);
  // Una pagina resta intera e con la sua CSP anche se qualcuno la chiede a pezzi.
  const pagina = await filoHandler({ url: 'filo://scacchissimi/', headers: new Headers({ Range: 'bytes=0-9' }) });
  assert.equal(pagina.status, 200);
  assert.equal(pagina.headers.get('content-security-policy'), FILO_PAGE_CSP);
});

// Verifica diretta del guard relIsUnsafe (è ciò che, sotto Electron, blocca il
// `..` superstite del %2e%2e che il parser standard non normalizza).
test('relIsUnsafe riconosce i segmenti .. e lascia passare i path leciti', () => {
  for (const bad of ['..', '../x', 'a/../b', 'a/..', '..\\x', 'a\\..\\b', '../../package.json']) {
    assert.equal(relIsUnsafe(bad), true, `${bad} dovrebbe essere unsafe`);
  }
  for (const ok of ['dashboard.html', 'sub/dir/file.js', 'a..b/c', 'foo.bar', '']) {
    assert.equal(relIsUnsafe(ok), false, `${ok} dovrebbe essere safe`);
  }
});

test('una richiesta legittima a un asset esistente passa', async () => {
  const res = await filoHandler({ url: 'filo://shared/constants.js' });
  assert.equal(res.status, 200);
});

// #3183: una pagina interna chiede fino a cento file, e il giro della rete per ognuno era metà della sua apertura.
test('codice, fogli e pagine si leggono dal disco senza passare dalla rete, col loro tipo e intatti', async () => {
  const vera = electronMock.net.fetch;
  let dallaRete = 0;
  electronMock.net.fetch = (href) => { dallaRete += 1; return vera(href); };
  try {
    for (const [url, file, tipo] of [
      ['filo://shared/constants.js', 'src/shared/constants.js', 'text/javascript; charset=utf-8'],
      ['filo://style/theme.css', 'src/styles/theme.css', 'text/css; charset=utf-8'],
      ['filo://downloads/', 'src/pages/downloads/downloads.html', 'text/html; charset=utf-8'],
    ]) {
      const res = await filoHandler({ url });
      assert.equal(res.status, 200, url);
      assert.equal(res.headers.get('content-type'), tipo);
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), await readFile(join(__dirname, '..', '..', file)), url);
    }
    assert.equal(dallaRete, 0);
    assert.notEqual((await filoHandler({ url: 'filo://shared/non-esiste.js' })).status, 200);
    // Il tipo di un'immagine o di un carattere lo sa la rete di Electron: quei file passano ancora di là.
    const icona = await filoHandler({ url: 'filo://asset/icons/icon-16.png' });
    assert.equal(dallaRete, 1);
    assert.equal(icona.status, 200);
  } finally { electronMock.net.fetch = vera; }
});

// Per Electron codeCache vale solo su uno schema standard (#1091): il perché del privilegio sta accanto alla sua dichiarazione.
test('lo schema filo chiede la cache del codice V8, insieme a standard', () => {
  schemiRegistrati.length = 0;
  registerProtocolSchemes();
  const filo = schemiRegistrati.find((s) => s.scheme === 'filo');
  assert.ok(filo, 'lo schema filo non è registrato coi privilegi');
  assert.equal(filo.privileges.codeCache, true);
  assert.equal(filo.privileges.standard, true);
});

// #1414: le pagine dell'owner sono entrate in Gestione; il vecchio indirizzo, da qualunque strada arrivi, porta lì.
test('i vecchi indirizzi delle pagine dell\'owner rimandano alla loro sezione di Gestione', async () => {
  const casi = {
    'filo://admin-defaults/admin-defaults.html': 'filo://manage/manage.html#predefiniti',
    'filo://admin-defaults/': 'filo://manage/manage.html#predefiniti',
    'filo://ADMIN-DEFAULTS/Admin-Defaults.html?x=1': 'filo://manage/manage.html#predefiniti',
    'filo://credits/owner.html': 'filo://manage/manage.html#utenti',
    'filo://credits/OWNER.html#qualcosa': 'filo://manage/manage.html#utenti',
    // #1051: la vecchia posta dei feedback è tolta, e una scheda riaperta o un collegamento arrivano a Gestione.
    'filo://feedback/feedback.html': 'filo://manage/manage.html',
    'filo://feedback/': 'filo://manage/manage.html',
    'filo://feedback': 'filo://manage/manage.html',
  };
  for (const [da, a] of Object.entries(casi)) {
    const res = await filoHandler({ url: da });
    assert.equal(res.status, 302, `${da} non rimanda`);
    assert.equal(res.headers.get('location'), a, `${da} rimanda nel posto sbagliato`);
  }
  // La pagina Crediti dell'utente resta dov'è, e così Gestione.
  for (const resta of ['filo://credits/credits.html', 'filo://manage/manage.html']) {
    assert.equal((await filoHandler({ url: resta })).status, 200, `${resta} non si apre più`);
  }
});

test('con gli indirizzi diretti la pagina tiene la sua CSP e chiede script e stili senza passare dal principale', async () => {
  const visti = [];
  const res = await filoHandler({ url: 'filo://newtab/' }, { diretti: true });
  // Oltre alla regola di sempre, solo l'impronta degli script che viaggiano nella pagina.
  const csp = res.headers.get('content-security-policy');
  const impronte = csp.match(/ 'sha256-[A-Za-z0-9+/]{43}='/g) || [];
  assert.equal(csp.replace(impronte.join(''), ''), FILO_PAGE_CSP);
  const html = await res.text();
  assert.equal(impronte.length, html.match(/<script data-dentro=/g).length);
  assert.doesNotMatch(html, /<script[^>]*src="(?!filo-file:)/, 'uno script passa ancora dal processo principale');
  assert.match(html, /src="filo-file:\/\/newtab\/dashboard\.js"/, 'un indirizzo relativo si risolve sulla pagina');
  Diretti.riscrivi(await (await filoHandler({ url: 'filo://newtab/' })).text(), 'filo://newtab/', (f) => visti.push(f));
  assert.ok(visti.length > 50);
  for (const f of visti) assert.ok((await readFile(f)).length, f);
});

test('le cartelle in pausa, i giochi e le pagine non si servono dagli indirizzi diretti', () => {
  assert.deepEqual([...Diretti.FUORI].sort(), CARTELLE_IN_PAUSA.map((c) => basename(c.dir)).sort());
  for (const r of Diretti.rotte().values()) {
    for (const c of CARTELLE_IN_PAUSA) assert.ok(!c.dir.startsWith(r + sep) && c.dir !== r, `${r} arriva a ${c.dir}`);
  }
  const html = '<script src="redteam.js"></script><link rel="icon" href="filo://asset/x.png" /><script src="https://a.it/x.js"></script>';
  assert.equal(Diretti.riscrivi(html, 'filo://redteam/'), html);
  assert.match(Diretti.INTESTAZIONI['Content-Security-Policy'], /default-src 'none'.*frame-ancestors 'none'.*sandbox/);
});

test('le pagine di Filo: `Response` si carica prima di tutto il resto, o un avvio ogni tanto le dà tutte in errore', () => {
  const sorgente = readFileSync(new URL('../../src/main/main.js', import.meta.url), 'utf8');
  const carica = sorgente.indexOf("void new Response('')");
  assert.ok(carica > 0 && carica < sorgente.indexOf('require('), 'main.js deve usare `Response` prima della prima require');
});
