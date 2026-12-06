// #753 — ogni sessione che Filo crea passa dal punto di nascita (src/main/services/sessioni.js) e riceve le protezioni
// registrate lì: GPC, tracker, pubblicità, gestore dei permessi. #777 — in incognito con Privacy massima ogni sito ha
// il suo jar, della sola finestra.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import Module, { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { sorgenteSchede } from '../helpers/sorgenteSchede.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Finto Electron: fromPartition emette session-created in modo sincrono e tiene in cache la sessione per nome, come
// quello vero; ogni sessione tiene gli ascolti di rete che le vengono dati.
function sessioneFinta(nome) {
  const s = { nome, ascolti: {}, protocol: { isProtocolHandled: () => true, handle() {} }, on() {}, cookies: { on() {}, get: async () => [] } };
  s.webRequest = new Proxy({}, { get: (_t, k) => (fn) => { s.ascolti[k] = fn; } });
  s.setPermissionRequestHandler = (fn) => { s.permessi = fn; };
  s.setPermissionCheckHandler = () => {};
  s.setDisplayMediaRequestHandler = () => {};
  s.clearData = async () => { s.pulita = true; };
  s.setProxy = async (c) => { s.regoleProxy = c.proxyRules; };
  s.clearAuthCache = async () => {};
  s.closeAllConnections = async () => {};
  return s;
}
function finto({ pronta = true } = {}) {
  const app = new EventEmitter();
  let risolvi;
  const ready = new Promise((r) => { risolvi = r; });
  app.isReady = () => pronta;
  app.whenReady = () => (pronta ? Promise.resolve() : ready);
  app.getPath = () => ROOT;
  const cache = new Map();
  const defaultSession = sessioneFinta('default');
  const fromPartition = (nome) => {
    if (cache.has(nome)) return cache.get(nome);
    const s = sessioneFinta(nome);
    cache.set(nome, s);
    app.emit('session-created', s);
    return s;
  };
  const diventaPronta = () => { pronta = true; risolvi(); };
  return { app, defaultSession, fromPartition, diventaPronta, session: { defaultSession, fromPartition } };
}

const { creaNascita } = require(join(ROOT, 'src', 'main', 'services', 'sessioni.js'));

test('ogni partizione creata riceve tutte le protezioni, una volta sola', () => {
  const e = finto();
  const n = creaNascita({ app: e.app, sessioneDefault: () => e.defaultSession });
  const visti = [];
  n.allaNascita('cookie', (s) => visti.push(`cookie:${s.nome}`));
  n.allaNascita('permessi', (s) => visti.push(`permessi:${s.nome}`));
  const incognito = e.fromPartition('filo-incognito-1');
  e.fromPartition('proxy:7');
  e.fromPartition('filo-priv-example.com');
  e.fromPartition('filo-incognito-1');
  e.app.emit('session-created', incognito);
  assert.deepEqual(visti.sort(), [
    'cookie:default', 'cookie:filo-incognito-1', 'cookie:filo-priv-example.com', 'cookie:proxy:7',
    'permessi:default', 'permessi:filo-incognito-1', 'permessi:filo-priv-example.com', 'permessi:proxy:7',
  ].sort());
  assert.equal(n.nate().length, 4);
});

test('una protezione registrata dopo arriva anche alle sessioni già nate', () => {
  const e = finto();
  const n = creaNascita({ app: e.app, sessioneDefault: () => e.defaultSession });
  n.installa();
  e.fromPartition('filo-incognito-2');
  const visti = [];
  n.allaNascita('tardiva', (s) => visti.push(s.nome));
  e.fromPartition('proxy:9');
  assert.deepEqual(visti, ['default', 'filo-incognito-2', 'proxy:9']);
});

test('la sessione di default passa dal punto di nascita anche se l\'app non è ancora pronta', async () => {
  const e = finto({ pronta: false });
  const n = creaNascita({ app: e.app, sessioneDefault: () => e.defaultSession });
  const visti = [];
  n.allaNascita('cookie', (s) => visti.push(s.nome));
  assert.deepEqual(visti, []);
  e.diventaPronta();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(visti, ['default']);
});

test('una protezione che fallisce non lascia scoperte le altre', () => {
  const e = finto();
  const n = creaNascita({ app: e.app, sessioneDefault: () => e.defaultSession });
  const visti = [];
  const errore = console.error;
  console.error = () => {};
  try {
    n.allaNascita('rotta', () => { throw new Error('boom'); });
    n.allaNascita('cookie', (s) => visti.push(s.nome));
    e.fromPartition('proxy:1');
  } finally { console.error = errore; }
  assert.deepEqual(visti, ['default', 'proxy:1']);
});

