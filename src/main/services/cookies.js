// Cookie e consenso, lato main: GPC (non sulle pagine di accesso dei provider noti, senzaGpc), client hints,
// blocco dei tracker, partizione per sito, wipe mirato. Modalità in settings.security.cookies.mode: manual, default, privacy.
// GPC e blocchi arrivano a ogni sessione dal punto di nascita (sessioni.js); la proprietà GPC della pagina la mette il
// preambolo del preload (gpcPerPagina). Banner CMP in src/content/cookies.js; embed YouTube in youtubeNocookie.js.

'use strict';

const { session } = require('electron');
const Sessioni = require('./sessioni');
const Sito = require('../../shared/stessoSito');
const Google = require('../../shared/dominiGoogle');
const { completaClientHints, origineSicura, chiestiPer } = require('./clientHints');
const Yt = require('./youtubeNocookie');

const MODES = { MANUAL: 'manual', DEFAULT: 'default', PRIVACY: 'privacy' };

// Solo host DEDICATI al tracciamento: un dominio buono (google.com) blocca il sito intero.
// Bloccare la richiesta batte cancellare: lo script non si carica e il cookie non nasce.
const TRACKER_HOSTS = [
  'google-analytics.com',
  'analytics.google.com',
  'googletagmanager.com',
  'googletagservices.com',
  'googlesyndication.com',
  'googleadservices.com',
  'doubleclick.net',
  'adservice.google.com',
  'connect.facebook.net',
  'analytics.tiktok.com',
  'static.ads-twitter.com',
  'analytics.twitter.com',
  'px.ads.linkedin.com',
  'snap.licdn.com',
  'ct.pinterest.com',
  'hotjar.com',
  'mixpanel.com',
  'mxpnl.com',
  'segment.com',
  'segment.io',
  'amplitude.com',
  'fullstory.com',
  'mc.yandex.ru',
  'clarity.ms',
  'scorecardresearch.com',
  'quantserve.com',
  'quantcount.com',
  'adnxs.com',
  'criteo.com',
  'criteo.net',
  'taboola.com',
  'outbrain.com',
  'rubiconproject.com',
  'pubmatic.com',
  'casalemedia.com',
  'adsrvr.org',
];

function hostnameOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ''; }
}

function isTrackerHost(host) {
  if (!host) return false;
  host = String(host).toLowerCase().replace(/^\./, '');
  for (const d of TRACKER_HOSTS) {
    if (host === d || host.endsWith('.' + d)) return true;
  }
  return false;
}

function isTrackerUrl(url) {
  return isTrackerHost(hostnameOf(url));
}

function getMode(settings) {
  const m = settings && settings.security && settings.security.cookies && settings.security.cookies.mode;
  return m === MODES.MANUAL || m === MODES.PRIVACY ? m : MODES.DEFAULT;
}

// Siti "fidati" che in Privacy restano connessi (partizione isolata ma persistente), ognuno al suo sito: una voce
// scritta come mail.google.com o come indirizzo vale per google.com, da qualunque strada sia entrata (#876).
// Per retrocompatibilità accetta anche la vecchia chiave loginWhitelist.
function getTrustedSites(settings) {
  const c = settings && settings.security && settings.security.cookies;
  const list = (c && (c.trustedSites || c.loginWhitelist)) || [];
  return Array.isArray(list) ? Sito.sitiDelleVociIn(list) : [];
}

// Servizi (eTLD+1) dei contenuti incorporati a cui l'utente ha riattivato i cookie (#760).
function getEmbedSites(settings) {
  const c = settings && settings.security && settings.security.cookies;
  const list = (c && c.embedSites) || [];
  return Array.isArray(list) ? list.map((d) => String(d || '').toLowerCase()).filter(Boolean) : [];
}

// Siti (eTLD+1) dove l'utente ha chiesto di rivedere i banner dei cookie: lì Filo non rifiuta e non nasconde.
function getBannerSites(settings) {
  const c = settings && settings.security && settings.security.cookies;
  const list = (c && c.bannerSites) || [];
  return Array.isArray(list) ? list.map((d) => String(d || '').toLowerCase()).filter(Boolean) : [];
}

function isBannerSiteIn(sites, url) {
  if (!/^https?:/i.test(String(url || ''))) return false;
  return !!Sito.voceSalvata(url, sites);
}

function trustedSetOf(settings) {
  return new Set(getTrustedSites(settings).map((d) => String(d || '').toLowerCase()).filter(Boolean));
}

// Il sito dei cookie è quello di shared/stessoSito.js: un blog su wordpress.com resta con wordpress.com.
function registrableOf(url) {
  return Sito.sitoDi(url);
}

// Il nome dello spazio dei cookie di un sito, uguale in finestra normale e in incognito (#777): Google e YouTube in uno
// solo (#1123), e solo i caratteri ammessi nel nome di una partizione.
function spazioDelSito(reg) {
  return 'priv-' + String(Google.sitoDelContenitore(String(reg || '').toLowerCase())).replace(/[^a-z0-9.-]/gi, '_');
}
function baseDelSito(reg) {
  return 'filo-' + spazioDelSito(reg);
}

// I domini di Google sono un sito solo per la fiducia: ne basta uno nell'elenco (#1123).
function fidatoIn(sito, trusted) {
  if (Sito.voceSalvata(sito, trusted)) return true;
  return Google.diGoogle(sito) && Google.googleNellElenco(trusted);
}

function partitionForUrl(url, trusted) {
  const reg = registrableOf(url);
  if (!reg) return null;
  return partitionForSite(reg, fidatoIn(url, trusted instanceof Set ? trusted : null));
}

