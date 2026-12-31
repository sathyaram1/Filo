// La pagina come la vede l'utente (#757): aperta in una vista che nessuno vede e che non entra nella barra, coi banner
// dei cookie rifiutati dal preload delle schede (#754) e quello che resta sopra il contenuto tolto dal motore (#575).
// Non estrae testo (lo fa pageRead.js) e non usa i login dell'utente se lui non lo sceglie. Prove: tests/leggi-pagina-resa.spec.mjs.

'use strict';

const net = require('node:net');
const { isPrivateAddr } = require('./safe-fetch');

const PARTIZIONE = 'filo-letture';
const LATO = { width: 1280, height: 800 };
const TEMPO_CARICAMENTO_MS = 15000;
const TEMPO_PRONTA_MS = 6000;
const SCADENZA_MS = 45000;
// Più letture insieme non sommano le attese; oltre, ogni vista in più è memoria senza guadagno.
const MAX_INSIEME = 4;

let attive = 0;
const coda = [];
const sessioniGuardate = new WeakSet();

function electron() {
  let e = null;
  try { e = require('electron'); } catch (_) { return null; }
  return e && typeof e === 'object' && e.WebContentsView && e.session ? e : null;
}

const pausa = (ms) => new Promise((r) => { const t = setTimeout(r, ms); if (t && t.unref) t.unref(); });

async function turno(fn) {
  if (attive >= MAX_INSIEME) await new Promise((r) => coda.push(r));
  attive++;
  try { return await fn(); } finally {
    attive--;
    const dopo = coda.shift();
    if (dopo) dopo();
    else if (attive === 0) pulisciUsaEGetta();
  }
}

// Fra una lettura e l'altra la partizione si svuota: un banner accettato o un cookie di un sito non resta.
function pulisciUsaEGetta() {
  const E = electron();
  if (!E) return;
  try {
    const ses = E.session.fromPartition(PARTIZIONE, { cache: false });
    Promise.resolve(ses.clearStorageData()).catch(() => {});
    Promise.resolve(ses.clearCache()).catch(() => {});
  } catch (_) {}
}

async function accessi() {
  let s = null;
  try { s = await globalThis.SN_STORAGE.getSettings(); } catch (_) {}
  const C = globalThis.SN_CONST;
  return C && typeof C.accessiLettura === 'function' ? C.accessiLettura(s && s.letturaPagineAccessi) : 'senza';
}

// Senza accessi: una sessione di servizio in memoria (nega i permessi, nessuno risponde a una sua domanda). Con: quella
// in cui l'utente aprirebbe il sito in una scheda, coi suoi login.
async function sessioneDellUtente(E, url) {
  try {
    const Cookies = require('./cookies');
    const s = await globalThis.SN_STORAGE.getSettings();
    const { partition } = Cookies.partitionForTab(url, {
      mode: Cookies.currentMode(false), incognito: false, trusted: Cookies.getTrustedSites(s),
    });
    return partition ? E.session.fromPartition(partition) : E.session.defaultSession;
  } catch (_) { return E.session.defaultSession; }
}
async function sessionePer(E, url, senzaAccessi) {
  if (!senzaAccessi && (await accessi()) === 'con') return sessioneDellUtente(E, url);
  return require('./sessioni').diServizio(() => E.session.fromPartition(PARTIZIONE, { cache: false }));
}

function senzaScaricamenti(ses) {
  if (!ses || sessioniGuardate.has(ses) || typeof ses.on !== 'function') return;
  sessioniGuardate.add(ses);
  ses.on('will-download', (ev, _item, wc) => { if (wc && wc._filoLetturaResa) ev.preventDefault(); });
}

function hostLocale(u) {
  try {
    const h = new URL(u).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return h === 'localhost' || h.endsWith('.localhost') || (net.isIP(h) && isPrivateAddr(h)) ? h : '';
  } catch (_) { return ''; }
}