test('servizio e incognito: il marchio è già lì quando le protezioni la leggono, e non si cambia dopo', () => {
  const e = finto();
  const n = creaNascita({ app: e.app, sessioneDefault: () => e.defaultSession });
  const visti = [];
  const tipo = (s) => (n.eDiServizio(s) ? 'servizio' : n.eDiIncognito(s) ? 'incognito' : 'utente');
  n.allaNascita('cookie', (s) => visti.push(`${s.nome}:${tipo(s)}`));
  const detonazione = n.diServizio(() => e.fromPartition('filo-detonate-1'));
  const inc = n.diIncognito(() => e.fromPartition('filo-incognito-3'));
  e.fromPartition('proxy:2');
  assert.deepEqual(visti, ['default:utente', 'filo-detonate-1:servizio', 'filo-incognito-3:incognito', 'proxy:2:utente']);
  assert.equal(n.eNata(detonazione), true);
  assert.equal(n.eDiIncognito(inc), true);
  assert.equal(n.eDiServizio(n.diServizio(() => e.fromPartition('proxy:2'))), false);
  assert.equal(n.eDiIncognito(n.diIncognito(() => e.fromPartition('proxy:2'))), false);
});

// #1805.2 — il marchio porta la finestra incognito: il jar di un suo sito e il suo proxy sono suoi, non di nessun'altra.
test('il marchio dell\'incognito dice di quale finestra è la sessione, anche per una sessione diversa dalla sua', () => {
  const e = finto();
  const n = creaNascita({ app: e.app, sessioneDefault: () => e.defaultSession });
  const finestra = n.diIncognito(() => e.fromPartition('filo-incognito-9'), 'filo-incognito-9');
  const jar = n.diIncognito(() => e.fromPartition('filo-incognito-9-priv-a.example'), 'filo-incognito-9');
  const proxy = n.diIncognito(() => e.fromPartition('proxy:9'), 'filo-incognito-9');
  for (const s of [finestra, jar, proxy]) assert.equal(n.finestraIncognito(s), 'filo-incognito-9', s.nome);
  assert.equal(n.finestraIncognito(e.fromPartition('filo-priv-a.example')), '');
  assert.equal(n.finestraIncognito(e.defaultSession), '');
  assert.equal(n.finestraIncognito(n.diServizio(() => e.fromPartition('filo-detonate-9'))), '');
  assert.equal(n.finestraIncognito(null), '');
});

// ─── cookies.js vero, sul finto Electron ─────────────────────────────────

const E = finto();
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: E.app, session: E.session, protocol: { handle() {} }, net: {}, BrowserWindow: { getAllWindows: () => [] }, webContents: { getAllWebContents: () => [] } };
  return caricaOriginale.call(this, request, parent, isMain);
};
const Sessioni = require(join(ROOT, 'src', 'main', 'services', 'sessioni.js'));
Sessioni.installa();
const Cookies = require(join(ROOT, 'src', 'main', 'services', 'cookies.js'));

function gpc(ses, url = 'https://example.com/') {
  let h = null;
  ses.ascolti.onBeforeSendHeaders({ url, requestHeaders: {}, resourceType: 'mainFrame' }, (r) => { h = r.requestHeaders; });
  return h && h['Sec-GPC'] === '1';
}
function bloccato(ses, url = 'https://www.google-analytics.com/collect', resourceType = 'script') {
  let r = null;
  ses.ascolti.onBeforeRequest({ url, resourceType }, (x) => { r = x; });
  return !!(r && r.cancel);
}
const impostazioni = (mode) => ({ security: { cookies: { mode, trustedSites: [] } } });