// 'persist:' → jar isolato per-sito ma persistente (resta connesso). È del sito anche quando la voce fidata è un
// suffisso (co.uk, gov.it): un jar per voce metterebbe tutti i siti sotto di lei insieme (#796).
// Senza prefisso → jar isolato ed effimero, buttato all'uscita dal sito (vedi «uscita dal sito»).
// Google e YouTube stanno in un jar solo: l'accesso fatto su uno vale sull'altro (#1123).
function partitionForSite(site, persistent) {
  const reg = String(site || '').toLowerCase();
  if (!reg) return null;
  const sito = Google.sitoDelContenitore(reg);
  const base = baseDelSito(sito);
  if (persistent) return 'persist:' + base;
  sitoDelJar.set(base, sito);
  const g = jarGen.get(base);
  return g && g.n ? `${base}~${g.n}` : base;
}

// I cookie di un jar ricopiati in un altro, così l'accesso segue il sito quando passa fra jar effimero e
// persistente («Resta connesso», #759). `sito`: da un jar che non è quello del sito si prendono solo i suoi.
async function copiaBarattolo(da, a, sito) {
  if (!da || !a || da === a || !da.cookies || !a.cookies) return 0;
  let tutti = [];
  try { tutti = await da.cookies.get({}); } catch (_) { return 0; }
  const suo = (c) => {
    const dom = String(c.domain || '').replace(/^\./, '').toLowerCase();
    return dom === sito || dom.endsWith('.' + sito);
  };
  let copiati = 0;
  await Promise.all(tutti.map(async (c) => {
    if (sito && !suo(c)) return;
    if (await copiaCookie(c, a)) copiati++;
  }));
  // Sul disco subito: un'uscita brusca subito dopo il sì non deve perdere l'accesso.
  try { await a.cookies.flushStore(); } catch (_) {}
  return copiati;
}

// La sessione ancora viva del jar effimero del sito (generazione in uso), senza crearla.
function sessioneEffimera(site) {
  return siteSessions.get(partitionForSite(site, false)) || null;
}

// Electron ammette un solo onBeforeSendHeaders per sessione: una seconda registrazione
// sostituisce la prima, quindi si registra una volta e si accende col flag nella mappa.

const gpcState = new WeakMap(); // session → { enabled }

// Le pagine di accesso dei provider noti (la lista dell'esenzione anti-fingerprint) non ricevono il GPC, né l'header
// né la proprietà (gpcPerPagina): con quel segnale Google respinge l'accesso in un profilo nuovo (#1616). Altrove resta.
function senzaGpc(href) {
  try {
    require('../../shared/authPopup');
    const A = globalThis.SN_AUTH_POPUP;
    return !!(A && A.isIdentityAuthSurface(String(href || '')));
  } catch (_) { return false; }
}

// Le risorse che la pagina di accesso carica da altri host (script, immagini) contano come la pagina: si guarda il frame
// che chiede. Non per una navigazione: lì il frame è ancora sulla pagina che si lascia, e conta solo la meta.
function urlDelFrame(details) {
  if (!details || details.resourceType === 'mainFrame' || details.resourceType === 'subFrame') return '';
  try { return (details.frame && details.frame.url) || ''; } catch (_) { return ''; }
}

// Le intestazioni della pagina costruita prima del clic (tabs/paginaPrecostruita.js): `fn(details, headers)` le aggiunge.
let intestazioniFn = null;
function aggiungiIntestazioni(fn) { intestazioniFn = typeof fn === 'function' ? fn : null; }

// Registra il listener se manca, SENZA toccare lo stato GPC.
function ensureHeaderHook(ses) {
  if (!ses || !ses.webRequest) return null;
  let state = gpcState.get(ses);
  if (!state) {
    state = { enabled: false };
    gpcState.set(ses, state);
    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const s = gpcState.get(ses);
      const headers = origineSicura(details.url)
        ? completaClientHints(details.requestHeaders, { chiesti: chiestiPer(ses, details) }) : { ...details.requestHeaders };
      if (s && s.enabled && !senzaGpc(details.url) && !senzaGpc(urlDelFrame(details))) headers['Sec-GPC'] = '1';
      Yt.provenienza(details, headers);
      if (intestazioniFn) { try { intestazioniFn(details, headers); } catch (_) {} }
      try { require('./primoClicDelFile').partita(ses, details, headers); } catch (_) {}
      callback({ requestHeaders: headers });
    });
  }
  return state;
}

function applyGpc(ses, enabled) {
  const state = ensureHeaderHook(ses);
  if (state) state.enabled = !!enabled;
}

// La proprietà del documento `href` dice quello che dice l'header che lo ha portato: mai una senza l'altro.
function gpcPerPagina(ses, href) {
  const s = ses && gpcState.get(ses);
  return !!(s && s.enabled) && !senzaGpc(href);
}

// ─── blocco tracker: cancella le richieste ai tracker noti ──────────────────
//
// Una sola registrazione onBeforeRequest per sessione (come per GPC). Quando
// attivo, ogni richiesta verso un host-tracker viene annullata: lo script non
// si carica, il cookie non viene creato, nessun dato parte.

const blockState = new WeakMap(); // session → { enabled, filtri }

// Host chiusi a prescindere dalla modalità: li accende solo la modalità test
// (src/main/test-servizi-chiusi.js), che per questo passa dallo stesso listener.
let hostChiusoFn = null;
function chiudiHost(fn) { hostChiusoFn = typeof fn === 'function' ? fn : null; }