// Il codice della pagina gira: anche quello che chiede DOPO l'apertura (fetch, script, riquadri, websocket) passa dal
// controllo della rete locale che ha passato la pagina (#757 r3). Il suo host è già controllato; uno di casa, mai.
function richiestaDiCasa(details) {
  let wc = details.webContents || null;
  if (!wc && details.webContentsId) { try { wc = electron().webContents.fromId(details.webContentsId); } catch (_) {} }
  if (!wc || !wc._filoLetturaResa) return null;
  let u;
  try { u = new URL(details.url); } catch (_) { return null; }
  if (!/^(https?|wss?):$/.test(u.protocol) || u.hostname === wc._filoLetturaHost) return null;
  const visti = wc._filoHostVisti || (wc._filoHostVisti = new Map());
  if (!visti.has(u.hostname)) visti.set(u.hostname, require('./pageRead')._dip.pubblico(u.hostname).then(() => false, () => true));
  return visti.get(u.hostname);
}
let cancello = false;
function installaCancello() {
  if (cancello) return;
  cancello = true;
  try { require('./cookies').trattieniRichieste(richiestaDiCasa); } catch (_) {}
}

const ERRORI_CARICAMENTO = {
  '-105': ['dns', 'il sito non esiste o non risponde'],
  '-137': ['dns', 'il sito non esiste o non risponde'],
  '-7': ['tempo', 'il sito non ha risposto in tempo'],
  '-118': ['tempo', 'il sito non ha risposto in tempo'],
  '-310': ['redirect', 'troppi rimandi da una pagina all\'altra'],
};

function nelMondo(wc, codice) {
  return wc.executeJavaScriptInIsolatedWorld(1757, [{ code: codice }], false);
}

// Le richieste di dati della pagina ancora in volo, viste dal protocollo di DevTools: una pagina in JavaScript mostra
// l'intestazione subito e i dati quando l'API risponde (#757 r2). Una richiesta che dura oltre VOLO_MS (un ascolto
// lungo, una connessione che resta aperta) non si aspetta.
const VOLO_MS = 3000;
function osservaRete(wc) {
  const inVolo = new Map();
  let ultima = Date.now();
  try {
    if (!wc.debugger || wc.debugger.isAttached()) return null;
    wc.debugger.attach('1.3');
    wc.debugger.on('message', (_e, metodo, p) => {
      if (metodo === 'Network.requestWillBeSent' && /^(Fetch|XHR|Script|Document)$/.test(String(p && p.type))) {
        inVolo.set(p.requestId, Date.now());
        ultima = Date.now();
      } else if ((metodo === 'Network.loadingFinished' || metodo === 'Network.loadingFailed') && inVolo.delete(p && p.requestId)) {
        ultima = Date.now();
      }
    });
    Promise.resolve(wc.debugger.sendCommand('Network.enable')).catch(() => {});
  } catch (_) { return null; }
  return {
    ferma(ora) {
      for (const [id, t] of inVolo) if (ora - t > VOLO_MS) inVolo.delete(id);
      return inVolo.size === 0 && ora - ultima >= 300;
    },
  };
}

// Una pagina che dice di stare caricando: «Caricamento…» su una riga sua, uno scheletro, una rotella, aria-busy.
const CODICE_PRONTA = `(() => {
  const t = document.body ? document.body.innerText : '';
  const parole = /(^|\\n)[ \\t]*(caricamento( in corso)?|loading|attendere( prego)?|please wait|un momento)[ \\t.…]*(?=\\n|$)/i.test(t);
  let segni = false;
  try {
    for (const el of document.querySelectorAll('[aria-busy="true"], [class*="skeleton" i], [class*="spinner" i], [class*="shimmer" i]')) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.top > innerHeight * 2) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'visible' && parseFloat(cs.opacity) > 0.05) { segni = true; break; }
    }
  } catch (_) {}
  return { n: (document.readyState === 'complete' ? 1 : 0) + t.length * 2, attesa: parole || segni };
})()`;
// Quanto il testo deve restare fermo, a rete ferma e senza segni di attesa, perché la pagina si dica pronta.
const QUIETE_MS = 600;