test('incognito, proxy e jar per sito nascono con GPC e tracker bloccati; Manuale li spegne anche già aperti', () => {
  Cookies.configureFromSettings(impostazioni('default'));
  const inc = Sessioni.diIncognito(() => E.fromPartition('filo-incognito-u1'));
  const proxy = E.fromPartition('proxy:u1');
  for (const s of [E.defaultSession, inc, proxy]) {
    assert.equal(gpc(s), true, `${s.nome}: niente Sec-GPC`);
    assert.equal(bloccato(s), true, `${s.nome}: tracker non bloccato`);
    assert.equal(Cookies.gpcPerPagina(s, 'https://example.com/'), true, `${s.nome}: la proprietà non segue l'header`);
  }
  Cookies.configureFromSettings(impostazioni('manual'));
  for (const s of [E.defaultSession, inc, proxy]) {
    assert.equal(gpc(s), false, `${s.nome}: in Manuale il GPC resta`);
    assert.equal(bloccato(s), false, `${s.nome}: in Manuale il tracker resta bloccato`);
  }
  Cookies.configureFromSettings(impostazioni('default'));
  for (const s of [E.defaultSession, inc, proxy]) assert.equal(gpc(s), true, `${s.nome}: tornando ad Automatico il GPC non torna`);
});

test('l\'incognito segue le impostazioni cambiate da lui, il profilo normale le sue (#754)', () => {
  Cookies.configureFromSettings(impostazioni('default'));
  const inc = Sessioni.diIncognito(() => E.fromPartition('filo-incognito-u2'));
  const storage = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
  const prima = storage.inIncognito;
  storage.inIncognito = () => true;
  try { Cookies.configureFromSettings(impostazioni('manual')); } finally { storage.inIncognito = prima; }
  assert.equal(gpc(inc), false, 'l\'incognito in Manuale manda ancora il GPC');
  assert.equal(gpc(E.defaultSession), true, 'il Manuale dell\'incognito ha spento il profilo normale');
  Cookies.resetIncognito();
  assert.equal(gpc(inc), true);
});

test('la finestra nascosta dei link sospetti segue i redirect anche attraverso un tracker, le risorse no', () => {
  Cookies.configureFromSettings(impostazioni('default'));
  const det = Sessioni.diServizio(() => E.fromPartition('filo-detonate-u1-0'));
  assert.equal(gpc(det), true);
  assert.equal(bloccato(det, 'https://ad.doubleclick.net/clk?x=1', 'mainFrame'), false, 'la navigazione della finestra si ferma');
  assert.equal(bloccato(det, 'https://www.google-analytics.com/collect', 'script'), true, 'la risorsa del tracker passa');
  assert.equal(bloccato(E.defaultSession, 'https://ad.doubleclick.net/clk?x=1', 'mainFrame'), true);
});