// Chi guarda le richieste senza deciderne la sorte (il testo dell'utente ricevuto dal sito, #824; la pagina che parla
// ancora col suo sito dopo una finestrella d'accesso): `fn` alla partenza, `esito(details, riuscita)` alla fine.
const osservatori = [];
function osservaRichieste(fn, esito) {
  osservatori.push({ fn: typeof fn === 'function' ? fn : null, esito: typeof esito === 'function' ? esito : null });
}
function avvisaOsservatori(quale, ...args) {
  for (const o of osservatori) if (o[quale]) { try { o[quale](...args); } catch (_) {} }
}
// Richieste che l'utente ha fatto passare con «Apri comunque» (#590): senza, il sì
// sulla lista dei siti bloccati si ferma qui e la scheda finisce su una pagina d'errore.
let permessoFn = null;
function permettiRichieste(fn) { permessoFn = typeof fn === 'function' ? fn : null; }
// Chi decide se il riquadro di una pagina va fermato (riquadriBloccati.js): lo dice e mette il segnaposto.
let riquadroFermatoFn = null;
function fermaRiquadri(fn) { riquadroFermatoFn = typeof fn === 'function' ? fn : null; }
// Chi tiene ferma una richiesta finché non sa se va fermata: le pagine che Filo apre da sé per leggerle (paginaResa.js) e
// la finestra aperta vuota che va su un altro sito (tabs/schedeInGiudizio.js). `fn(details)` → null se non è affar suo,
// se no una promessa vera per fermarla. Viene prima di tutto il resto, anche nella sessione dell'utente.
const trattengono = new Set();
function trattieniRichieste(fn) { if (typeof fn === 'function') trattengono.add(fn); }
function chiTrattiene(details) {
  for (const fn of trattengono) {
    try { const f = fn(details); if (f) return f; } catch (_) {}
  }
  return null;
}

// Registra (se manca) l'unico listener onBeforeRequest della sessione. Tracker e
// ad-blocking restano spenti finché applyTrackerBlocking non accende i filtri.
function ensureRequestHook(ses) {
  if (!ses || !ses.webRequest) return null;
  let state = blockState.get(ses);
  if (state) return state;
  state = { enabled: false, filtri: false };
  blockState.set(ses, state);
  // UNICO choke point onBeforeRequest per sessione: Electron consente un solo
  // listener per evento per sessione (una seconda registrazione SOSTITUISCE la
  // prima), quindi il blocco tracker (curato) e il motore ad-blocking (liste)
  // devono convivere qui dentro. I due hanno gate indipendenti: il tracker è
  // legato alla modalità cookie (s.enabled), l'ad-blocking ha il suo toggle.
  ses.webRequest.onBeforeRequest((details, callback) => {
    const f = chiTrattiene(details);
    if (!f) { decidi(details, callback); return; }
    Promise.resolve(f).then((ferma) => (ferma ? callback({ cancel: true }) : decidi(details, callback)), () => callback({ cancel: true }));
  });
  function decidi(details, callback) {
    avvisaOsservatori('fn', details);
    if (hostChiusoFn && hostChiusoFn(details.url)) {
      callback({ cancel: true });
      return;
    }
    const s = blockState.get(ses);
    if (!s || !s.filtri || (permessoFn && permessoFn(details))) {
      callback({ cancel: false });
      return;
    }
    let ad = null;
    try { ad = require('./adblock'); } catch (_) {}
    // La pagina che l'utente apre non si ferma qui in silenzio: la decide il blocco dei siti, che avvisa con «Apri comunque» (#576).
    const pagina = details.resourceType === 'mainFrame';
    // La finestra di servizio segue i redirect fino in fondo, anche attraverso un host-tracker; le risorse no.
    const segue = pagina && Sessioni.eDiServizio(ses);
    const annuncio = !pagina && ad && ad.shouldBlock && ad.shouldBlock(details.url) && !ad.paginaInEccezione(details);
    if ((s.enabled && !segue && isTrackerUrl(details.url)) || annuncio) {
      callback({ cancel: true });
      if (ad) ad.chiudiInPagina(details);
      return;
    }
    // Un sito della lista dei bloccati non entra nemmeno dentro un riquadro di un'altra pagina (#1277.1).
    if (details.resourceType === 'subFrame' && riquadroFermatoFn && riquadroFermatoFn(details)) {
      callback({ cancel: true });
      return;
    }
    // Gli embed di YouTube partono già verso youtube-nocookie.com, una volta sola (#755): non in Manuale.
    const nocookie = Yt.deviazione(details, s.enabled);
    if (nocookie) {
      callback({ redirectURL: nocookie });
      return;
    }
    if (ad && ad.ricordaRichiesta) ad.ricordaRichiesta(details);
    callback({ cancel: false });
  }
  // Nessun altro ascolta la fine delle richieste: una seconda registrazione sostituirebbe questa.
  ses.webRequest.onCompleted((details) => {
    // La Referrer-Policy di un documento la pagina non la legge: la ricorda il main per chi scarica per lei (#1272).
    try { require('./perContoDellaScheda').ricordaPoliticaDocumento(details); } catch (_) {}
    // Da dove la pagina ha preso le sue risorse: cancellandola, la cache va via anche lì (#1810 r1).
    try { require('./cacheSiti').ricordaRichiesta(details); } catch (_) {}
    try { require('./primoClicDelFile').arrivata(ses, details); } catch (_) {}
    avvisaOsservatori('esito', details, true);
  });
  ses.webRequest.onErrorOccurred((details) => {
    try { require('./primoClicDelFile').arrivata(ses, details); } catch (_) {}
    avvisaOsservatori('esito', details, false);
  });
  return state;
}

function applyTrackerBlocking(ses, enabled) {
  const state = ensureRequestHook(ses);
  if (!state) return;
  state.filtri = true;
  state.enabled = !!enabled;
}

// Il documento del frame ha l'adattamento del canale coi lettori di YouTube (#755.1) se la sua sessione li devia.
function canaleYouTube(ses, frame) {
  const s = ses && blockState.get(ses);
  return Yt.segnaCanale(frame, !!(s && s.filtri && s.enabled));
}

// La sessione devia gli embed in rete: la riscrittura nella pagina, che arriva dopo la partenza, lì non serve.
function deviaInRete(ses) {
  const s = ses && blockState.get(ses);
  return !!(s && s.filtri);
}

const { registerFiloProtocolForSession } = require('../protocol');

const siteSessions = new Map(); // partition name → session

// Le protezioni le riceve alla nascita (proteggi), qualunque sia la strada che la crea.
function ensureSiteSession(partition) {
  let ses = siteSessions.get(partition);
  if (!ses) {
    ses = session.fromPartition(partition);
    try { registerFiloProtocolForSession(ses); } catch (_) {}
    siteSessions.set(partition, ses);
    if (!partition.startsWith('persist:')) seguiUscite(partition, ses);
    if (partition.replace(/^persist:/, '').split('~')[0] === baseDelSito(Google.SITO_GOOGLE)) {
      try { require('./accessoGoogle').osserva(ses, partition); } catch (_) {}
    }
  }
  return ses;
}

