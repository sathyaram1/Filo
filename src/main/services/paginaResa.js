// La pagina come la vede l'utente (#757): aperta in una vista che nessuno vede e che non entra nella barra, coi banner
// dei cookie rifiutati dal preload delle schede (#754) e quello che resta sopra il contenuto tolto dal motore (#575).
// Non estrae testo (lo fa pageRead.js) e non usa i login dell'utente se lui non lo sceglie. Prove: tests/leggi-pagina-resa.spec.mjs.

'use strict';

const net = require('node:net');
const { isPrivateAddr } = require('./safe-fetch');

const PARTIZIONE = 'filo-letture';
const LATO = { width: 1280, height: 800 };
const TEMPO_CARICAMENTO_MS = 15000;
const TEMPO_PRONTA_MS = 4000;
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
async function sessionePer(E, url) {
  if ((await accessi()) === 'con') {
    try {
      const Cookies = require('./cookies');
      const s = await globalThis.SN_STORAGE.getSettings();
      const { partition } = Cookies.partitionForTab(url, {
        mode: Cookies.currentMode(false), incognito: false, trusted: Cookies.getTrustedSites(s),
      });
      return partition ? E.session.fromPartition(partition) : E.session.defaultSession;
    } catch (_) { return E.session.defaultSession; }
  }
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

// Il contenuto è pronto quando smette di crescere: una pagina costruita in JavaScript lo scrive dopo il caricamento.
async function pronta(wc, tetto) {
  const fine = Date.now() + tetto;
  let prima = -1;
  await pausa(300);
  while (Date.now() < fine && !wc.isDestroyed()) {
    let n = -1;
    try { n = await nelMondo(wc, `(document.readyState === 'complete' ? 1 : 0) + (document.body ? document.body.innerText.length * 2 : 0)`); } catch (_) {}
    if (n > 1 && n === prima) return;
    prima = n;
    await pausa(300);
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

async function apriELeggi(E, url) {
  const t0 = Date.now();
  let host = '';
  try { host = new URL(url).hostname; } catch (_) { return { nonResa: 'indirizzo' }; }
  const PR = require('./pageRead');
  try { await PR._dip.pubblico(host); } catch (_) { return { nonResa: 'rete-locale' }; }
  const ses = await sessionePer(E, url);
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
  try {
    try { view.setBounds({ x: 0, y: 0, ...LATO }); } catch (_) {}
    try { wc.setAudioMuted(true); } catch (_) {}
    try { wc.setWindowOpenHandler(() => ({ action: 'deny' })); } catch (_) {}
    // Una vista mai mostrata è grande 0×0: la pagina si impagina come in una finestra vera, se no tutto sembra nascosto.
    wc.on('dom-ready', () => {
      try {
        wc.enableDeviceEmulation({ screenPosition: 'desktop', screenSize: LATO, viewSize: LATO, viewPosition: { x: 0, y: 0 }, deviceScaleFactor: 0, scale: 1 });
      } catch (_) {}
    });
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
    await pronta(wc, TEMPO_PRONTA_MS);
    const Motore = require('./motorePagina');
    const sg = await Motore.sgombra(wc).catch(() => ({ cliccati: [], coperture: null }));
    if (sg.cliccati.length) await pronta(wc, 1500);
    const cop = sg.cliccati.length ? await Motore.coperture(wc).catch(() => sg.coperture) : sg.coperture;
    const letto = await PR.leggiDallaScheda(wc);
    if (!letto) return { ok: false, url: finale, errore: 'rete', dettaglio: 'la pagina non si è lasciata leggere' };
    return {
      ok: true, url: letto.url || finale, html: letto.html, tagliata: !!letto.tagliata, coperture: cop, cliccati: sg.cliccati, ms: Date.now() - t0,
    };
  } finally {
    try { wc.close({ waitForBeforeUnload: false }); } catch (_) { try { wc.destroy(); } catch (_) {} }
  }
}

/**
 * Apre `url` nascosta e ne prende il visibile serializzato. → { ok, url, html, tagliata, coperture, cliccati, ms },
 * { ok: false, errore, dettaglio|stato }, o { nonResa } quando la pagina va scaricata (fuori da Electron, PDF, rete locale).
 */
async function rendi(url) {
  const E = electron();
  if (!E) return { nonResa: 'senza-electron' };
  return turno(() => {
    let t;
    return Promise.race([
      apriELeggi(E, url),
      new Promise((ok) => { t = setTimeout(() => ok({ ok: false, url, errore: 'tempo', dettaglio: 'il sito non ha risposto in tempo' }), SCADENZA_MS); }),
    ]).finally(() => clearTimeout(t));
  });
}

module.exports = { rendi, PARTIZIONE, MAX_INSIEME, _stato: () => ({ attive, inCoda: coda.length }) };