// Il contenuto è pronto quando smette di crescere, la pagina non chiede più dati e non dice di stare caricando.
async function pronta(wc, tetto, rete = null) {
  const fine = Date.now() + tetto;
  let prima = -1;
  let fermaDa = Date.now();
  await pausa(200);
  while (Date.now() < fine && !wc.isDestroyed()) {
    let s = null;
    try { s = await nelMondo(wc, CODICE_PRONTA); } catch (_) {}
    const ora = Date.now();
    const n = s ? Number(s.n) : -1;
    if (n !== prima) { prima = n; fermaDa = ora; }
    if (n > 1 && !s.attesa && (!rete || rete.ferma(ora)) && ora - fermaDa >= QUIETE_MS) return;
    await pausa(250);
  }
}

function caricamento(wc, url, iniziale) {
  return new Promise((ok) => {
    const esito = { stato: 0, fallito: null, locale: false };
    let t = null;
    const fine = () => { clearTimeout(t); ok(esito); };
    t = setTimeout(() => { esito.lenta = true; fine(); }, TEMPO_CARICAMENTO_MS);
    // Un rimando verso la rete di casa si ferma qui; lo scaricamento, che ha la stessa regola, lo dirà col suo nome.
    const guarda = (ev, u) => {
      const h = hostLocale(u);
      if (h && h !== iniziale) { esito.locale = true; try { ev.preventDefault(); } catch (_) {} fine(); }
    };
    wc.on('will-redirect', guarda);
    wc.on('will-navigate', guarda);
    wc.on('did-navigate', (_e, _u, codice) => { esito.stato = Number(codice) || 0; });
    wc.on('did-fail-load', (_e, codice, descr, _u, principale) => {
      if (principale === false || codice === -3) return;
      esito.fallito = { codice, descr };
      fine();
    });
    wc.once('did-stop-loading', fine);
    Promise.resolve(wc.loadURL(url)).catch(() => {});
  });
}

// Una vista che nessuno vede: niente immagini, finestre, suoni, dialoghi né scaricamenti, e la rete di casa chiusa.
function vistaNascosta(E, ses, host) {
  installaCancello();
  senzaScaricamenti(ses);
  const view = new E.WebContentsView({
    webPreferences: {
      session: ses,
      preload: require('../preloadPacchetto').percorsoDelPreload(),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      nodeIntegrationInSubFrames: true,
      backgroundThrottling: false,
      images: false,
      disableDialogs: true,
      spellcheck: false,
      autoplayPolicy: 'document-user-activation-required',
    },
  });
  const wc = view.webContents;
  wc._filoLetturaResa = true;
  wc._filoLetturaHost = host;
  try { view.setBounds({ x: 0, y: 0, ...LATO }); } catch (_) {}
  try { wc.setAudioMuted(true); } catch (_) {}
  try { wc.setWindowOpenHandler(() => ({ action: 'deny' })); } catch (_) {}
  // Una vista mai mostrata è grande 0×0: la pagina si impagina come in una finestra vera, se no tutto sembra nascosto.
  wc.on('dom-ready', () => {
    try {
      wc.enableDeviceEmulation({ screenPosition: 'desktop', screenSize: LATO, viewSize: LATO, viewPosition: { x: 0, y: 0 }, deviceScaleFactor: 0, scale: 1 });
    } catch (_) {}
  });
  return view;
}
function chiudiVista(wc) {
  try { wc.close({ waitForBeforeUnload: false }); } catch (_) { try { wc.destroy(); } catch (_) {} }
}