// ─── uscita dal sito (modalità privacy) ───────────────────────────────────
//
// Un jar effimero si butta quando nessun webContents lo usa più (schede di ogni finestra, popup) e nessuno
// scaricamento ci passa, dopo un margine: chiudere per sbaglio e riaprire subito non fa uscire dal sito (#756).
// Il margine lo sceglie l'utente (security.cookies.dimenticaDopoMin, #756.1); la manopola dei test lo scavalca.
const MARGINE_USCITA_MS = 5 * 60 * 1000;
let margineScelto = MARGINE_USCITA_MS;
let margineTest = null;
const margineUscita = () => (margineTest != null ? margineTest : margineScelto);
const jarGen = new Map();          // base → { n: generazione in uso, svuota: generazioni che si stanno svuotando }
const sitoDelJar = new Map();      // base → eTLD+1
const jarDellaSessione = new WeakMap();
const uscite = new Map();          // partizione → timer
const scaricamenti = new Map();    // partizione → Set<DownloadItem>
const seguiti = new Set();         // partizioni già seguite: un secondo giro raddoppierebbe i listener
const fidatiDaButtare = new Set(); // partizioni persist: di siti tolti dai fidati, in attesa che il sito si chiuda
let seguendo = false;

// Manopola dei test: senza argomento torna al margine scelto.
function impostaMargineUscita(ms) {
  margineTest = Number.isFinite(ms) && ms >= 0 ? ms : null;
}

function margineDalleImpostazioni(settings) {
  const c = settings && settings.security && settings.security.cookies;
  const C = globalThis.SN_CONST || (require('../../shared/constants'), globalThis.SN_CONST);
  margineScelto = C.minutiPrimaDiDimenticare(c || {}) * 60 * 1000;
}

function seguiUscite(partition, ses) {
  if (seguiti.has(partition)) return;
  seguiti.add(partition);
  jarDellaSessione.set(ses, partition);
  try {
    ses.on('will-download', (_e, item) => {
      let set = scaricamenti.get(partition);
      if (!set) scaricamenti.set(partition, (set = new Set()));
      set.add(item);
      item.on('updated', (_ev, state) => { if (state === 'interrupted') armaUscita(partition); });
      item.once('done', () => { set.delete(item); armaUscita(partition); });
    });
  } catch (_) {}
  if (seguendo) return;
  seguendo = true;
  require('electron').app.on('web-contents-created', (_e, wc) => {
    let p = null;
    try { p = jarDellaSessione.get(wc.session); } catch (_) {}
    if (p) wc.once('destroyed', () => armaUscita(p));
  });
}

// Un jar persistente si butta solo se il sito è stato tolto dai fidati: finché è fidato resta, è la sua eccezione.
function daButtare(partition) {
  return !partition.startsWith('persist:') || fidatiDaButtare.has(partition);
}

// Una scheda che legge un PDF di un sito nel lettore non ha la sua sessione, ma lo tiene aperto (#3490).
const spaziDeiPdf = new WeakMap(); // webContents → partizione
const spazioDelPdf = (wc) => spaziDeiPdf.get(wc) || null;
function tieneDaPdf(wc, partition) {
  if (!spaziDeiPdf.has(wc)) {
    if (!partition) return;
    wc.once('destroyed', () => armaUscita(spazioDelPdf(wc)));
  }
  const prima = spazioDelPdf(wc);
  spaziDeiPdf.set(wc, partition || null);
  if (prima && prima !== partition) armaUscita(prima);
}

function armaUscita(partition) {
  if (!partition || !daButtare(partition)) return;
  clearTimeout(uscite.get(partition));
  const t = setTimeout(() => { uscite.delete(partition); controllaUscita(partition); }, margineUscita());
  uscite.set(partition, t);
}

function inUso(partition, ses) {
  try {
    const { webContents } = require('electron');
    if (webContents.getAllWebContents().some((wc) => !wc.isDestroyed() && (wc.session === ses || spazioDelPdf(wc) === partition))) return true;
  } catch (_) { return true; }
  for (const item of scaricamenti.get(partition) || []) {
    try { if (item.getState() === 'progressing') return true; } catch (_) {}
  }
  return false;
}

// Un sito tolto dai fidati con le schede aperte le vede passare nel jar effimero (tabs/tabRestaConnesso.js): finché
// quelle restano, il sito è ancora aperto e il jar persistente aspetta, così rimetterlo fra i fidati non perde niente.
function sitoAperto(partition, ses) {
  if (inUso(partition, ses)) return true;
  if (!partition.startsWith('persist:')) return false;
  const site = sitoDelJar.get(partition);
  const effimera = site ? partitionForSite(site, false) : null;
  const eff = effimera && siteSessions.get(effimera);
  return !!eff && inUso(effimera, eff);
}

function controllaUscita(partition) {
  if (!daButtare(partition)) return;
  const ses = siteSessions.get(partition);
  if (ses && !sitoAperto(partition, ses)) buttaJar(partition, ses);
  if (partition.startsWith('persist:')) return;
  const site = sitoDelJar.get(partition.split('~')[0]);
  const persistente = site ? 'persist:' + baseDelSito(site) : null;
  if (persistente && fidatiDaButtare.has(persistente)) controllaUscita(persistente);
}

// Il sito non è più un'eccezione: quello che aveva salvato se ne va come per gli altri siti, ma mai mentre
// è aperto in una scheda (lo butterebbe fuori a metà sessione): lì aspetta che la chiuda, come un jar normale.
function dimenticaFidato(site, partition = 'persist:' + baseDelSito(site)) {
  let ses = siteSessions.get(partition);
  try { if (!ses) ses = session.fromPartition(partition); } catch (_) { return; }
  siteSessions.set(partition, ses);
  sitoDelJar.set(partition, site);
  fidatiDaButtare.add(partition);
  seguiUscite(partition, ses);
  // Le schede già aperte sono nate prima che seguissimo questo jar: la loro chiusura va agganciata adesso.
  try {
    for (const wc of require('electron').webContents.getAllWebContents()) {
      if (!wc.isDestroyed() && wc.session === ses) wc.once('destroyed', () => armaUscita(partition));
    }
  } catch (_) {}
  if (sitoAperto(partition, ses)) return;
  buttaJar(partition, ses);
}