test('#777: in incognito con Privacy massima ogni sito ha il suo jar, della sola finestra, sempre effimero', () => {
  const inc = (url, finestra, trusted = []) => Cookies.partitionForTab(url, { mode: 'privacy', incognito: true, finestra, trusted }).partition;
  const a = inc('https://a.example/x', 'filo-incognito-f1');
  const b = inc('https://www.b.example/', 'filo-incognito-f1');
  assert.ok(a && b && a !== b, 'A e B stanno nello stesso jar');
  assert.equal(inc('https://sub.a.example/', 'filo-incognito-f1'), a, 'lo stesso sito cambia jar');
  assert.notEqual(inc('https://a.example/', 'filo-incognito-f2'), a, 'due finestre incognito condividono il jar di A');
  const normale = Cookies.partitionForTab('https://a.example/', { mode: 'privacy', incognito: false, trusted: [] }).partition;
  assert.notEqual(a, normale, 'l\'incognito usa il jar della finestra normale');
  assert.ok(a.startsWith('filo-incognito-f1-priv-'), a);
  const fidato = inc('https://a.example/', 'filo-incognito-f1', ['a.example']);
  assert.equal(fidato, a, 'in incognito un fidato resta effimero');
  assert.ok(!/^persist:/.test(fidato));
  // I domini di Google stanno insieme come nelle finestre normali (#1123).
  assert.equal(inc('https://www.youtube.com/', 'filo-incognito-f1'), inc('https://mail.google.com/', 'filo-incognito-f1'));
  // Il nome dello spazio del sito è quello delle finestre normali, da una regola sola (#1805.2): chi cambia il
  // raggruppamento dei siti o i caratteri ammessi li cambia per tutte e due.
  for (const u of ['https://www.youtube.com/', 'https://a.example/', 'https://xn--bcher-kva.example/', 'http://127.0.0.1:8080/']) {
    const nor = Cookies.partitionForTab(u, { mode: 'privacy', incognito: false, trusted: [] }).partition.split('~')[0];
    assert.equal(inc(u, 'filo-incognito-f1'), `filo-incognito-f1-${nor.replace(/^filo-/, '')}`, u);
  }
  const cookiesJs = file('src/main/services/cookies.js');
  assert.equal((cookiesJs.match(/\[\^a-z0-9\.-\]/g) || []).length, 1, 'i caratteri ammessi nel nome del jar scritti due volte');
  assert.equal((cookiesJs.match(/sitoDelContenitore\(String\(reg/g) || []).length, 1);
  assert.doesNotMatch(cookiesJs.slice(cookiesJs.indexOf('function partizioneIncognito'), cookiesJs.indexOf('const jarIncognito')),
    /sitoDelContenitore|replace\(/, 'il nome del jar in incognito ripete la regola delle finestre normali');
  // La sessione del jar nasce marcata incognito, con la sua finestra: segue le impostazioni dell'incognito.
  assert.equal(Sessioni.eDiIncognito(E.fromPartition(a)), true);
  assert.equal(Sessioni.finestraIncognito(E.fromPartition(a)), 'filo-incognito-f1');
  // Fuori da Privacy l'incognito resta com'è: la finestra tiene tutti i siti.
  assert.equal(Cookies.partitionForTab('https://a.example/', { mode: 'default', incognito: true, finestra: 'filo-incognito-f1' }).partition, null);
  assert.equal(Cookies.partitionForTab('filo://newtab/', { mode: 'privacy', incognito: true, finestra: 'filo-incognito-f1' }).partition, null);
});

test('#758.2: un sito fidato scritto col sottodominio vale per tutto il suo sito, in Privacy e per i riquadri', () => {
  const voci = ['mail.google.com', 'web.whatsapp.com', 'https://outlook.live.com/mail/0/', 'HTTPS://Example.ORG/percorso?x=1', 'example.org'];
  assert.deepEqual(Cookies.getTrustedSites({ security: { cookies: { trustedSites: voci } } }),
    ['google.com', 'whatsapp.com', 'live.com', 'example.org']);
  const trusted = new Set(Cookies.getTrustedSites({ security: { cookies: { trustedSites: voci } } }));
  for (const u of ['https://www.whatsapp.com/', 'https://login.live.com/', 'https://www.google.com/']) {
    assert.match(Cookies.partitionForTab(u, { mode: 'privacy', trusted }).partition, /^persist:filo-priv-/, `${u} non resta connesso`);
  }
  // I riquadri leggono la stessa riduzione (cookieIncorporati.configureFromSettings → getTrustedSites).
  const inc = readFileSync(join(ROOT, 'src', 'main', 'services', 'cookieIncorporati.js'), 'utf8');
  assert.match(inc, /fidati = new Sito\.ElencoSiti\(C\.getTrustedSites\(settings\)/);
});

// La scheda che si chiude, come la vede cookies.js: un webContents della sessione che viene distrutto.
function chiudiSchedaDi(ses) {
  const ascolti = {};
  const wc = { session: ses, once: (ev, fn) => { ascolti[ev] = fn; } };
  E.app.emit('web-contents-created', {}, wc);
  ascolti.destroyed();
}
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
const privacyCon = (dimenticaDopoMin) => ({ security: { cookies: { mode: 'privacy', trustedSites: [], dimenticaDopoMin } } });

test('#756.1: col margine «subito» il sito si dimentica appena non ha più schede, con «un\'ora» resta', async () => {
  Cookies.configureFromSettings(privacyCon(0));
  const p0 = Cookies.partitionForTab('https://subito.example/', { mode: 'privacy', trusted: [] }).partition;
  const ses = E.fromPartition(p0);
  chiudiSchedaDi(ses);
  await attendi(30);
  assert.equal(ses.pulita, true, 'la sessione non è stata buttata');
  assert.notEqual(Cookies.partitionForTab('https://subito.example/', { mode: 'privacy', trusted: [] }).partition, p0,
    'una scheda nuova ritrova il jar buttato');

  Cookies.configureFromSettings(privacyCon(60));
  const p1 = Cookies.partitionForTab('https://ora.example/', { mode: 'privacy', trusted: [] }).partition;
  const ses1 = E.fromPartition(p1);
  chiudiSchedaDi(ses1);
  await attendi(30);
  assert.notEqual(ses1.pulita, true, 'con un\'ora di margine il sito è stato dimenticato subito');
  assert.equal(Cookies.partitionForTab('https://ora.example/', { mode: 'privacy', trusted: [] }).partition, p1);
  // Il timer dell'ora terrebbe viva la prova: lo spegne la dimenticanza subito.
  await Cookies.dimenticaJar(p1);
  Cookies.configureFromSettings(privacyCon(5));
});

test('#756.1: «dimentica adesso» butta solo un jar effimero, mai quello di un fidato', async () => {
  Cookies.configureFromSettings(privacyCon(5));
  const p = Cookies.partitionForTab('https://via.example/', { mode: 'privacy', trusted: [] }).partition;
  assert.equal(Cookies.jarEffimero(p), true);
  E.fromPartition(p)._filoScelte = new Map([['http://via.example|media', true]]);
  assert.equal(await Cookies.dimenticaJar(p), true);
  assert.notEqual(Cookies.partitionForTab('https://via.example/', { mode: 'privacy', trusted: [] }).partition, p);
  const fid = Cookies.partitionForTab('https://fidato.example/', { mode: 'privacy', trusted: ['fidato.example'] }).partition;
  assert.equal(Cookies.jarEffimero(fid), false);
  assert.equal(await Cookies.dimenticaJar(fid), false);
  assert.equal(Cookies.jarEffimero(null), false);
  assert.equal(Cookies.jarEffimero('proxy:3'), false);
  const inc = Cookies.partitionForTab('https://via.example/', { mode: 'privacy', incognito: true, finestra: 'filo-incognito-d1' }).partition;
  assert.equal(Cookies.jarEffimero(inc), true);
  // Il permesso dato al sito in quella sessione se ne va come nella finestra normale (#1805.2).
  E.fromPartition(inc)._filoScelte = new Map([['http://via.example|media', true]]);
  assert.equal(await Cookies.dimenticaJar(inc), true);
  assert.equal(E.fromPartition(inc).pulita, true);
  assert.equal(E.fromPartition(inc)._filoScelte, undefined, 'in incognito il sito tiene il permesso dato prima di «Dimentica»');
  assert.equal(E.fromPartition(p)._filoScelte, undefined, 'nella finestra normale il sito tiene il permesso');
});

// ─── sentinelle sul codice ───────────────────────────────────────────────

function sorgenti(dir) {
  const out = [];
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) out.push(...sorgenti(p));
    else if (nome.endsWith('.js')) out.push(p);
  }
  return out;
}
const MAIN = sorgenti(join(ROOT, 'src', 'main')).map((p) => ({
  rel: relative(ROOT, p).split('\\').join('/'),
  testo: readFileSync(p, 'utf8'),
}));
const file = (rel) => MAIN.find((f) => f.rel === rel).testo;

test('GPC e blocchi si accendono solo dal punto di nascita, non da chi crea la sessione', () => {
  const fuori = MAIN.filter((f) => f.rel !== 'src/main/services/cookies.js'
    && /\b(applyGpc|applyTrackerBlocking|ensureHeaderHook|coverAdblock)\s*\(/.test(f.testo));
  assert.deepEqual(fuori.map((f) => f.rel), [],
    'accendere la protezione a mano su una sessione vuol dire che le altre possono nascere senza: registrala con Sessioni.allaNascita');
  const cookies = file('src/main/services/cookies.js');
  assert.match(cookies, /Sessioni\.allaNascita\('cookie', proteggi\)/);
  assert.match(cookies, /for \(const ses of Sessioni\.nate\(\)\) proteggi\(ses\)/, 'il cambio di modalità deve riallineare ogni sessione nata');
});

test('ogni gestore dei permessi si installa dal punto di nascita', () => {
  const chiamano = MAIN.filter((f) => /\b(installaPermessi|Permessi\.installa|negaTutto)\s*\(/.test(f.testo)).map((f) => f.rel).sort();
  assert.deepEqual(chiamano, ['src/main/services/permessiPagine.js', 'src/main/tabs.js']);
  assert.match(file('src/main/tabs.js'), /Sessioni\.allaNascita\('permessi', installaPermessi\)/);
  assert.equal((file('src/main/tabs.js').match(/installaPermessi\(/g) || []).length, 1, 'installaPermessi chiamato a mano su una sessione');
  assert.match(file('src/main/services/permessiPagine.js'), /Sessioni\.allaNascita\('permessi di servizio'/);
  // #2385: la sessione delle pagine nelle bolle nasce marcata, e il marchio è ciò che le nega tutto e salta i permessi normali.
  assert.match(file('src/main/pagineNelleBolle.js'), /diPagineBolle\(\(\) => session\.fromPartition\(/);
  assert.match(file('src/main/services/permessiPagine.js'), /eDiPagineBolle\(ses\)\) negaTutto\(ses\)/);
  assert.match(file('src/main/tabs.js'), /if \(Sessioni\.eDiServizio\(ses\) \|\| Sessioni\.eDiPagineBolle\(ses\)\) return;/);
});

test('ogni partizione di incognito nasce marcata, e solo il controllo profondo crea sessioni di servizio', () => {
  for (const f of MAIN) {
    if (!/fromPartition\(/.test(f.testo)) continue;
    for (const riga of f.testo.split('\n')) {
      if (/'filo-incognito-'|-priv-\$\{/.test(riga) && /fromPartition\(partition\)/.test(riga)) {
        assert.match(riga, /diIncognito\(/, `${f.rel}: partizione incognito senza marchio: ${riga.trim()}`);
      }
    }
  }
  // Col marchio va la finestra incognito a cui la sessione appartiene (#1805.2): chi la cerca la chiede a lui.
  assert.match(file('src/main/window.js'), /diIncognito\(\(\) => session\.fromPartition\(partition\), partition\)/);
  assert.match(file('src/main/services/cookies.js'), /diIncognito\(\(\) => session\.fromPartition\(partition\), finestra\)/);
  // Il proxy di una scheda nasce in proxyTab.instrada (il marchio lo prova il caso qui sotto): la scheda gli dà la finestra.
  assert.match(file('src/main/tabs/proxy.js'), /ProxyTab\.instrada\(partition, resolved, \{ scope: this\.incognito \? this\.partition : '' \}\)/,
    'il proxy di una finestra incognito segue il profilo normale');
  assert.doesNotMatch(file('src/main/tabs/proxy.js'), /fromPartition\(/, 'la sessione del proxy di una scheda si crea solo in proxyTab.instrada');
  const usano = MAIN.filter((f) => f.rel !== 'src/main/services/sessioni.js' && /diServizio\s*\(/.test(f.testo)).map((f) => f.rel);
  // paginaResa.js: le pagine che Filo apre per leggerle senza i login dell'utente (#757).
  assert.deepEqual(usano.sort(), ['src/main/services/paginaResa.js', 'src/main/services/safebrowse/sandbox.js'], 'una sessione di servizio è una scelta: va motivata e aggiunta qui');
});

test('la sessione che esce da un altro paese nasce della finestra incognito di chi la chiede, per una scheda e per un file rifatto', async () => {
  const ProxyTab = require(join(ROOT, 'src', 'main', 'services', 'proxyTab.js'));
  const { sessionePerRifare } = require(join(ROOT, 'src', 'main', 'services', 'uscitaRifacimento.js'));
  const resolved = { country: 'fr', tier: 'datacenter', proxyRules: 'http://p.test:1' };
  const rifai = async (scope) => (await sessionePerRifare({ url: 'https://sito.test/f.pdf', scope, scelta: async () => ({ resolved }) })).ses;
  const finestra = 'filo-incognito-p1';
  for (const [strada, crea] of [
    ['scheda', (scope) => ProxyTab.instrada(`proxy:p1${scope}`, resolved, { scope })],
    ['file rifatto', rifai],
  ]) {
    const inc = await crea(finestra);
    assert.equal(Sessioni.finestraIncognito(inc), finestra, `${strada}: senza il marchio dell'incognito`);
    assert.equal(inc.regoleProxy, 'http://p.test:1', strada);
    const normale = await crea('');
    assert.notEqual(normale, inc, strada);
    assert.equal(Sessioni.eDiIncognito(normale), false, `${strada}: una finestra normale marcata incognito`);
  }
});

test('il punto di nascita è installato prima di ogni sessione, e GPC non torna al dom-ready', () => {
  const main = file('src/main/main.js');
  const installa = main.indexOf("require('./services/sessioni').installa()");
  assert.ok(installa > 0, 'main.js non installa il punto di nascita');
  assert.ok(installa < main.indexOf('app.whenReady()'), 'il punto di nascita va installato prima di whenReady');
  assert.doesNotMatch(sorgenteSchede(), /globalPrivacyControl/, 'GPC al dom-ready arriva tardi e solo nel frame principale');
  const preload = readFileSync(join(ROOT, 'src', 'preload', 'page-preload.js'), 'utf8');
  assert.match(preload, /buildGpcCorpo\(\)/, 'il preload non porta più GPC nel preambolo');
});