async function apriELeggi(E, url, { lavoro = null, senzaAccessi = false } = {}) {
  const t0 = Date.now();
  let host = '';
  try { host = new URL(url).hostname; } catch (_) { return { nonResa: 'indirizzo' }; }
  const PR = require('./pageRead');
  try { await PR._dip.pubblico(host); } catch (_) { return { nonResa: 'rete-locale' }; }
  const view = vistaNascosta(E, await sessionePer(E, url, senzaAccessi), host);
  const wc = view.webContents;
  try {
    const rete = osservaRete(wc);
    const c = await caricamento(wc, url, hostLocale(url));
    if (c.locale) return { nonResa: 'rete-locale' };
    if (c.fallito) {
      const [errore, dettaglio] = ERRORI_CARICAMENTO[String(c.fallito.codice)] || ['rete', 'il sito non risponde'];
      return { ok: false, url, errore, dettaglio };
    }
    if (c.lenta) { try { wc.stop(); } catch (_) {} }
    const finale = wc.getURL() || url;
    try { await PR._dip.pubblico(new URL(finale).hostname); } catch (_) { return { nonResa: 'rete-locale' }; }
    if (c.stato >= 400) return { ok: false, url: finale, errore: 'http', stato: c.stato };
    let tipo = '';
    try { tipo = String(await nelMondo(wc, 'document.contentType') || ''); } catch (_) {}
    // Un PDF o un file senza pagina non si rende: lo legge lo scaricamento, col suo estrattore.
    if (tipo && !/html|xml|^text\//i.test(tipo)) return { nonResa: 'tipo' };
    await pronta(wc, TEMPO_PRONTA_MS, rete);
    const Motore = require('./motorePagina');
    const sg = await Motore.sgombra(wc).catch(() => ({ cliccati: [], coperture: null }));
    if (sg.cliccati.length) await pronta(wc, 2500, rete);
    if (lavoro) {
      // Un clic del lavoro non porta la copia su un'altra pagina: dove voleva andare lo sa il lavoro, che decide lui.
      const fermate = [];
      wc.on('will-navigate', (ev, u) => { try { ev.preventDefault(); } catch (_) {} fermate.push(String(u || (ev && ev.url) || '')); });
      return { ok: true, url: wc.getURL() || finale, esito: await lavoro({ wc, rete, nelMondo: (codice) => nelMondo(wc, codice), pausa, fermate }) };
    }
    const cop = sg.cliccati.length ? await Motore.coperture(wc).catch(() => sg.coperture) : sg.coperture;
    const letto = await PR.leggiDallaScheda(wc);
    if (!letto) return { ok: false, url: finale, errore: 'rete', dettaglio: 'la pagina non si è lasciata leggere' };
    return {
      ok: true, url: letto.url || finale, html: letto.html, tagliata: !!letto.tagliata, coperture: cop, cliccati: sg.cliccati, ms: Date.now() - t0,
    };
  } finally {
    chiudiVista(wc);
  }
}

/**
 * Apre `url` nascosta e ne prende il visibile serializzato. → { ok, url, html, tagliata, coperture, cliccati, ms },
 * { ok: false, errore, dettaglio|stato }, o { nonResa } quando la pagina va scaricata (fuori da Electron, PDF, rete locale).
 * `lavoro({ wc, rete, nelMondo, pausa, fermate })` (#3063) prende il posto della lettura sulla pagina pronta: { ok, url, esito }.
 */
async function rendi(url, { lavoro = null, senzaAccessi = false, scadenza = SCADENZA_MS } = {}) {
  const E = electron();
  if (!E) return { nonResa: 'senza-electron' };
  return turno(() => {
    let t;
    return Promise.race([
      apriELeggi(E, url, { lavoro, senzaAccessi }),
      new Promise((ok) => { t = setTimeout(() => ok({ ok: false, url, errore: 'tempo', dettaglio: 'il sito non ha risposto in tempo' }), scadenza); }),
    ]).finally(() => clearTimeout(t));
  });
}

module.exports = { rendi, accessi, sessioneDellUtente, vistaNascosta, chiudiVista, PARTIZIONE, MAX_INSIEME };