// Un sito tolto dai fidati mentre la sua scheda era aperta, e Filo chiuso prima che la chiudesse, lascerebbe
// il suo jar sul disco per sempre: qui se ne vanno tutti quelli che non sono più fidati, da qualunque strada.
// I barattoli persistenti sul disco, per nome di cartella (filo-priv-<sito>); null se la cartella non si legge.
function jarSulDisco() {
  try {
    const fs = require('node:fs');
    const path = require('node:path');
    const dir = path.join(require('electron').app.getPath('userData'), 'Partitions');
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((v) => v.isDirectory() && v.name.startsWith('filo-priv-'))
      .map((v) => v.name);
  } catch (_) { return null; }
}

function spazzaFidatiOrfani(trusted) {
  const nomi = jarSulDisco();
  if (!nomi) return;
  for (const nome of nomi) {
    if (jarFidato(nome, trusted)) continue;
    const partition = 'persist:' + nome;
    if (fidatiDaButtare.has(partition) || inMigrazione.has(partition)) continue;
    const sito = nome.slice('filo-priv-'.length);
    if (Google.diGoogle(sito) && Google.googleNellElenco(trusted)) {
      inMigrazione.add(partition);
      portaNelJarDiGoogle(partition).finally(() => { inMigrazione.delete(partition); dimenticaFidato(sito, partition); });
      continue;
    }
    dimenticaFidato(sito, partition);
  }
}

// Chi era entrato su YouTube con YouTube fra i fidati resta dentro: i cookie del suo jar vanno in quello di Google.
const inMigrazione = new Set();
async function portaNelJarDiGoogle(partition) {
  let lista = [];
  try { lista = await session.fromPartition(partition).cookies.get({}); } catch (_) { return; }
  if (!lista.length) return;
  const dest = ensureSiteSession('persist:' + baseDelSito(Google.SITO_GOOGLE));
  let presenti = [];
  try { presenti = await dest.cookies.get({}); } catch (_) {}
  const chiavi = new Set(presenti.map((c) => `${c.domain}|${c.path}|${c.name}`));
  for (const c of lista) if (!chiavi.has(`${c.domain}|${c.path}|${c.name}`)) await copiaCookie(c, dest);
}

// Il jar persistente di un sito resta finché una voce fidata copre il sito (la sua, o un suffisso salvato prima).
function jarFidato(nome, trusted) {
  const sito = String(nome).replace(/^filo-priv-/, '');
  // Il jar di un dominio di Google che non è quello comune viene da prima di #1123: se ne va, i cookie passano là.
  if (Google.diGoogle(sito)) return sito === Google.SITO_GOOGLE && Google.googleNellElenco(trusted);
  return Boolean(Sito.voceSalvata(sito, trusted)) || [...trusted].some((d) => baseDelSito(d) === nome);
}

// Rimesso fra i fidati prima che il suo jar se ne andasse: resta dov'è, l'utente ha disdetto.
function tieniFidati(trusted) {
  for (const partition of [...fidatiDaButtare]) {
    if (!jarFidato(partition.replace(/^persist:/, ''), trusted)) continue;
    fidatiDaButtare.delete(partition);
    clearTimeout(uscite.get(partition));
    uscite.delete(partition);
  }
}

// Il sito riparte subito in un'altra generazione: chi lo riapre mentre il vecchio jar si svuota non perde i cookie a metà.
function buttaJar(partition, ses) {
  const [base, gen] = partition.split('~');
  const idx = Number(gen) || 0;
  let g = jarGen.get(base);
  if (!g) jarGen.set(base, (g = { n: 0, svuota: new Set() }));
  g.svuota.add(idx);
  if (g.n === idx) {
    let i = 0;
    while (g.svuota.has(i)) i++;
    g.n = i;
  }
  scaricamenti.delete(partition);
  fidatiDaButtare.delete(partition);
  const nuova = g.n ? `${base}~${g.n}` : base;
  passaRiquadri(ses, nuova).then(() => svuotaSessione(ses)).then(() => g.svuota.delete(idx));
  const site = sitoDelJar.get(base);
  try { if (site && jarWipe) jarWipe(site); } catch (_) {}
}

// Quello che un sito dimenticato perde, da ogni strada (uscita, «Dimentica adesso», incognito chiuso): i permessi dati
// in quella sessione, i dati, gli accessi, le connessioni aperte.
function svuotaSessione(ses) {
  try { require('./permessiPagine').dimenticaSessione(ses); } catch (_) {}
  try { require('./memoriaPagineLocali').dimentica(ses); } catch (_) {}
  const pulisci = (fn) => Promise.resolve().then(fn).catch(() => {});
  return Promise.all([
    pulisci(() => (typeof ses.clearData === 'function' ? ses.clearData() : Promise.all([ses.clearStorageData(), ses.clearCache()]))),
    pulisci(() => ses.clearAuthCache()),
    pulisci(() => typeof ses.closeAllConnections === 'function' && ses.closeAllConnections()),
  ]);
}

// Il jar effimero di un sito in Privacy (finestra normale o incognito): quello che «Dimentica questo sito adesso» butta.
// Un fidato no: per lui la strada è «Non tenere l'accesso».
function jarEffimero(partition) {
  const p = String(partition || '');
  if (jarIncognito.has(p)) return true;
  return !p.startsWith('persist:') && p.startsWith('filo-priv-') && siteSessions.has(p);
}

// «Dimentica questo sito adesso» (#756.1): il jar si butta subito, senza il margine, come all'uscita dal sito. Chi lo
// chiama riapre le schede del sito: in finestra normale nella generazione nuova, in incognito nel jar svuotato.
async function dimenticaJar(partition) {
  if (!jarEffimero(partition)) return false;
  const inc = jarIncognito.get(partition);
  if (inc) {
    await svuotaSessione(inc.ses);
    return true;
  }
  clearTimeout(uscite.get(partition));
  uscite.delete(partition);
  buttaJar(partition, siteSessions.get(partition));
  return true;
}

// I cookie dei servizi incorporati riattivati dall'utente (#760) passano dallo spazio del sito che se ne va a quello
// che lo sostituirà: sopravvivono all'uscita dal sito, ma restano suoi (mai quelli dello spazio del servizio stesso).
function cookieUrl(c) {
  return (c.secure ? 'https://' : 'http://') + String(c.domain || '').replace(/^\./, '') + (c.path || '/');
}
function delServizio(c, servizi) {
  const d = String(c.domain || '').replace(/^\./, '').toLowerCase();
  return servizi.some((s) => d === s || d.endsWith('.' + s));
}
async function passaRiquadri(ses, nuova) {
  const servizi = _cached.embedSites || [];
  if (!servizi.length) return;
  let lista = [];
  try { lista = (await ses.cookies.get({})).filter((c) => delServizio(c, servizi)); } catch (_) { return; }
  if (!lista.length) return;
  const dest = ensureSiteSession(nuova);
  for (const c of lista) await copiaCookie(c, dest);
}

// Lo stesso cookie in un altro jar: scadenza, dominio e attributi compresi. Uno già scaduto non si copia.
async function copiaCookie(c, dest) {
  if (c.expirationDate && c.expirationDate < Date.now() / 1000) return false;
  try {
    await dest.cookies.set({
      url: cookieUrl(c), name: c.name, value: c.value, path: c.path || '/', secure: !!c.secure, httpOnly: !!c.httpOnly,
      sameSite: c.sameSite, ...(c.expirationDate ? { expirationDate: c.expirationDate } : {}),
      ...(c.hostOnly ? {} : { domain: String(c.domain || '').replace(/^\./, '') }),
    });
    return true;
  } catch (_) { return false; }
}

let jarWipe = null;
function setJarWipeHandler(fn) { jarWipe = typeof fn === 'function' ? fn : null; }

// Decide quale partizione deve usare una WebContentsView per `url` nella
// modalità corrente. Ritorna:
//   - { partition: null }            → usa la sessione di default della finestra
//                                       (modalità manual/default, o pagine filo://,
//                                       o finestra incognito che ha già la sua).
//   - { partition: 'filo-priv-...' } → modalità privacy, sito effimero.
//   - { partition: 'persist:filo-priv-...' } → modalità privacy, sito fidato.
//   - { partition: '<finestra>-priv-...' } → incognito in privacy: un jar per sito, della sola finestra (#777).
// `finestra`: la partizione della finestra incognito, che senza Privacy tiene tutti i siti insieme.
function partitionForTab(url, { mode, incognito, trusted, finestra } = {}) {
  if (mode !== MODES.PRIVACY) return { partition: null };
  if (!url || /^filo:\/\//i.test(url)) return { partition: null };
  if (incognito) return { partition: partizioneIncognito(url, finestra) };
  const trustedSet = trusted instanceof Set ? trusted : new Set(
    (Array.isArray(trusted) ? trusted : []).map((d) => String(d || '').toLowerCase()),
  );
  const partition = partitionForUrl(url, trustedSet);
  if (!partition) return { partition: null };
  ensureSiteSession(partition);
  return { partition };
}

// In incognito l'elenco dei fidati non vale: il jar del sito è sempre effimero, e muore con la finestra (il nome
// della finestra è nuovo a ogni incognito). Mai i nomi delle finestre normali.
function partizioneIncognito(url, finestra) {
  const reg = registrableOf(url);
  if (!reg || !finestra || /^persist:/.test(finestra)) return null;
  const partition = `${finestra}-${spazioDelSito(reg)}`;
  nasceNellIncognito(partition, finestra);
  return partition;
}
// Una sessione che muore con la sua finestra incognito (chiudiIncognito): il jar di un sito, la memoria di una cartella.
function nasceNellIncognito(partition, finestra) {
  if (jarIncognito.has(partition)) return;
  const ses = Sessioni.diIncognito(() => session.fromPartition(partition), finestra);
  try { registerFiloProtocolForSession(ses); } catch (_) {}
  jarIncognito.set(partition, { ses, finestra });
}
const jarIncognito = new Map(); // partizione → { ses, finestra }

// Ultima modalità/siti fidati visti, così before-quit (sincrono) può lanciare il
// wipe senza dover rileggere lo storage in modo asincrono.
let _cached = { mode: MODES.DEFAULT, trustedSites: [], bannerSites: [], embedSites: [] };
let _configured = false;
// Impostazioni cambiate da una finestra incognito: valgono solo lì, il profilo normale non le vede (#754).
// null = l'incognito non ha cambiato niente e vede quelle del profilo normale.
let _incognito = null;

// GPC e blocco tracker seguono la modalità del profilo della sessione (in Manuale spenti); la pubblicità resta sul
// suo interruttore, come nella sessione di default.
function proteggi(ses) {
  const on = profile(Sessioni.eDiIncognito(ses)).mode !== MODES.MANUAL;
  applyGpc(ses, on);
  applyTrackerBlocking(ses, on);
}
Sessioni.allaNascita('cookie', proteggi);

// Chiamato all'avvio e a ogni UPDATE_SETTINGS: riallinea ogni sessione già nata, anche nelle finestre aperte.
function configureForMode() {
  for (const ses of Sessioni.nate()) proteggi(ses);
}

function inIncognito() {
  try { return !!require('../shim/storage').inIncognito(); } catch (_) { return false; }
}

function incognitoSessions() {
  try {
    const { BrowserWindow } = require('electron');
    const aperte = BrowserWindow.getAllWindows()
      .filter((w) => w._filoIncognito && w._filoTabs && w._filoTabs.partition)
      .map((w) => w._filoTabs.partition);
    const siti = [...jarIncognito.values()].filter((j) => aperte.includes(j.finestra)).map((j) => j.ses);
    return [...aperte.map((p) => session.fromPartition(p)), ...siti];
  } catch (_) { return []; }
}

// Le finestre incognito chiuse: i loro jar non li rivedrà nessuno, e la loro memoria se ne va adesso.
function chiudiIncognito(finestra) {
  for (const [p, j] of [...jarIncognito]) {
    if (j.finestra !== finestra) continue;
    jarIncognito.delete(p);
    svuotaSessione(j.ses);
  }
}

// Un sito che entra o esce dall'elenco coi banner dimentica la risposta data: se no il banner non torna
// (entra) o resta la scelta fatta a mano (esce). Vale per ogni strada: menu della scheda, Sicurezza, import.
// I cookie si tolgono qui; la memoria della pagina e cosa Filo sapeva del sito li toglie `listChange`.
function wipeChanged(prev, next, sessions, scope) {
  for (const site of new Set([...prev, ...next])) {
    if (prev.includes(site) === next.includes(site)) continue;
    const answer = answerOf(site);
    for (const ses of sessions) wipeConsentCookies(ses, site, answer.cookies).catch(() => {});
    try { if (listChange) listChange(site, answer, scope); } catch (_) {}
  }
}

let listChange = null;
function setListChangeHandler(fn) { listChange = typeof fn === 'function' ? fn : null; }

// Modalità o fidati cambiati: chi tiene dati per sito riguarda cosa resta sul disco (tabs/tabCookies.js,
// services/pagineDelicate.js). Sono più d'uno: ognuno si aggiunge.
const configChange = new Set();
function onConfigChange(fn) { if (typeof fn === 'function') configChange.add(fn); }

// Un sito entra o esce dai fidati, da qualunque strada (proposta, menu della scheda, chat, Sicurezza, import,
// annulla): chi tiene le schede (tabs/tabRestaConnesso.js) sposta l'accesso nel jar giusto. Il sito è quello del
// jar: Google e YouTube cambiano insieme (#1123).
let trustChange = null;
function setTrustChangeHandler(fn) { trustChange = typeof fn === 'function' ? fn : null; }
function fiduciaCambiata(prev, next) {
  if (!trustChange) return;
  const jarDi = (l) => {
    const out = new Set();
    for (const d of l) {
      const s = String(d || '').toLowerCase();
      if (s) out.add(Google.sitoDelContenitore(s));
    }
    return out;
  };
  const prima = jarDi(prev);
  const dopo = jarDi(next);
  for (const s of dopo) if (!prima.has(s)) { try { trustChange(s, true); } catch (_) {} }
  for (const s of prima) if (!dopo.has(s)) { try { trustChange(s, false); } catch (_) {} }
}

// `url` ha la sua eccezione «resta connesso», con le stesse regole che scelgono il jar.
function sitoFidato(url) {
  if (!/^https?:/i.test(String(url || ''))) return false;
  return fidatoIn(url, trustedSetOf({ security: { cookies: _cached } }));
}

// In Privacy un sito non fidato non tiene niente oltre la sessione, nemmeno quello che Filo sa di lui.
function keepsSiteData(site) {
  if (_cached.mode !== MODES.PRIVACY) return true;
  return fidatoIn(String(site || '').toLowerCase(), _cached.trustedSites);
}

// La sessione che avrebbe adesso una scheda nuova su `url`, nel profilo normale.
function sessioneDelleSchede(url) {
  if (_cached.mode !== MODES.PRIVACY) return session.defaultSession;
  const { partition } = partitionForTab(url, { mode: MODES.PRIVACY, trusted: _cached.trustedSites });
  return partition ? siteSessions.get(partition) || session.fromPartition(partition) : session.defaultSession;
}

// I nomi che il sito ha dato alla sua risposta, visti dopo il clic sul banner: li tiene tabs/tabCookies.js.
let answerLookup = null;
function setAnswerLookup(fn) { answerLookup = typeof fn === 'function' ? fn : null; }
function answerOf(site) {
  try { const a = answerLookup && answerLookup(site); if (a) return { cookies: a.cookies || [], storage: a.storage || [] }; } catch (_) {}
  return { cookies: [], storage: [] };
}

// Ritorna true se cambia qualcosa che le pagine devono sapere (modalità o siti coi banner).
function configureFromSettings(settings) {
  if (inIncognito()) {
    const prev = _incognito || _cached;
    _incognito = { mode: getMode(settings), bannerSites: getBannerSites(settings) };
    configureForMode();
    wipeChanged(prev.bannerSites, _incognito.bannerSites, incognitoSessions(), { normal: false, incognito: true });
    return prev.mode !== _incognito.mode || prev.bannerSites.join('\n') !== _incognito.bannerSites.join('\n');
  }
  const prev = _cached.bannerSites;
  const prevMode = _cached.mode;
  const prevTrustedList = _cached.trustedSites;
  const prevTrusted = prevTrustedList.join('\n');
  _cached = { mode: getMode(settings), trustedSites: getTrustedSites(settings), bannerSites: getBannerSites(settings), embedSites: getEmbedSites(settings) };
  margineDalleImpostazioni(settings);
  configureForMode(_cached.mode);
  const changed = prevMode !== _cached.mode || prev.join('\n') !== _cached.bannerSites.join('\n');
  if (_configured) {
    wipeChanged(prev, _cached.bannerSites, [session.defaultSession, ...siteSessions.values(), ...(_incognito ? [] : incognitoSessions())],
      { normal: true, incognito: !_incognito });
  }
  const trustedOra = _cached.trustedSites.join('\n');
  if (!_configured || prevTrusted !== trustedOra) {
    const prima = new Set(prevTrusted.split('\n').map((d) => d.toLowerCase()).filter(Boolean));
    const adesso = trustedSetOf(settings);
    if (_configured) {
      const via = new Set();
      for (const site of prima) {
        const s = Google.sitoDelContenitore(site);
        if (!adesso.has(site) && !jarFidato(baseDelSito(s), adesso)) via.add(s);
      }
      for (const s of via) dimenticaFidato(s);
      tieniFidati(adesso);
    }
    spazzaFidatiOrfani(adesso);
    if (_configured) fiduciaCambiata(prevTrustedList, _cached.trustedSites);
  }
  _configured = true;
  if (prevMode !== _cached.mode || prevTrusted !== trustedOra) {
    for (const fn of configChange) { try { fn(); } catch (_) {} }
  }
  return changed;
}

// Chiusa l'ultima finestra incognito: la prossima riparte dalle impostazioni del profilo normale.
function resetIncognito() { _incognito = null; configureForMode(); }

function profile(incognito) { return (incognito && _incognito) || _cached; }

function currentMode(incognito) { return profile(incognito).mode; }

function isBannerSite(url, incognito) { return isBannerSiteIn(profile(incognito).bannerSites, url); }

// Wipe usando l'ultima configurazione vista (per before-quit). Ritorna una
// promessa che si risolve quando i cookie dei tracker sono stati rimossi.
function wipeOnExit() {
  return wipeTrackerCookies({ security: { cookies: _cached } });
}

// In 'default' i cookie funzionali restano (login e scelte dell'utente): si ripuliscono solo
// quelli di dominio tracker. In privacy le sessioni sono effimere, in manual non si tocca.
async function wipeTrackerCookies(settings) {
  if (getMode(settings) !== MODES.DEFAULT) return { removed: 0, skipped: true };
  const ses = session.defaultSession;
  let cookies = [];
  try { cookies = await ses.cookies.get({}); } catch (_) { return { removed: 0 }; }
  let removed = 0;
  await Promise.all(cookies.map(async (c) => {
    const domain = String(c.domain || '').replace(/^\./, '').toLowerCase();
    if (!domain) return;
    if (!isTrackerHost(domain)) return;        // tieni i cookie funzionali
    const url = (c.secure ? 'https://' : 'http://') + domain + (c.path || '/');
    try { await ses.cookies.remove(url, c.name); removed++; } catch (_) {}
  }));
  return { removed };
}

// ─── «mostra il banner»: via la risposta che il sito si era segnato ──────────
//
// Un banner rifiutato non ricompare da solo: il sito ha scritto la scelta in un cookie. Si tolgono solo i
// cookie di consenso del sito (nomi dei CMP noti), mai login o carrello; lo stesso per la memoria della pagina.
const CONSENT_NAME = /(consent|euconsent|cookielaw|optanon|onetrust|didomi|cookiebot|cybot|^_sp_|sp_consent|cmp|cmapi|cmplz|borlabs|_iub_cs|iubenda|notice_(gdpr|pref|behavior)|usprivacy|gdpr|cookieyes|cky-|^uc_|usercentrics|osano|truste|tarteaucitron|klaro|axeptio|cookiefirst|termly|viewed_cookie_policy|cookie_?notice|cookie_?banner|cookies?_?accepted|cookie_?policy)/i;

function isConsentName(name) {
  return CONSENT_NAME.test(String(name || ''));
}

// `names`: i cookie che il sito ha scritto come risposta dopo il clic, qualunque nome abbiano.
async function wipeConsentCookies(ses, site, names) {
  if (!ses || !ses.cookies || !site) return 0;
  const extra = new Set(Array.isArray(names) ? names : []);
  let all = [];
  try { all = await ses.cookies.get({}); } catch (_) { return 0; }
  let removed = 0;
  await Promise.all(all.map(async (c) => {
    const domain = String(c.domain || '').replace(/^\./, '').toLowerCase();
    if (!(domain === site || domain.endsWith('.' + site))) return;
    if (!isConsentName(c.name) && !extra.has(c.name)) return;
    const url = (c.secure ? 'https://' : 'http://') + domain + (c.path || '/');
    try { await ses.cookies.remove(url, c.name); removed++; } catch (_) {}
  }));
  return removed;
}

// I barattoli dei siti: quelli di questo avvio, anche effimeri e ancora in memoria dopo l'ultima scheda, e quelli
// persistenti sul disco, che tengono cache e dati anche quando nessuna scheda li usa.
function sessioniDeiSiti() {
  const tutte = new Set(siteSessions.values());
  for (const nome of jarSulDisco() || []) { try { tutte.add(session.fromPartition('persist:' + nome)); } catch (_) {} }
  return [...tutte];
}

module.exports = {
  MODES,
  getMode,
  sessioniDeiSiti,
  getTrustedSites,
  getBannerSites,
  getEmbedSites,
  isBannerSiteIn,
  isBannerSite,
  currentMode,
  isConsentName,
  wipeConsentCookies,
  setListChangeHandler,
  onConfigChange,
  setTrustChangeHandler,
  sitoFidato,
  partitionForSite,
  copiaBarattolo,
  sessioneEffimera,
  setJarWipeHandler,
  impostaMargineUscita,
  keepsSiteData,
  setAnswerLookup,
  resetIncognito,
  registrableOf,
  isTrackerHost,
  isTrackerUrl,
  partitionForUrl,
  partitionForTab,
  ensureHeaderHook,
  aggiungiIntestazioni,
  applyGpc,
  senzaGpc,
  urlDelFrame,
  applyTrackerBlocking,
  canaleYouTube,
  deviaInRete,
  gpcPerPagina,
  chiudiIncognito,
  nasceNellIncognito,
  jarEffimero,
  tieneDaPdf,
  spazioDelPdf,
  dimenticaJar,
  ensureRequestHook,
  chiudiHost,
  osservaRichieste,
  permettiRichieste,
  fermaRiquadri,
  trattieniRichieste,
  ensureSiteSession,
  sessioneDelleSchede,
  copiaCookie,
  configureForMode,
  configureFromSettings,
  wipeTrackerCookies,
  wipeOnExit,
};
