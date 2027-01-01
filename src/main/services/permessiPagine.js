// Permessi delle pagine web (#591.1): quello che Chrome chiede lo decide l'utente nella cornice, quello che Chrome concede
// di fabbrica passa. Filo stesso (filo://, la cornice) resta com'era; Detta e Incolla non passano da qui (#586).
// Senza gestore Electron concede tutto: ogni sessione che mostra pagine web passa da `installa` o da `negaTutto`.

'use strict';

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Psl = require('./safebrowse/psl');
const { apreIlMenu, inputDelMenu: tastoDelMenu } = require('../tastoDelMouse');
const NomiPermessi = require('../../shared/nomiPermessi.js');
const { dentro } = require('./dentroCartella');
const nomiUscite = require('./nomiUscite');
const { primoDisegno } = require('./primoDisegno');

// Ciò che Chrome chiede all'utente: si chiede anche qui. Ogni nome che Electron può mandare sta in uno dei gruppi sotto,
// e la sentinella in tests/unit/permessiPagine.test.mjs lo confronta con quelli che Electron dichiara.
const TIPI = {
  media: 'media',
  'clipboard-read': 'appunti',
  'deprecated-sync-clipboard-read': 'appunti',
  geolocation: 'posizione',
  'geolocation-approximate': 'posizione',
  notifications: 'notifiche',
  'window-management': 'schermi',
  'idle-detection': 'presenza',
  // Chrome chiede anche il MIDI senza sysex; Electron 44 ne manda la richiesta come midiSysex, il controllo come midi.
  midi: 'strumenti',
  midiSysex: 'strumenti',
  'local-network-access': 'rete',
  'local-network': 'rete',
  'loopback-network': 'rete',
};
// File e cartelle (#1069): leggere quello che l'utente ha scelto nel selettore passa, la scelta è il consenso; scriverci
// si chiede. Da Electron 39 il controllo È lo stato del file (sì o no, mai «da chiedere»): la scrittura passa solo dopo
// un sì, la domanda la fa partire la pagina (chiediScrittura) e il salvataggio lo riconosce `salvataggio`.
const SECONDO_L_ACCESSO = { fileSystem: (d) => (d && d.fileAccessType === 'readable' ? null : 'file') };
// Il file scelto in «Salva con nome» Chromium lo crea o lo svuota prima di darlo alla pagina: vuoto e appena toccato.
const SALVATAGGIO_MS = 60_000;
// Ciò che Chrome concede di fabbrica passa senza domanda.
const INNOCUI = new Set([
  'fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'keyboardLock', 'mediaKeySystem',
  'storage-access', 'top-level-storage-access',
  'screen-wake-lock', 'background-sync', 'background-fetch', 'sensors', 'payment-handler', 'persistent-storage',
]);
// Fra quelli, ciò che Chromium dà solo col gesto: il clic che Filo dà da sé (il «Salta») non lo dà al sito (#1278).
const SOLO_COL_GESTO = new Set(['fullscreen', 'pointerLock', 'keyboardLock', 'clipboard-sanitized-write']);
// Ciò che Filo non sa dare è no, senza domanda: i dispositivi collegati vogliono una scelta (quale dispositivo) che Filo
// non ha (lo schermo si condivide da `chiediLoSchermo`, non da questo nome); realtà virtuale, NFC, stampa diretta e app web installate Filo non
// le ha; e quello che Chrome lascia solo alle app installate (schermo intero senza gesto, sincronia periodica) qui non c'è.
// L'uscita audio e i font del computer arrivano solo dal controllo, senza domanda: un sì darebbe a ogni sito i nomi delle
// uscite (che seguono il sì al microfono) e l'elenco dei font installati, un'impronta uguale in ogni sito (#1524).
const NON_DISPONIBILI = new Set([
  'display-capture', 'captured-surface-control', 'unknown', 'hid', 'serial', 'usb', 'smart-card', 'nfc', 'ar', 'vr',
  'hand-tracking', 'web-printing', 'web-app-installation', 'automatic-fullscreen', 'periodic-background-sync',
  'system-wake-lock', 'speaker-selection', 'local-fonts',
]);
// Il controllo dice sì solo dopo un sì vero: la lettura sincrona degli appunti non sa chiedere, le notifiche Electron le
// mostra a chi il controllo dà per concesse, chi sa che sei al computer lo saprebbe senza domanda, e un file o una
// cartella con il controllo a sì si scrivono senza domanda.
const CONTROLLO_SOLO_COL_SI = new Set(['deprecated-sync-clipboard-read', 'notifications', 'idle-detection', 'fileSystem']);
const SOLO_CONTROLLO = new Set(['deprecated-sync-clipboard-read']);
// Notifiche: si chiedono solo subito dopo un gesto dell'utente sulla pagina.
const DOPO_UN_GESTO = new Set(['notifications']);
const GESTO_MS = 5000;
const GESTI = new Set(['mouseDown', 'mouseUp', 'rawKeyDown', 'keyDown', 'char', 'touchStart', 'touchEnd', 'gestureTap']);
// Come in Chrome una finestra la apre l'inizio di un gesto: il rilascio dello stesso clic o il carattere dello stesso
// tasto non ne aprono un'altra (#737.1 giro 2). Due ascolti dello stesso input, a pochi ms, sono un gesto solo.
const AVVII_DI_UN_GESTO = new Set(['mouseDown', 'rawKeyDown', 'keyDown', 'touchEnd']);
const STESSO_GESTO_MS = 50;
// Il clic che Filo dà da sé a una pagina (il «Salta» delle pubblicità) non è un gesto di nessuno: si riconosce dal punto
// dove cade, entro questo tempo (il riquadro lo può riferire dopo). Il clic dell'utente altrove intanto conta (#1727.1).
const CLIC_DI_FILO_MS = 1500;
const CLIC_DI_FILO_PX = 3;
const APERTURA_SCELTA_MS = 2000;
const TASTI_SENZA_GESTO = new Set(['Escape', 'Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'OS', 'Super', 'Hyper', 'CapsLock', 'NumLock', 'ScrollLock', 'Fn', 'FnLock', 'Symbol', 'SymbolLock']);
// Solo le pagine di Filo sono Filo: ogni altro documento è una pagina web, anche un blob, un data: o un about:.
const DI_FILO = new Set(['filo:', 'devtools:']);
// Le risposte date nelle sessioni che restano su disco restano anche loro, come in Chrome; incognito e siti usa-e-getta no.
const CHIAVE_DISCO = 'sitePermissions';
const sceltePersistenti = new Map();
let disco = () => require('../shim/storage');

const inAttesa = new Map();

// Chi è un documento: Filo, o una pagina web con la sua origine. Un blob porta l'origine del sito che l'ha creato; una pagina
// web di cui l'origine non si legge ha origine null, e ciò che si chiede all'utente riceve no (#591, giro 20).
function classifica(url) {
  let u;
  try { u = new URL(String(url || '')); } catch (_) { return { origine: null }; }
  if (/^https?:$/.test(u.protocol)) return { origine: u.origin };
  if (u.protocol === 'blob:') return classifica(u.pathname);
  if (DI_FILO.has(u.protocol)) return { filo: true };
  return { origine: null };
}

function origineWeb(url) {
  return classifica(url).origine || null;
}

function urlDi(wc) {
  try { return wc && !wc.isDestroyed() ? wc.getURL() : ''; } catch (_) { return ''; }
}

// Chi chiede è la pagina in cima; un riquadro web dentro una pagina di Filo risponde per sé.
function origineDi(wc, altro) {
  const cima = urlDi(wc);
  const c = classifica(cima || altro);
  // La finestra vuota che il sito apre (window.open) è del sito: l'indirizzo non lo dice, l'origine del suo frame sì.
  if (!c.filo && !c.origine && (!cima || /^about:/i.test(cima))) {
    let ereditata = null;
    try { ereditata = origineWeb(wc.mainFrame.origin); } catch (_) {}
    if (ereditata) return { origine: ereditata };
  }
  if (!c.filo || !cima) return c;
  const r = classifica(altro);
  return r.origine ? r : c;
}

// Come in Chrome un riquadro di un altro sito non ha notifiche: non le chiede col nome del sito che lo ospita e non ne
// eredita il sì (#586).
const SOLO_DALLA_PAGINA = new Set(['notifications']);
function riquadroDiAltri(wc, details, altro) {
  const d = details || {};
  if (d.isMainFrame !== false) return false;
  return !comeLaPagina(wc, origineDelRiquadro(wc, d.requestingUrl, altro));
}

// Un riquadro vale come la pagina solo se ne ha l'origine (#1057.4): la regola sola per ciò che la pagina legge
// (ipc.js, `sitoDelRiquadro`) e per chi decide qui.
function comeLaPagina(wc, origine) {
  const o = origineWeb(origine);
  if (!o) return false;
  try { return o === origineWeb(wc.mainFrame ? wc.mainFrame.origin : urlDi(wc)); } catch (_) { return false; }
}

// L'origine vera di chi chiede: il controllo la porta (`altro`), la richiesta no. Un riquadro srcdoc ha l'origine di chi
// l'ha scritto e l'indirizzo non la dice: la dicono i frame con quell'indirizzo, se sono d'accordo (#1726.1).
function origineDelRiquadro(wc, url, altro) {
  if (altro) return String(altro);
  const u = String(url || '');
  const origini = new Set();
  try {
    for (const f of wc.mainFrame.framesInSubtree) if (f.parent && String(f.url || '') === u) origini.add(String(f.origin || 'null'));
  } catch (_) {}
  if (origini.size) return origini.size === 1 ? [...origini][0] : null;
  return origineWeb(u);
}

function tipoDi(permission, details) {
  if (Object.hasOwn(SECONDO_L_ACCESSO, permission)) return SECONDO_L_ACCESSO[permission](details);
  return Object.hasOwn(TIPI, permission) ? TIPI[permission] : null;
}

function senzaTipoPassa(permission) {
  return INNOCUI.has(permission) || Object.hasOwn(SECONDO_L_ACCESSO, permission);
}

// Una pagina senza origine web (un file del disco, un data:) non ha un sito a cui legare una risposta: ha solo ciò che
// Chrome concede senza chiedere (#3128).
function senzaOriginePassa(permission) {
  return INNOCUI.has(permission);
}

// Il nome della cartella o del file nella domanda: chi l'ha scelto per farlo leggere riconosce cosa sta per cambiare.
function oggettoDi(tipo, details) {
  if (tipo !== 'file') return undefined;
  const percorso = String((details && details.filePath) || '');
  return { nome: path.basename(percorso) || percorso, percorso, cartella: Boolean(details && details.isDirectory) };
}

// Il sì a modificare vale per la cartella o il file che la domanda nomina e per ciò che contiene, come in Chrome (#1069.2,
// decisione owner D-32): come si scrive la parte lo decide NomiPermessi. Le scelte vecchie per tutto il sito non valgono più.
function parteFile(percorso) {
  return NomiPermessi.parteFile(path.resolve(String(percorso)));
}
const diFile = (parte) => NomiPermessi.base(parte) === 'file';
const percorsoDi = NomiPermessi.percorso;

// I file su cui il sito ha appena chiesto di scrivere: la domanda nomina quello della maniglia che chiede (chiediScrittura).
const FILE_RECENTI = 16;
function segnaFile(ses, origine, details) {
  if (!details || !details.filePath) return;
  const tutti = (ses._filoUltimoFile ||= new Map());
  const ora = Date.now();
  const percorso = String(details.filePath);
  const lista = (tutti.get(origine) || []).filter((f) => ora - f.alle <= GESTO_MS && f.percorso !== percorso).slice(-(FILE_RECENTI - 1));
  lista.push({ percorso, cartella: Boolean(details.isDirectory), alle: ora });
  tutti.set(origine, lista);
}

// «Solo questa volta» (#586.1, decisione owner D102): il sì vale per la pagina aperta in questa scheda, non per le altre
// schede dello stesso sito né dopo un riavvio; una navigazione della pagina intera o la chiusura della scheda lo tolgono.
function unaVoltaHa(wc, origine, parte, ses = null) {
  // Il controllo di Chromium su file e cartelle arriva senza la scheda: vale il sì di una scheda la cui pagina è ancora
  // quella che l'ha avuto. Distinguere due schede dello stesso sito con la stessa cartella lì non si può.
  if (!wc && ses && ses._filoUnaVoltaSchede && diFile(parte)) {
    for (const w of ses._filoUnaVoltaSchede) if (unaVoltaHa(w, origine, parte)) return true;
    return false;
  }
  const tutte = wc && wc._filoUnaVolta;
  // Sui file senza clic il sì vale per il sito, come quello ricordato (sceltaScaricamenti): anche per un suo sottodominio.
  if (tutte && parte === SCARICAMENTI) {
    const sito = sitoDegliScaricamenti(origine);
    for (const [o, parti] of tutte) if (parti.has(SCARICAMENTI) && sitoDegliScaricamenti(o) === sito) return true;
    return false;
  }
  const s = tutte && tutte.get(origine);
  if (!s) return false;
  if (s.has(parte)) return true;
  if (!diFile(parte)) return false;
  const chiesto = percorsoDi(parte);
  for (const p of s) if (diFile(p) && dentro(percorsoDi(p), chiesto)) return true;
  return false;
}

function segnaUnaVolta(wc, origine, parti) {
  if (!wc || !origine) return;
  try { if (wc.isDestroyed()) return; } catch (_) { return; }
  // Vale finché la pagina resta: la toglie un documento nuovo arrivato davvero (anche il ricaricamento), non un
  // tentativo che Filo ferma o che diventa uno scaricamento (il clic su «Partecipa» a Zoom parte come navigazione).
  if (!wc._filoUnaVoltaSeguita) {
    wc._filoUnaVoltaSeguita = true;
    try { wc.on('did-navigate', () => { wc._filoUnaVolta = null; }); } catch (_) {}
    try {
      const ses = wc.session;
      (ses._filoUnaVoltaSchede ||= new Set()).add(wc);
      wc.once('destroyed', () => ses._filoUnaVoltaSchede.delete(wc));
    } catch (_) {}
  }
  if (!wc._filoUnaVolta) wc._filoUnaVolta = new Map();
  const s = wc._filoUnaVolta.get(origine) || new Set();
  for (const p of parti) s.add(p);
  wc._filoUnaVolta.set(origine, s);
}

// La risposta che vale per una parte: il «solo questa volta» della pagina, poi quella ricordata; per file e cartelle
// quella dell'oggetto più vicino che contiene ciò che si chiede.
function decisione(ses, wc, origine, parte) {
  if (unaVoltaHa(wc, origine, parte, ses)) return true;
  if (parte === SCARICAMENTI) return sceltaScaricamenti(ses, origine);
  const scelte = sceltePer(ses);
  if (!diFile(parte)) return scelte.get(`${origine}|${parte}`);
  const chiesto = percorsoDi(parte);
  const pre = `${origine}|`;
  let trovata;
  let lunga = -1;
  for (const [k, si] of scelte) {
    if (!k.startsWith(pre) || !diFile(k.slice(pre.length))) continue;
    const p = percorsoDi(k.slice(pre.length));
    if (p.length > lunga && dentro(p, chiesto)) { trovata = si; lunga = p.length; }
  }
  return trovata;
}

// Un file scelto per salvarci è scrivibile come in Chrome, anche dopo un no alla modifica dei file del sito.
function salvataggio(ses, origine, details) {
  if (!details || details.isDirectory || !details.filePath) return false;
  const chiave = `${origine}|${details.filePath}`;
  const salvati = (ses._filoSalvati ||= new Set());
  if (salvati.has(chiave)) return true;
  let st;
  try { st = fs.statSync(String(details.filePath)); } catch (_) { return false; }
  if (!st.isFile() || st.size !== 0 || Math.abs(Date.now() - st.mtimeMs) > SALVATAGGIO_MS) return false;
  salvati.add(chiave);
  return true;
}

function partiNote(details) {
  const d = details || {};
  const tipi = Array.isArray(d.mediaTypes) ? d.mediaTypes : (d.mediaType ? [d.mediaType] : []);
  return [...new Set(tipi.filter((t) => t === 'audio' || t === 'video'))];
}

function partiDi(tipo, details) {
  if (tipo === 'file') return [parteFile(details.filePath)];
  if (tipo !== 'media') return [tipo];
  const noti = partiNote(details);
  return noti.length ? noti : ['audio', 'video'];
}

function persistente(ses) {
  try { return Boolean(ses && typeof ses.isPersistent === 'function' && ses.isPersistent()); } catch (_) { return false; }
}

function sceltePer(ses) {
  if (persistente(ses)) return sceltePersistenti;
  if (!ses._filoScelte) ses._filoScelte = new Map();
  return ses._filoScelte;
}

// Le risposte su disco sono di tutte le finestre: anche tolte dalla pagina Sicurezza di un incognito vanno sul disco, non
// nella sua memoria (#591.6). Ogni cambio lo sanno le pagine di Filo aperte, da qualunque strada arrivi.
function salva() {
  try {
    const d = disco();
    const scrivi = () => d.set({ [CHIAVE_DISCO]: Object.fromEntries(sceltePersistenti) });
    Promise.resolve(typeof d.runNormale === 'function' ? d.runNormale(scrivi) : scrivi()).catch(() => {});
  } catch (_) {}
  try { annuncia(); } catch (_) {}
}
let annuncia = () => {
  const { MSG } = globalThis.SN_MSG || {};
  if (MSG && MSG.PERMESSI_SITI_CAMBIATI) require('./broadcast').broadcastToFiloPages({ type: MSG.PERMESSI_SITI_CAMBIATI });
};

// Va letta prima che si apra una scheda: il controllo è sincrono e una pagina ripristinata chiede subito.
async function carica() {
  try {
    const v = ((await disco().get(CHIAVE_DISCO)) || {})[CHIAVE_DISCO];
    if (!v || typeof v !== 'object') return;
    let vecchie = false;
    for (const [k, si] of Object.entries(v)) {
      if (typeof si !== 'boolean' || !k.includes('|')) continue;
      // Il sì o il no dato prima per tutte le cartelle del sito (#1069.2): il sito chiederà di nuovo, cartella per cartella.
      if (k.endsWith('|file')) { vecchie = true; continue; }
      sceltePersistenti.set(k, si);
    }
    if (vecchie) salva();
  } catch (_) {}
}


function segnaMenu(wc, frame) {
  let nodo = null; let origine = null;
  try { if (frame) { nodo = frame.frameTreeNodeId; origine = frame.origin; } } catch (_) {}
  wc._filoMenuAperto = { alle: Date.now(), nodo, origine };
}

// L'input l'ha dato l'utente: non un modificatore premuto da solo, non il clic che Filo dà da sé a una pagina (il
// «Salta» delle pubblicità). La usa anche chi segue dove l'utente lavora (confermeSopraPagina.js, #2647.1).
function inputDellUtente(wc, input) {
  const type = String((input && input.type) || '');
  if (/key|char/i.test(type)) return !TASTI_SENZA_GESTO.has(String(input.key || ''));
  return !delClicDiFilo(wc, input);
}

// Come in Chromium un modificatore da solo o una combinazione che il browser si tiene non attivano la pagina (#737.1).
function tastoPerLaPagina(input) {
  const key = String((input && input.key) || '');
  if (!key) return true;
  if (TASTI_SENZA_GESTO.has(key)) return false;
  const T = globalThis.SN_TASTI;
  try { return !(T && T.tastiRiservati().some((a) => T.combacia(input, a))); } catch (_) { return true; }
}

// Il gesto conta per il documento su cui è stato fatto: il clic che porta altrove non vale per la pagina d'arrivo.
function seguiGesti(wc) {
  if (!wc || wc._filoGestiSeguiti) return;
  wc._filoGestiSeguiti = true;
  try {
    wc.on('input-event', (_e, input) => {
      const type = (input && input.type) || '';
      segnaTastoGiu(wc, input);
      if (!GESTI.has(type) || !inputDellUtente(wc, input) || !tastoPerLaPagina(input)) return;
      contaInput(wc, { type, menu: tastoDelMenu(input) });
    });
    // Un riquadro di un altro sito non passa da `input-event`: lì il tasto destro e i tasti premuti arrivano da qui.
    // Il menu tiene anche il riquadro dove l'utente l'ha aperto: un evento finto della pagina non arriva qui (#589.4).
    // Lo manda il documento che ha ricevuto il clic: è anche la sua ricevuta.
    wc.on('context-menu', (_e, params) => {
      if (clicPrimaDelDisegno(wc)) return;
      ricevutaDellaPagina(wc, params && params.frame);
      wc._filoGestoAlle = Date.now();
      segnaMenu(wc, params && params.frame);
    });
    // Un tasto che Filo tiene per sé (una scorciatoia) o premuto sull'avviso del sito non è arrivato alla pagina (#737.1):
    // chi lo ferma lo fa negli altri ascolti, quindi si guarda dopo che sono passati tutti.
    wc.on('before-input-event', (e, input) => {
      if (!input || input.type !== 'keyDown' || !tastoPerLaPagina(input) || (e && e.daAvvisoSito)) return;
      queueMicrotask(() => {
        if (!(e && e.defaultPrevented)) contaInput(wc, { type: 'keyDown', tasto: true });
      });
    });
    wc.on('did-start-navigation', (e, url, isInPlace, isMainFrame) => {
      const principale = e && typeof e.isMainFrame === 'boolean' ? e.isMainFrame : isMainFrame;
      const stessa = e && typeof e.isSameDocument === 'boolean' ? e.isSameDocument : isInPlace;
      if (!principale || stessa) return;
      // Un invito non si carica mai (#664): la pagina resta, e il gesto che l'ha chiesto deve arrivare a chi lo porta dentro.
      if (globalThis.SN_WALLET?.isInviteDeepLink?.((e && e.url) || url)) return;
      // Il clic che fa partire la navigazione vale ancora per dove la portano will-navigate e i redirect (un «scrivici»
      // che finisce in mailto:): qui arriva prima di loro. In una scheda nuova vale il clic che l'ha aperta (ereditaGesto).
      const ereditato = wc._filoGestoEreditatoAlle && Date.now() - wc._filoGestoEreditatoAlle < GESTO_MS ? wc._filoGestoEreditatoAlle : 0;
      const t = gestoSullaScheda(wc) || ereditato;
      wc._filoGestoNavigazione = t && t > (wc._filoGestoUsatoAlle || 0) ? t : 0;
      // Il clic che ha fatto partire la navigazione vale per i suoi rinvii, non per la pagina d'arrivo (#664 giro 2).
      wc._filoNavDaGesto = gestoRecente(wc) || Boolean(ereditato);
      gestiDellaPaginaNuova(wc);
    });
    // Mentre la pagina d'arrivo carica a schermo resta quella di prima: un clic dato lì (il secondo di un doppio clic) è
    // suo, e il conto riparte quando la nuova arriva davvero (#1822.2). Quello ereditato dalla scheda resta alla catena.
    wc.on('did-navigate', () => {
      wc._filoNavDaGesto = false;
      gestiDellaPaginaNuova(wc, { ereditato: wc._filoGestoEreditatoAlle && wc._filoGestoAlle === wc._filoGestoEreditatoAlle });
      inAttesaDellaRicevuta(wc);
    });
    wc.on('did-fail-load', (_e, _c, _d, _u, principale) => { if (principale !== false) wc._filoNavDaGesto = false; });
  } catch (_) {}
}

function contaInput(wc, { type, menu = false, tasto = false }, alle = Date.now()) {
  if (wc._filoSenzaRicevuta) {
    wc._filoInputSospesi = [...(wc._filoInputSospesi || []), { type, menu, tasto, alle }].slice(-8);
    return;
  }
  const avvio = tasto || AVVII_DI_UN_GESTO.has(type);
  if (avvio) wc._filoGestoDiFilo = false;
  else if (wc._filoGestoDiFilo) return;
  wc._filoGestoAlle = Math.max(wc._filoGestoAlle || 0, alle);
  // Il conto dei download senza clic (#2294) vuole l'ultimo gesto anche dopo una navigazione, che azzera quello sopra.
  if (avvio) wc._filoGestoVeroAlle = Math.max(wc._filoGestoVeroAlle || 0, alle);
  // Un sito che annulla il `contextmenu` spegne il `context-menu` qui sopra, non il tasto destro vero (#589.4 giro 2).
  if (menu) segnaMenu(wc, wc.mainFrame);
}

// Finché il documento arrivato non disegna, il clic dell'utente è per quello di prima (il secondo di un doppio clic,
// #1822.3). Chromium lo scarta solo per qualche decimo di secondo, poi lo dà al documento ancora vuoto (#3423.1): il main
// lo conta quando il preload dice di averlo ricevuto e se la scheda mostrava già qualcosa (primoDisegno.js). Una pagina che
// non lo dice, o che resta vuota, smette di aspettare quando Chromium la mostra comunque.
// La ricevuta la manda solo il preload dei siti: le pagine di Filo (filo://, vista ricreata al confine) non aspettano,
// o perderebbero i loro clic (#1822.3 giro 1).
const PAGINA_DI_PRIMA_TENUTA_MS = 4000;
const RICEVUTA_MS = 1000;
function inAttesaDellaRicevuta(wc) {
  const documento = (wc._filoDocumento || 0) + 1;
  wc._filoDocumento = documento;
  wc._filoClicSulVuoto = 0;
  wc._filoVuotaFinoA = 0;
  if (/^filo:/i.test(urlDi(wc))) { fineAttesa(wc); return; }
  const fine = Date.now() + PAGINA_DI_PRIMA_TENUTA_MS;
  wc._filoSenzaRicevuta = true;
  wc._filoVuotaFinoA = fine;
  wc._filoInputSospesi = [];
  const suo = () => wc._filoDocumento === documento;
  // Gli input tenuti restano: una pagina che si vede ma lavora ne dà la ricevuta quando finisce.
  const timer = setTimeout(() => { if (suo()) wc._filoSenzaRicevuta = false; }, PAGINA_DI_PRIMA_TENUTA_MS);
  timer.unref?.();
  primoDisegno(wc, () => suo() && Date.now() < fine && !wc.isDestroyed())
    .then((alle) => { if (alle && suo()) wc._filoVuotaFinoA = alle; }).catch(() => {});
}

function fineAttesa(wc) {
  wc._filoSenzaRicevuta = false;
  const sospesi = wc._filoInputSospesi || [];
  wc._filoInputSospesi = [];
  return sospesi;
}

// La ricevuta vale per il documento in vista: quella di un documento lasciato (una sua pagina dentro compresa) no.
// `da`: quanti ms fa è stato dato il gesto. Una pagina ferma sul suo codice lo riceve tardi, e il ritardo è suo.
function ricevutaDellaPagina(wc, frame, da = 0) {
  if (!wc || !(wc._filoSenzaRicevuta || (wc._filoInputSospesi || []).length) || !delDocumentoInVista(wc, frame)) return;
  const dato = Date.now() - da;
  for (const s of fineAttesa(wc)) if (dato - s.alle < RICEVUTA_MS) contaInput(wc, s, s.alle);
}

// Il clic dato (`da` ms fa) quando la scheda era ancora vuota non è del documento arrivato, anche se glielo consegnano
// dopo: mentre il sito lavora resta in fila. Fra i sospesi non deve restare, o la ricevuta del clic dopo lo conterebbe.
function clicSulVuoto(wc, da) {
  const ora = Date.now();
  const dato = ora - da;
  if (!wc || !(dato < (wc._filoVuotaFinoA || 0))) return false;
  wc._filoClicSulVuoto = ora;
  wc._filoInputSospesi = (wc._filoInputSospesi || []).filter((s) => s.alle > dato + STESSO_GESTO_MS);
  return true;
}

// L'ultimo input dato alla scheda è caduto su un documento ancora vuoto: quello che ne segue (il menu, il collegamento
// scelto) non l'ha chiesto l'utente a questa pagina.
function clicPrimaDelDisegno(wc) {
  const t = wc && wc._filoClicSulVuoto;
  return Boolean(t && (wc._filoSenzaRicevuta || Date.now() - t < RICEVUTA_MS));
}

// Il solo gesto avuto da questo documento è caduto su di lui ancora vuoto: per il motore è un'attivazione, per Filo no.
function soloSulVuoto(wc) {
  return Boolean(wc && wc._filoClicSulVuoto);
}

// Ciò che il motore concede al gesto e Filo nega. Lo schermo pieno negato qui resterebbe in sospeso, e la pagina non lo
// avrebbe più nemmeno col clic vero: dopo un clic sul vuoto passa, e la scheda lo spegne (tabs/eventi.js).
function gestoCheNonVale(wc, permission) {
  return SOLO_COL_GESTO.has(permission) && (attivazioneDiFilo(wc) || (permission !== 'fullscreen' && soloSulVuoto(wc)));
}

function delDocumentoInVista(wc, frame) {
  try {
    if (frame && frame.detached) return false;
    const top = frame && frame.top; const m = wc.mainFrame;
    if (!top || !m || top === m) return true;
    return top.processId === m.processId && top.routingId === m.routingId;
  } catch (_) { return false; }
}

// Il gesto resta alla pagina dove è nato, anche quello per Filo: quella d'arrivo non lo eredita, né col segno (#1822.1).
function gestiDellaPaginaNuova(wc, { ereditato = false } = {}) {
  if (!ereditato) wc._filoGestoAlle = 0;
  wc._filoGestoFinestraAlle = 0; wc._filoMenuAperto = null;
  wc._filoGestoUiAlle = 0; wc._filoGestoSuFiloAlle = 0; wc._filoScorciatoiaAlle = 0; wc._filoPaginaDal = Date.now();
  wc._filoVestitaDal = 0;
}

// Filo ha coperto la pagina arrivata col suo lettore video (#3491): da qui un clic è per lui anche prima della ricevuta, e
// alla pagina non dà niente. Senza, «Salva» premuto appena aperto un video non sarebbe un gesto di nessuno.
function vestitaDiFilo(wc) { if (wc) wc._filoVestitaDal = Date.now(); }
function inputSulVestito(wc) {
  const dal = wc._filoVestitaDal || 0;
  return dal ? Math.max(0, ...(wc._filoInputSospesi || []).map((s) => s.alle).filter((t) => t > dal)) : 0;
}

function gestoRecente(wc) {
  return gestoEntro(wc, GESTO_MS);
}

// Un avviso per gesto vero: il clic che fa rifiutare tre file ne dice uno, e la pagina da sola nessuno (#1318).
function gestoPerUnAvviso(wc) {
  const t = wc && wc._filoGestoAlle;
  if (!t || Date.now() - t >= GESTO_MS || (wc._filoAvvisoDopo || 0) >= t) return false;
  wc._filoAvvisoDopo = Date.now();
  return true;
}

// La scheda nata da un clic dell'utente (un collegamento, il menu di Filo) eredita quel gesto per tutta la catena che
// ne parte (il documento vuoto, i rinvii, quello da script), per l'invito e per la posta, finché scade o la posta lo
// spende: una regola sola (#664 giro 2, #737.10).
function ereditaGesto(wc) {
  if (!wc) return;
  wc._filoGestoAlle = wc._filoGestoEreditatoAlle = Date.now();
}

// Un clic o un tasto vero sulla pagina negli ultimi `ms`: il conto riparte a ogni navigazione della pagina intera.
function gestoEntro(wc, ms) {
  const t = wc && wc._filoGestoAlle;
  return Boolean(t && Date.now() - t < ms);
}

// Il gesto di chi chiede: un clic dentro il riquadro di un altro sito non passa da `input-event` e lo riferisce il
// preload di quel frame; vale per il riquadro toccato e i suoi antenati, come in Chromium (#586, il widget incorporato).
function gestoPer(wc, chiede) {
  if (gestoRecente(wc)) return true;
  const t = gestoSullaScheda(wc);
  if (!t || t <= (wc._filoGestoUsatoAlle || 0)) return false;
  const chi = origineWeb(chiede) || origineWeb(urlDi(wc));
  return Boolean(chi && wc._filoGestoOrigini && wc._filoGestoOrigini.has(chi));
}

// Il gesto per le finestre lo dice solo il preload del frame toccato, prima della pagina: il main vede
// l'input prima di sapere se è caduto sull'interfaccia di Filo, e una pagina che chiede di continuo passerebbe in
// mezzo (#737.1 giro 7). Un tasto che Filo si tiene non arriva al preload; uno riservato che ci arriva non conta.
// `punto`: dove è caduto il clic, nel frame che lo riferisce, col pulsante. Il gesto che apre il menu di Filo resta
// dell'utente ma non apre finestre alla pagina: la pubblicità aperta alla pressione portava via il menu (#3086).
// `da`: quanti ms fa è stato dato, che non è quando arriva.
// `su`: su cosa è caduto (preload/gesto-su.js), per giudicare la scheda che la pagina apre con questo gesto (#3254).
function gestoDellaPagina(wc, frame, tasto, punto = null, da = 0, su = null) {
  try {
    const daTastiera = Boolean(tasto && typeof tasto === 'object');
    if (clicSulVuoto(wc, da)) return false;
    if (wc) wc._filoClicSulVuoto = 0;
    // Il clic di Filo arriva al preload come quello del mouse; un tasto premuto intanto è dell'utente.
    ricevutaDellaPagina(wc, frame, da);
    if (!wc || (!daTastiera && delClicDiFilo(wc, punto)) || (daTastiera && !tastoPerLaPagina(tasto))) return false;
    const menu = apreIlMenu({ pulsante: punto ? punto.pulsante : null, ctrl: Boolean(punto && punto.ctrl), tasto: daTastiera ? tasto : null });
    if (!menu) {
      segnaGestoPerFinestra(wc, originiDelFrame(frame || wc.mainFrame, wc));
      const s = su && typeof su === 'object' ? su : {};
      wc._filoGestoSu = {
        tipo: String(s.tipo || '').slice(0, 20), testo: String(s.testo || '').slice(0, 200), tasto: daTastiera,
        riquadro: frame && frame.parent ? String(frame.url || '') : '', alle: Date.now(),
        indirizzo: String(s.indirizzo || '').slice(0, 4096),
      };
      require('./scrittoDallUtente').annota(wc, s.scritto, urlDi(wc));
    }
    return true;
  } catch (_) { return false; }
}

function gestoSu(wc) {
  const g = wc && wc._filoGestoSu;
  return g && Date.now() - g.alle < GESTO_MS ? g : null;
}

// Come in Chromium il gesto attiva il frame che l'ha ricevuto e i suoi antenati, non i riquadri di altri siti che
// contiene: il clic sull'articolo non vale per la pubblicità incorporata (#737.1 giro 3).
function originiDelFrame(frame, wc) {
  const out = [];
  const aggiungi = (o) => { if (o && o !== 'null' && !out.includes(o)) out.push(o); };
  for (let f = frame, n = 0; f && n < 64; f = f.parent, n++) {
    try { aggiungi(f.origin); } catch (_) {}
    try { aggiungi(new URL(f.url).origin); } catch (_) {}
  }
  if (wc && (!frame || !frame.parent)) { try { aggiungi(new URL(wc.getURL()).origin); } catch (_) {} }
  return out;
}

function segnaGestoPerFinestra(wc, origini = []) {
  const ora = Date.now();
  if (ora - (wc._filoGestoFinestraAlle || 0) < STESSO_GESTO_MS) {
    for (const o of origini) (wc._filoGestoOrigini ||= new Set()).add(o);
    return;
  }
  wc._filoGestoFinestraAlle = ora;
  wc._filoGestoOrigini = new Set(origini);
}

// Da chiamare subito prima di premere. `punti`: dove cade il clic in ogni misura in cui l'input può tornare (il frame che
// lo riceve, la pagina, la vista ingrandita): ogni ascolto riferisce il punto nella sua.
function clicDiFilo(wc, punti = []) {
  if (!wc) return;
  wc._filoClicDiFiloAlle = Date.now();
  wc._filoClicDiFiloPunti = (Array.isArray(punti) ? punti : [])
    .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map((p) => ({ x: p.x, y: p.y }));
}

// Un input senza punto (un tasto, un tocco) non l'ha dato Filo.
function delClicDiFilo(wc, punto) {
  const t = (wc && wc._filoClicDiFiloAlle) || 0;
  if (!t || Date.now() - t >= CLIC_DI_FILO_MS || !punto) return false;
  const x = Number(punto.x); const y = Number(punto.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  return (wc._filoClicDiFiloPunti || []).some((p) => Math.abs(p.x - x) <= CLIC_DI_FILO_PX && Math.abs(p.y - y) <= CLIC_DI_FILO_PX);
}

// Il clic di Filo è input vero per Chromium, che ne fa un'attivazione per il riquadro e i suoi antenati per tutta la sua
// durata (GESTO_MS): finché dopo non arriva un gesto dell'utente, i poteri riservati al gesto non passano (#1278).
function attivazioneDiFilo(wc) {
  const t = (wc && wc._filoClicDiFiloAlle) || 0;
  if (!t || Date.now() - t >= GESTO_MS) return false;
  return Math.max(wc._filoGestoVeroAlle || 0, wc._filoGestoFinestraAlle || 0) <= t;
}

function gestoSullaScheda(wc) {
  const t = (wc && wc._filoGestoFinestraAlle) || 0;
  return t && Date.now() - t < GESTO_MS ? t : 0;
}

// Un gesto apre una finestra sola, come in Chrome: la seconda della stessa raffica nessuno l'ha chiesta (#737.1).
// Chi chiede si riconosce dal referrer o dall'indirizzo del suo frame: un frame di un sito che il gesto non ha toccato
// non lo usa. Chi lo nasconde resta riconoscibile solo come «la scheda», come prima. Riportare davanti una finestra
// che la pagina tiene già vuole lo stesso clic, senza spenderlo (`spendi: false`, #737.8): una regola sola (#737.13).
function gestoPerUnaFinestra(wc, chiede, { spendi = true } = {}) {
  const t = gestoSullaScheda(wc);
  if (!t || t <= (wc._filoGestoUsatoAlle || 0)) return false;
  const chi = origineDelReferrer(chiede);
  if (chi && wc._filoGestoOrigini && wc._filoGestoOrigini.size && !wc._filoGestoOrigini.has(chi)) return false;
  if (spendi) wc._filoGestoUsatoAlle = t;
  return true;
}

// Un clic o un tasto dato all'interfaccia di Filo disegnata sulla pagina (menu, risposte, assistente) è di Filo, non
// della pagina: come una scorciatoia, non le apre finestre né permessi. Lo riferisce il preload, prima della pagina.
function gestoDiFilo(wc, { perFilo = true, alle = Date.now() } = {}) {
  if (!wc) return;
  wc._filoGestoUsatoAlle = Math.max(wc._filoGestoUsatoAlle || 0, wc._filoGestoFinestraAlle || 0);
  wc._filoGestoAlle = 0;
  wc._filoGestoDiFilo = true;
  // Vale invece per ciò che Filo fa da quel menu (gli appunti di Filo, services/appuntiDaiSiti.js).
  if (perFilo) wc._filoGestoUiAlle = Math.max(wc._filoGestoUiAlle || 0, alle);
}

// Il segno del preload «clic sull'interfaccia di Filo» un sito che ne rompe il confine lo manda da solo (#1822.1): toglie
// sempre i poteri alla pagina, e vale come gesto per Filo solo se il main ha appena visto un input vero su quella scheda.
// Un clic in un riquadro di un altro sito il main non lo vede: lì contano il tasto destro e la tastiera, e il gesto che
// la scheda aveva già resta a Filo per il suo margine (la voce scelta con calma), senza allungarsi.
// Il gesto è datato all'input visto, non al segno: i segni ripetuti cadono sullo stesso gesto, già speso (#1822.2).
// Per lo stesso motivo il segno non è la ricevuta della pagina arrivata: non dice che lei ha avuto il clic (#1822.3 giro 1).
const SEGNO_DOPO_L_INPUT_MS = 2000;
function segnoDiFilo(wc) {
  if (!wc) return false;
  const visto = Math.max(wc._filoGestoVeroAlle || 0, (wc._filoMenuAperto && wc._filoMenuAperto.alle) || 0, inputSulVestito(wc));
  const vero = Boolean(visto > (wc._filoPaginaDal || 0) && Date.now() - visto < SEGNO_DOPO_L_INPUT_MS);
  const gia = wc._filoGestoAlle || 0;
  gestoDiFilo(wc, { perFilo: vero, alle: Math.max(visto, gia) });
  if (!vero && gia > (wc._filoGestoUiAlle || 0)) wc._filoGestoUiAlle = gia;
  return vero;
}

// Il clic vero su una voce dello strato del menu (src/main/stratoDelMenu.js) è sull'interfaccia di Filo sopra la scheda:
// vale per gestoDellUtente come quello sul menu disegnato nella pagina, e alla pagina non dà niente (#1506). Così anche
// «Salva per dopo» chiesto col tasto, la barra dei menu o la chat (shortcuts.js, #2927).
function gestoSulloStrato(wc) {
  if (wc) wc._filoGestoUiAlle = wc._filoGestoSuFiloAlle = Date.now();
}

// Un gesto sui riquadri di Filo sopra la pagina (src/main/stratoDeiRiquadri.js) è dell'interfaccia di Filo: vale per
// ciò che Filo fa da lì (gli appunti, il suo menu), mai per le finestre e i permessi del sito sotto.
function gestoNelloStrato(wc, input) {
  const type = (input && input.type) || '';
  segnaTastoGiu(wc, input);
  if (!wc || !GESTI.has(type) || !AVVII_DI_UN_GESTO.has(type)) return;
  gestoDiFilo(wc);
  wc._filoGestoSuFiloAlle = Date.now();
  if (tastoDelMenu(input)) segnaMenu(wc, wc.mainFrame);
}

// Un gesto che il main ha visto su una superficie di Filo sopra la scheda (strato del menu, riquadri, barra, scorciatoia):
// mai un clic dato alla pagina né il segno del preload, che il sito può pilotare. Lo vuole il microfono (#1056).
function gestoSuFilo(wc, entro = GESTO_FILO_MS) {
  const t = wc && wc._filoGestoSuFiloAlle;
  return Boolean(t && Date.now() - t < entro);
}

// Ciò che l'utente ha scelto di aprire (il collegamento che ha cliccato, la voce del menu di Filo) si apre anche se la
// pagina ha già speso il gesto per la sua pubblicità (#737.1 giro 6). Lo segna il preload su un input vero, prima
// che la pagina apra: vale per quell'indirizzo, una volta, subito.
function aperturaScelta(wc, url, azione = null) {
  const u = indirizzoPieno(url);
  if (!wc || !u || clicPrimaDelDisegno(wc)) return;
  const ora = Date.now();
  wc._filoAperture = (wc._filoAperture || []).filter((x) => x.fino > ora && x.url !== u).slice(-7);
  // L'azione del menu che apre (#1461): solo un nome breve e un istante del minuto appena passato.
  const t0 = azione && Number(azione.t0);
  const a = azione && /^[a-z0-9][a-z0-9-]{0,59}$/.test(String(azione.id || '')) && Number.isFinite(t0) && t0 <= ora && ora - t0 < 60000
    ? { id: String(azione.id), t0 } : null;
  wc._filoAperture.push({ url: u, fino: ora + APERTURA_SCELTA_MS, azione: a });
}

// L'azione che l'apertura scelta porta con sé, una volta: chi apre la scheda la misura fino alla pagina caricata.
function azioneDellApertura(wc, url) {
  const u = indirizzoPieno(url);
  const ora = Date.now();
  const x = u && wc ? (wc._filoAperture || []).find((v) => v.url === u && v.fino > ora && v.azione) : null;
  if (!x) return null;
  const a = x.azione;
  x.azione = null;
  return a;
}

// La finestra che la pagina chiede passa se l'utente l'ha scelta o se arriva col gesto; la scelta spende anche il gesto,
// così la pagina non ne apre un'altra con lo stesso clic.
function perUnaFinestra(wc, url, referrer) {
  const u = indirizzoPieno(url);
  const ora = Date.now();
  const i = u && wc && wc._filoAperture ? wc._filoAperture.findIndex((x) => x.url === u && x.fino > ora) : -1;
  if (i < 0) return gestoPerUnaFinestra(wc, referrer);
  wc._filoAperture.splice(i, 1);
  const t = gestoSullaScheda(wc);
  if (t) wc._filoGestoUsatoAlle = Math.max(wc._filoGestoUsatoAlle || 0, t);
  return true;
}

// L'apertura che l'utente ha scelto dall'interfaccia di Filo sulla pagina (il tasto destro «Apri in nuova tab»), col suo
// clic vero: per il rilevatore dei siti pericolosi vale come il clic sul link (#814).
function sceltaDallUtente(wc, url) {
  return aperturaDichiarata(wc, url) && gestoDellUtente(wc);
}

// L'indirizzo l'ha scelto l'utente (un collegamento, un modulo, una voce del menu di Filo), da leggere prima che
// perUnaFinestra lo spenda.
function aperturaDichiarata(wc, url) {
  const u = indirizzoPieno(url);
  const ora = Date.now();
  return Boolean(u && wc && (wc._filoAperture || []).some((x) => x.url === u && x.fino > ora));
}

function indirizzoPieno(url) {
  try { return new URL(String(url || '')).href; } catch (_) { return ''; }
}

function gestoPerLaNavigazione(wc) {
  const t = (wc && wc._filoGestoNavigazione) || 0;
  if (!t || Date.now() - t >= GESTO_MS) return false;
  wc._filoGestoNavigazione = 0;
  wc._filoGestoEreditatoAlle = 0;
  return true;
}

function origineDelReferrer(referrer) {
  const u = referrer && typeof referrer === 'object' ? referrer.url : referrer;
  if (!u) return '';
  try { const o = new URL(String(u)).origin; return o && o !== 'null' ? o : ''; } catch (_) { return ''; }
}

// Un clic o un tasto vero sulla scheda, anche sull'interfaccia di Filo disegnata sopra la pagina: vale per ciò che Filo
// apre su richiesta dell'utente (il rilevatore dei siti pericolosi, #814), mai per i permessi della pagina.
function gestoDellUtente(wc, entro = GESTO_MS) {
  const t = wc && Math.max(wc._filoGestoAlle || 0, wc._filoGestoUiAlle || 0);
  return Boolean(t && Date.now() - t < entro);
}

// Le domande di Filo dentro un sito che vogliono un gesto (#589.1): il margine copre la scelta dal menu aperto in un
// riquadro, dove conta solo il tasto destro, e una risposta del server (l'invio del Red-team); `unaVolta`: un gesto, una
// risposta per quella domanda. Vale anche per aprire una pagina di Filo da un sito (handlers/origine.js), per un
// collegamento d'invito (tabs.js).
const GESTO_FILO_MS = 30000;
function gestoPerFilo(wc, unaVolta = null) {
  if (!gestoDellUtente(wc, GESTO_FILO_MS)) return false;
  if (!unaVolta) return true;
  const t = Math.max(wc._filoGestoAlle || 0, wc._filoGestoUiAlle || 0);
  const speso = wc._filoGestoSpeso || (wc._filoGestoSpeso = new Map());
  if (speso.get(unaVolta) === t) return false;
  speso.set(unaVolta, t);
  return true;
}

// Il tasto del mouse giù sulla scheda o sui riquadri di Filo sopra di lei: startDrag senza chiude Filo (visto su Linux).
function segnaTastoGiu(wc, input) {
  const type = input && input.type;
  if (!wc || (type !== 'mouseDown' && type !== 'mouseUp')) return;
  wc._filoTastoGiuAlle = type === 'mouseDown' ? Date.now() : 0;
}
const TASTO_GIU_MS = 10000;
function tastoGiu(wc) {
  const t = wc && wc._filoTastoGiuAlle;
  return Boolean(t && Date.now() - t < TASTO_GIU_MS);
}

// Il gesto vale anche per la navigazione che ha fatto partire, finché non arriva: un rinvio del sito resta del clic.
function navigazioneDaGesto(wc) {
  return Boolean(wc && wc._filoNavDaGesto);
}

// Il dominio registrato va sempre letto: con un indirizzo lungo la parte che sceglie chi attacca è quella davanti.
function nomeDaMostrare(origine) {
  let u;
  try { u = new URL(origine); } catch (_) { return { sotto: '', dominio: String(origine || '') }; }
  const host = u.hostname;
  const porta = u.port ? ':' + u.port : '';
  const registrabile = registrabileDi(host);
  const sotto = host.length > registrabile.length && host.endsWith('.' + registrabile)
    ? host.slice(0, host.length - registrabile.length - 1)
    : '';
  return { sotto, dominio: registrabile + porta };
}
function registrabileDi(host) {
  try { if (!Psl.isIpAddress(host)) return (Psl.getDomainInfo(host) || {}).registrable || host; } catch (_) {}
  return host;
}

// `decisa` (terzo argomento di chi aspetta): la risposta viene da una scelta dell'utente, non da una domanda ritirata.
// `unaVolta`: il sì vale per la pagina aperta in quella scheda, e non si ricorda.
function chiudi(id, si, { ricorda, utente = false, fonte, decisa = utente, unaVolta = false } = {}) {
  const p = inAttesa.get(id);
  if (!p) return false;
  inAttesa.delete(id);
  if (p.tipo === 'schermo') unaVolta = false;
  if (unaVolta) {
    ricorda = false;
    if (si) segnaUnaVolta(p.wc, p.origine, p.parti);
  }
  if (utente && !si) segnaNegati(p.wc, p.origine, p.parti);
  // Il no ferma anche la scheda: la pagina che salta da sola su un altro sito non torna a chiedere.
  if (utente && !si && p.tipo === SCARICAMENTI && p.wc) {
    p.wc._filoScaricamentiNoAlle = Date.now();
    p.wc._filoScaricamentiNoSito = sitoDegliScaricamenti(p.origine);
    schedeFerme.add(p.wc);
  }
  // Lo schermo si sceglie ogni volta: né il sì né il no restano.
  if (p.tipo === 'schermo') ricorda = false;
  if (ricorda) {
    const scelte = sceltePer(p.ses);
    for (const parte of p.parti) scelte.set(`${p.origine}|${parte}`, Boolean(si));
    if (scelte === sceltePersistenti) salva();
  }
  for (const cb of p.callbacks) { try { cb(Boolean(si), fonte, Boolean(decisa)); } catch (_) {} }
  try { p.avvisa('fine', { id }); } catch (_) {}
  if (ricorda || (unaVolta && si)) {
    for (const [altro, q] of [...inAttesa]) {
      if (q.ses !== p.ses || q.tipo === 'schermo' || (!ricorda && q.wc !== p.wc)) continue;
      const piuFile = q.tipo === SCARICAMENTI && p.tipo === SCARICAMENTI;
      if (piuFile ? sitoDegliScaricamenti(q.origine) !== sitoDegliScaricamenti(p.origine) : q.origine !== p.origine) continue;
      const decise = q.parti.map((parte) => decisione(q.ses, q.wc, q.origine, parte));
      if (decise.every((x) => x === true)) chiudi(altro, true, { ricorda: false, decisa: true });
      else if (decise.some((x) => x === false)) chiudi(altro, false, { ricorda: false, utente: true });
    }
  }
  return true;
}

// La pagina che aveva chiesto non c'è più: la domanda si ritira senza diventare una scelta.
function seguiPagina(wc) {
  if (!wc || wc._filoPermessiSeguita) return;
  wc._filoPermessiSeguita = true;
  const ritira = () => {
    for (const [id, p] of [...inAttesa]) if (p.wc === wc) chiudi(id, false, { ricorda: false });
  };
  try { wc.once('destroyed', ritira); } catch (_) {}
  try {
    wc.on('did-start-navigation', (e, _url, isInPlace, isMainFrame) => {
      const principale = e && typeof e.isMainFrame === 'boolean' ? e.isMainFrame : isMainFrame;
      const stessa = e && typeof e.isSameDocument === 'boolean' ? e.isSameDocument : isInPlace;
      if (principale && !stessa) ritira();
    });
  } catch (_) {}
}

// La domanda resta finché l'utente risponde o la pagina se ne va: una scadenza toglieva il sì a chi rispondeva con calma.
function chiedi({ ses, wc, origine, tipo, parti, oggetto, fonti, callback, schedaDi }) {
  const dove = schedaDi(wc);
  if (!dove || typeof dove.avvisa !== 'function') { callback(false); return; }
  for (const p of inAttesa.values()) {
    if (p.wc === wc && p.origine === origine && p.parti.join() === parti.join()) { p.callbacks.push(callback); return; }
  }
  const id = randomUUID();
  inAttesa.set(id, { ses, wc, origine, tipo, parti, callbacks: [callback], avvisa: dove.avvisa });
  seguiPagina(wc);
  const { sotto, dominio } = nomeDaMostrare(origine);
  let host = origine;
  try { host = new URL(origine).host; } catch (_) {}
  dove.avvisa('chiedi', { id, tabId: dove.tabId, origine, host, sotto, dominio, tipo, parti, ...(oggetto ? { oggetto } : {}), ...(fonti ? { fonti } : {}) });
}

// `schedaDi(wc)` → { tabId, avvisa(evento, dati) } della finestra che mostra la pagina, o null.
// `esterno(url)` → true per gli indirizzi di altre applicazioni che una pagina può aprire (la stessa lista delle schede).
// `app(wc, url, gesto, riquadro)` → true se l'indirizzo è di un'app dell'elenco e l'ha preso in mano (chiediApp).
function installa(ses, { schedaDi, prima, esterno, aggiorna, app } = {}) {
  if (!ses || ses._filoPermessi) return;
  ses._filoPermessi = true;
  ses._filoSchedaDi = schedaDi;
  if (typeof aggiorna === 'function') aggiornaScheda = aggiorna;
  try {
    if (typeof ses.setDisplayMediaRequestHandler === 'function') {
      ses.setDisplayMediaRequestHandler((_req, cb) => gestoreSchermo(ses, cb));
    }
  } catch (_) {}
  try {
    ses.setPermissionRequestHandler(ses._filoRichiesta = (wc, permission, callback, details) => {
      if (wc && wc._filoInGiudizio) {
        wc._filoInGiudizio.aspetta(() => ses._filoRichiesta(wc, permission, callback, details), () => callback(false));
        return;
      }
      if (gestoCheNonVale(wc, permission)) { callback(false); return; }
      if (typeof prima === 'function' && prima(wc, permission, callback, details)) return;
      const chi = origineDi(wc, details && details.requestingUrl);
      if (chi.filo) { callback(true); return; }
      if (SOLO_DALLA_PAGINA.has(permission) && riquadroDiAltri(wc, details)) { callback(false); return; }
      const origine = chi.origine;
      if (!origine) { callback(senzaOriginePassa(permission)); return; }
      if (permission === 'openExternal') {
        const url = details && details.externalURL;
        // Un'app dell'elenco chiesta da un riquadro passa dalla stessa domanda della pagina, e la apre Filo (#482.1). Il clic
        // nel riquadro di un altro sito lo riferisce il suo preload (gestoPer), o il «Partecipa» del widget resta muto.
        if (!(typeof esterno === 'function' && esterno(url)) && typeof app === 'function' && app(wc, url, gestoPer(wc, details && details.requestingUrl), riquadroCheChiede(wc, details))) { callback(false); return; }
        callback(Boolean(typeof esterno === 'function' && esterno(url) && gestoRecente(wc)));
        return;
      }
      const tipo = tipoDi(permission, details);
      if (!tipo) { callback(senzaTipoPassa(permission)); return; }
      if (tipo === 'file' && !(details && details.filePath)) { callback(false); return; }
      // Una richiesta di media senza microfono né fotocamera è lo schermo.
      if (tipo === 'media' && !partiNote(details).length) {
        chiediLoSchermo({ ses, wc, origine, chiede: details && details.requestingUrl, callback, schedaDi: schedaDi || (() => null) });
        return;
      }
      const parti = partiDi(tipo, details);
      const decise = parti.map((parte) => decisione(ses, wc, origine, parte));
      if (decise.every((x) => x === true)) { segnaUsati(wc, origine, parti); callback(true); return; }
      if (decise.some((x) => x === false)) { segnaNegati(wc, origine, parti.filter((_, i) => decise[i] === false)); callback(false); return; }
      if (SOLO_CONTROLLO.has(permission)) { callback(false); return; }
      if (DOPO_UN_GESTO.has(permission) && !gestoPer(wc, details && details.requestingUrl)) { callback(false); return; }
      const risposta = (si) => { if (si) segnaUsati(wc, origine, parti); callback(si); };
      chiedi({ ses, wc, origine, tipo, parti, oggetto: oggettoDi(tipo, details), callback: risposta, schedaDi: schedaDi || (() => null) });
    });
  } catch (_) {}
  try {
    // «Posso?» risponde sì finché l'utente non ha detto no: un «negato» qui farebbe credere al sito che non valga la pena
    // chiedere. Nella pagina quel sì senza risposta si legge «da chiedere» (`siDato`).
    ses.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => {
      const d = details || {};
      // securityOrigin lo porta solo l'elenco dei dispositivi, ed è il frame che lo legge: requestingUrl lì è la pagina.
      const chi = origineDi(wc, d.securityOrigin || d.requestingUrl || requestingOrigin);
      if (chi.filo) return true;
      // Una notifica a un sito già consentito partirebbe da una scheda che nessuno vede.
      if (permission === 'notifications' && wc && wc._filoInGiudizio) return false;
      if (gestoCheNonVale(wc, permission)) return false;
      if (SOLO_DALLA_PAGINA.has(permission) && riquadroDiAltri(wc, details, requestingOrigin)) return false;
      // #2406 — mentre Filo porta l'audio di una scheda su un'uscita, e solo allora, i nomi delle uscite: mai i microfoni,
      // che Chromium chiede come 'media'.
      if (permission === 'speaker-selection' && nomiUscite.leggibili(wc, requestingOrigin)) return true;
      const origine = chi.origine;
      if (!origine) return senzaOriginePassa(permission);
      // Col sì qui Chromium mette nell'elenco dei dispositivi i nomi veri di microfoni, fotocamere e uscite audio, uguali in
      // ogni sito (#1524): come in Chrome solo dopo un sì vero a quella parte. permissions.query arriva senza securityOrigin.
      if (permission === 'media' && d.securityOrigin) {
        const noti = partiNote(d);
        return noti.length > 0 && noti.every((parte) => decisione(ses, wc, origine, parte) === true);
      }
      const tipo = tipoDi(permission, details);
      if (!tipo) return senzaTipoPassa(permission);
      if (tipo === 'file') {
        if (!d.filePath) return false;
        segnaFile(ses, origine, details);
      }
      const parti = partiDi(tipo, details);
      const decise = parti.map((parte) => decisione(ses, wc, origine, parte));
      if (CONTROLLO_SOLO_COL_SI.has(permission)) return decise.every((x) => x === true) || (tipo === 'file' && salvataggio(ses, origine, details));
      return !decise.some((x) => x === false);
    });
  } catch (_) {}
}

// ── Lo schermo (#586): ogni volta l'utente sceglie cosa mostrare, e la scelta non si ricorda ──
// Prima si sceglie, poi si dice sì: Chromium chiama il gestore dello schermo DENTRO il sì a getDisplayMedia, e lì
// consegna la scelta. La strada vecchia (getUserMedia con chromeMediaSource) arriva con gli stessi dati ma non passa
// dal gestore e prenderebbe schermo intero e audio senza scelta. Di solito la pagina la gira su getDisplayMedia e avvisa
// (preload/schermo-vecchio.js, anche nei riquadri vuoti: riquadri-vuoti.js): dopo la scelta riceve no. Chi lo aggira si
// ferma prima di riceverli.
const ANTEPRIMA_SCHERMO = { width: 240, height: 135 };

// Il frame avvisa che la sua prossima domanda dello schermo viene dalla strada vecchia: dopo la scelta la risposta è no.
// L'avviso vale per l'origine che lo manda: un riquadro di un altro sito non fa negare la domanda della pagina (#586).
function schermoVecchio(wc, frame) {
  if (!wc) return;
  let chi = null;
  try { chi = frame && (origineWeb(frame.url) || origineWeb(frame.origin)); } catch (_) {}
  chi = chi || origineWeb(urlDi(wc));
  if (!chi) return;
  const ora = Date.now();
  wc._filoSchermoVecchio = (wc._filoSchermoVecchio || []).filter((v) => ora - v.alle < GESTO_MS && v.origine !== chi).slice(-15);
  wc._filoSchermoVecchio.push({ origine: chi, alle: ora });
}

function avvisoVecchio(wc, chiede, origine) {
  const chi = origineWeb(chiede) || origine;
  const ora = Date.now();
  const tutti = (wc && wc._filoSchermoVecchio) || [];
  const mio = tutti.find((v) => v.origine === chi && ora - v.alle < GESTO_MS);
  if (wc) wc._filoSchermoVecchio = tutti.filter((v) => v !== mio && ora - v.alle < GESTO_MS);
  return Boolean(mio);
}

function chiediLoSchermo({ ses, wc, origine, chiede, callback, schedaDi }) {
  const vecchia = avvisoVecchio(wc, chiede, origine);
  const aperta = (wc && wc._filoSelettoreAperto) || [...inAttesa.values()].some((p) => p.wc === wc && p.tipo === 'schermo');
  if (!gestoPer(wc, chiede) || aperta) { callback(false); return; }
  const consegna = (video) => {
    if (!video) { callback(false); return; }
    const atteso = { video, preso: false };
    ses._filoSchermoAtteso = atteso;
    try { callback(true); } finally { ses._filoSchermoAtteso = null; }
    if (!atteso.preso) { fermaLaStradaVecchia(wc); return; }
    segnaUsati(wc, origine, ['schermo']);
  };
  Promise.resolve(fontiDelloSchermo(ses)).then((fonti) => {
    if (!fonti.length || !wc || wc.isDestroyed()) { callback(false); return; }
    const pubbliche = fonti.map(({ id, tipo, nome, anteprima, aiuto, scheda }) => ({ id, tipo, nome, anteprima, ...(aiuto ? { aiuto } : {}), ...(scheda === wc ? { questa: true } : {}) }));
    chiedi({
      ses, wc, origine, tipo: 'schermo', parti: ['schermo'], fonti: pubbliche, schedaDi,
      callback: (si, id) => {
        const f = si && !vecchia ? fonti.find((x) => x.id === id) : null;
        if (f && f.tipo === 'selettore') {
          dalSelettoreDelSistema(wc).then(({ sorgente, cambiata }) => {
            if (!sorgente && !cambiata) segnaNegati(wc, origine, ['schermo']);
            consegna(cambiata ? null : sorgente);
          });
          return;
        }
        consegna(!f ? null : f.scheda ? (f.scheda.isDestroyed() ? null : f.scheda.mainFrame) : f.sorgente);
      },
    });
  }, () => callback(false));
}

// Il selettore del sistema (Wayland) risponde dopo il clic: intanto la scheda non riapre la domanda (sarebbe un secondo
// selettore), e una pagina nuova non riceve lo schermo scelto per quella di prima. Chiuderlo senza scegliere è un no.
function dalSelettoreDelSistema(wc) {
  let cambiata = false;
  const segui = (e, _url, isInPlace, isMainFrame) => {
    const principale = e && typeof e.isMainFrame === 'boolean' ? e.isMainFrame : isMainFrame;
    const stessa = e && typeof e.isSameDocument === 'boolean' ? e.isSameDocument : isInPlace;
    if (principale && !stessa) cambiata = true;
  };
  wc._filoSelettoreAperto = true;
  try { wc.on('did-start-navigation', segui); } catch (_) {}
  return Promise.resolve().then(() => Fonti().dalSelettore()).catch(() => null).then((sorgente) => {
    wc._filoSelettoreAperto = false;
    try { wc.removeListener('did-start-navigation', segui); } catch (_) {}
    return { sorgente: sorgente || null, cambiata: cambiata || wc.isDestroyed() };
  });
}

const Fonti = () => require('./fontiSchermo');

function fermaLaStradaVecchia(wc) {
  try { if (wc && !wc.isDestroyed()) wc.forcefullyCrashRenderer(); } catch (_) {}
}

function gestoreSchermo(ses, cb) {
  const atteso = ses._filoSchermoAtteso;
  ses._filoSchermoAtteso = null;
  try {
    if (!atteso) { cb({}); return; }
    atteso.preso = true;
    cb({ video: atteso.video });
  } catch (_) {}
}

// Schermi, schede di Filo della stessa sessione (l'incognito non si mostra fuori) e finestre delle altre applicazioni; dove
// sceglie il selettore del sistema (Wayland) schermi e finestre stanno nella sua voce, e l'elenco non lo chiede.
let fontiDelloSchermo = async (ses) => {
  const { BrowserWindow } = require('electron');
  const schede = [];
  const proprie = new Set();
  for (const w of BrowserWindow.getAllWindows()) {
    try { proprie.add(w.getMediaSourceId()); } catch (_) {}
    const tm = w._filoTabs;
    if (!tm || !Array.isArray(tm.tabs)) continue;
    for (const t of tm.tabs) {
      const c = t && t.view && t.view.webContents;
      if (!c || c.isDestroyed() || c.session !== ses || !origineWeb(urlDi(c))) continue;
      let nome = String(t.title || '').trim();
      if (!nome) { try { nome = new URL(urlDi(c)).host; } catch (_) { nome = 'Scheda'; } }
      schede.push({ id: `scheda:${t.id}`, tipo: 'scheda', nome, anteprima: '', scheda: c });
    }
  }
  const F = Fonti();
  if (F.selettore() === 'wayland') return [{ ...F.VOCE_SELETTORE }, ...schede];
  const { schermi, finestre } = await F.elenca({ anteprima: ANTEPRIMA_SCHERMO, proprie });
  return [...schermi, ...schede, ...finestre];
};

// ── Il segno sulla scheda (#586): cosa il sito della pagina ha avuto o si è visto negare, finché resta quella pagina ──
// Lo stato vero di una traccia vive nella pagina: qui si sa cosa le è stato consegnato. Una pagina nuova riparte da zero.
const IN_USO = new Set(['audio', 'video', 'posizione', 'schermo']);
let aggiornaScheda = () => {};

function segniPer(wc, origine) {
  if (!wc || wc.isDestroyed()) return null;
  if (!wc._filoSegni || wc._filoSegni.origine !== origine) {
    wc._filoSegni = { origine, usati: new Set(), negati: new Set() };
    if (!wc._filoSegniSeguiti) {
      wc._filoSegniSeguiti = true;
      try {
        wc.on('did-start-navigation', (e, _url, isInPlace, isMainFrame) => {
          const principale = e && typeof e.isMainFrame === 'boolean' ? e.isMainFrame : isMainFrame;
          const stessa = e && typeof e.isSameDocument === 'boolean' ? e.isSameDocument : isInPlace;
          if (!principale || stessa || !wc._filoSegni) return;
          wc._filoSegni = null;
          try { aggiornaScheda(wc); } catch (_) {}
        });
      } catch (_) {}
    }
  }
  return wc._filoSegni;
}

// Sulla linguetta un segno per tipo: la cartella o l'app precisa la dicono la domanda e il menu della scheda.
const delSegno = (parti) => [...new Set(parti.map((p) => NomiPermessi.base(p)))];

function segnaUsati(wc, origine, parti) {
  const s = origine && origineWeb(urlDi(wc)) === origine ? segniPer(wc, origine) : null;
  if (!s) return;
  let cambiato = false;
  for (const p of delSegno(parti)) {
    if (s.negati.delete(p)) cambiato = true;
    if (IN_USO.has(p) && !s.usati.has(p)) { s.usati.add(p); cambiato = true; }
  }
  if (parti.some((p) => p === 'audio' || p === 'video' || p === 'schermo')) require('./ripresaInCorso').concessa(wc);
  if (cambiato) { try { aggiornaScheda(wc); } catch (_) {} }
}

function segnaNegati(wc, origine, parti) {
  const s = origine && origineWeb(urlDi(wc)) === origine ? segniPer(wc, origine) : null;
  if (!s) return;
  let cambiato = false;
  for (const p of delSegno(parti)) if (!s.negati.has(p) && !s.usati.has(p)) { s.negati.add(p); cambiato = true; }
  if (cambiato) { try { aggiornaScheda(wc); } catch (_) {} }
}

// Per la riga della scheda: null quando non c'è niente da dire.
function segniDi(wc) {
  try {
    const s = wc && !wc.isDestroyed() && wc._filoSegni;
    if (!s || s.origine !== origineWeb(urlDi(wc)) || (!s.usati.size && !s.negati.size)) return null;
    return { usati: [...s.usati], negati: [...s.negati] };
  } catch (_) { return null; }
}

// Per la finestra nascosta del controllo profondo: nessuno può rispondere, quindi no a tutto.
function negaTutto(ses) {
  if (!ses || ses._filoPermessiNegati) return;
  try {
    if (typeof ses.setPermissionRequestHandler === 'function') ses.setPermissionRequestHandler((_wc, _p, callback) => callback(false));
    if (typeof ses.setPermissionCheckHandler === 'function') ses.setPermissionCheckHandler(() => false);
    if (typeof ses.setDisplayMediaRequestHandler === 'function') ses.setDisplayMediaRequestHandler((_req, cb) => cb({}));
    ses._filoPermessiNegati = true;
  } catch (_) {}
}
// Nasce così (#753): le sessioni di servizio le crea solo il controllo profondo. Le altre le installa tabs.js.
{
  const Sessioni = require('./sessioni');
  Sessioni.allaNascita('permessi di servizio', (ses) => { if (Sessioni.eDiServizio(ses)) negaTutto(ses); });
}

// ── Più file senza un clic (#2294): come in Chrome il primo passa, dal secondo vicino si chiede e la risposta resta per
// il sito. Non è un nome di Electron: lo chiama downloads.js, con `gesto` vero per un clic sulla pagina o su Filo.
const SCARICAMENTI = 'scaricamenti';
const SCARICAMENTI_FINESTRA_MS = 10 * 60_000;
const chiScarica = (wc) => ({ ses: (wc && wc.session) || null, chi: wc ? origineDi(wc) : {} });
// `ricordo`: chiScarica letto all'arrivo del file, per una pagina che quando si decide può non esserci più (#3254).
function scaricamentoSenzaGesto(wc, gesto, adesso = Date.now(), ricordo = null) {
  const { ses, chi } = ricordo || chiScarica(wc);
  if (!ses || chi.filo || !chi.origine) return { esito: 'via', origine: null };
  const origine = chi.origine;
  // Il conto sta sul sito (due schede dello stesso) e sulla scheda: una pagina che salta da sola ad altri siti, anche di
  // domini diversi, non riparte da capo. La scheda la azzera solo un gesto dell'utente su di lei, come in Chrome.
  const sito = sitoDegliScaricamenti(origine);
  if (!ses._filoSenzaGesto) ses._filoSenzaGesto = new Map();
  if (gestoPerUnoScaricamento(wc, gesto, adesso)) {
    ses._filoSenzaGesto.set(sito, adesso);
    wc._filoSenzaGestoAlle = adesso;
    return { esito: 'via', origine };
  }
  const scelta = decisione(ses, wc, origine, SCARICAMENTI);
  if (scelta === true) return { esito: 'via', origine };
  if (scelta === false || dopoUltimoGesto(wc, wc._filoScaricamentiNoAlle)) {
    segnaNegati(wc, origine, [SCARICAMENTI]);
    return { esito: 'no', origine };
  }
  const recente = (t) => t != null && adesso - t < SCARICAMENTI_FINESTRA_MS;
  const prima = ses._filoSenzaGesto.get(sito);
  const primaQui = dopoUltimoGesto(wc, wc._filoSenzaGestoAlle) ? wc._filoSenzaGestoAlle : null;
  ses._filoSenzaGesto.set(sito, adesso);
  wc._filoSenzaGestoAlle = adesso;
  return { esito: recente(prima) || recente(primaQui) ? 'chiedi' : 'via', origine };
}

// Le schede ferme da un no: toglierlo dalla chat, che non sa in che scheda è stato dato, le libera.
const schedeFerme = new Set();
function liberaSchede(siti) {
  for (const wc of [...schedeFerme]) {
    let morta = true;
    try { morta = wc.isDestroyed(); } catch (_) {}
    if (morta || !wc._filoScaricamentiNoAlle) { schedeFerme.delete(wc); continue; }
    if (siti.has(wc._filoScaricamentiNoSito)) { wc._filoScaricamentiNoAlle = 0; schedeFerme.delete(wc); }
  }
}

// Un segno della scheda (l'ultimo file senza clic, il no dato alla domanda) vale finché l'utente non tocca la scheda dopo.
function dopoUltimoGesto(wc, t) {
  if (!t) return false;
  return Math.max(wc._filoGestoVeroAlle || 0, wc._filoGestoUiAlle || 0, wc._filoNavDiFiloAlle || 0) <= t;
}

// Un indirizzo che la scheda apre per l'utente (barra degli indirizzi, Filo che naviga per lui) azzera la scheda come un
// suo clic: in Chrome lo fa la navigazione che non parte dalla pagina.
function navigazioneDiFilo(wc) {
  if (wc) wc._filoNavDiFiloAlle = Date.now();
}

// La scheda che rinasce in una vista nuova (Privacy fra siti, la scheda caduta) resta la stessa scheda: il conto dei file
// senza clic e il no ancora validi passano alla vista nuova, o una pagina che salta da sola riparte da capo (#2294).
function passaScheda(da, a) {
  if (!da || !a || da === a) return;
  for (const k of ['_filoSenzaGestoAlle', '_filoScaricamentiNoAlle']) if (dopoUltimoGesto(da, da[k])) a[k] = da[k];
  if (da._filoGestoScaricatoAlle) a._filoGestoScaricatoAlle = da._filoGestoScaricatoAlle;
  schedeFerme.delete(da);
  if (a._filoScaricamentiNoAlle) { a._filoScaricamentiNoSito = da._filoScaricamentiNoSito; schedeFerme.add(a); }
}

// Come in Chrome un clic o un tasto vale per un download solo: quelli che la pagina fa partire dopo, nella stessa
// raffica, contano come senza clic. `gesto` è il parere di Chromium, per un gesto che qui non si vede (un riquadro di
// un altro sito): vale se nessun download ha usato un gesto in questa scheda negli ultimi secondi.
function gestoPerUnoScaricamento(wc, gesto, adesso) {
  const t = Math.max(wc._filoGestoVeroAlle || 0, wc._filoGestoUiAlle || 0);
  const speso = wc._filoGestoScaricatoAlle || 0;
  if (!(t > speso) && !(gesto && adesso - speso >= GESTO_MS)) return false;
  wc._filoGestoScaricatoAlle = Math.max(adesso, t);
  return true;
}

function sitoDegliScaricamenti(origine) {
  try {
    return `${new URL(origine).protocol}//${dominioDegliScaricamenti(origine)}`;
  } catch (_) { return origine; }
}
function dominioDegliScaricamenti(origine) {
  return nomeDaMostrare(origine).dominio.replace(/:\d+$/, '');
}

// La risposta vale per il sito come il conto: quella dell'indirizzo esatto vince, poi un no dato a un altro indirizzo
// dello stesso sito, poi un sì. Una pagina che salta a un sottodominio nuovo non torna a chiedere.
function sceltaScaricamenti(ses, origine) {
  const scelte = sceltePer(ses);
  const propria = scelte.get(`${origine}|${SCARICAMENTI}`);
  if (typeof propria === 'boolean') return propria;
  const sito = sitoDegliScaricamenti(origine);
  let trovata;
  for (const [k, si] of scelte) {
    if (typeof si !== 'boolean' || !k.endsWith(`|${SCARICAMENTI}`)) continue;
    if (sitoDegliScaricamenti(k.slice(0, -SCARICAMENTI.length - 1)) !== sito) continue;
    if (si === false) return false;
    trovata = true;
  }
  return trovata;
}

// `callback(si, fonte, decisa)`: con `decisa` falso la domanda si è ritirata (la pagina se n'è andata) e nessuno ha scelto.
// `per`: il sito che scarica, quando la sua pagina non c'è più e la domanda compare su `wc`, che l'aveva aperta.
function chiediScaricamenti(wc, callback, per = null) {
  const ses = wc && wc.session;
  const origine = per || (wc ? origineDi(wc).origine : null);
  if (!ses || !origine) { callback(false, undefined, false); return; }
  const scelta = decisione(ses, wc, origine, SCARICAMENTI);
  if (typeof scelta === 'boolean') { callback(scelta, undefined, true); return; }
  chiedi({ ses, wc, origine, tipo: SCARICAMENTI, parti: [SCARICAMENTI], callback, schedaDi: ses._filoSchedaDi || (() => null) });
}

// La pagina che vuole scrivere su ciò che ha già lo chiede da qui (preload/stato-permessi.js): Chromium non chiama più il
// gestore delle richieste. Vale dopo un gesto vero e per il file su cui il controllo ha appena detto no; null = non chiesto.
// `chi` = { nome, cartella } della maniglia che chiede: con più richieste insieme ognuna ha la sua domanda (#1069.2). Lo
// dice la pagina, quindi sceglie solo fra i file che Chromium ha appena controllato per lei; senza, vale l'ultimo.
function chiediScrittura(wc, chi = null) {
  return new Promise((ok) => {
    const ses = wc && wc.session;
    const origine = origineWeb(urlDi(wc));
    const ora = Date.now();
    const recenti = ((origine && ses && ses._filoUltimoFile && ses._filoUltimoFile.get(origine)) || []).filter((f) => ora - f.alle <= GESTO_MS);
    const nome = chi && typeof chi.nome === 'string' ? chi.nome : null;
    const cartella = chi && typeof chi.cartella === 'boolean' ? chi.cartella : null;
    const suoi = nome === null ? [] : recenti.filter((f) => path.basename(f.percorso) === nome && (cartella === null || f.cartella === cartella));
    const ultimo = (suoi.length ? suoi : recenti).at(-1);
    if (!ultimo || typeof ses._filoRichiesta !== 'function' || !gestoRecente(wc)) { ok(null); return; }
    ses._filoRichiesta(wc, 'fileSystem', (si) => ok(Boolean(si)), {
      fileAccessType: 'writable', filePath: ultimo.percorso, isDirectory: ultimo.cartella, requestingUrl: urlDi(wc),
    });
  });
}

// `unaVolta`: «Solo questa volta», il sì per la pagina aperta (#586.1).
function rispondi(id, si, fonte, { unaVolta = false } = {}) {
  return chiudi(id, si, { ricorda: true, utente: true, fonte: typeof fonte === 'string' ? fonte : undefined, unaVolta: unaVolta === true && si === true });
}

// ── Le app esterne note (#482.1, decisione owner D-22): un collegamento a Zoom, Teams, Spotify… dopo un gesto vero sulla
// pagina chiede «<sito> vuole aprire Zoom» nella striscia, con le stesse tre risposte degli altri permessi; al sì lo apre
// `apri`. Vero se l'indirizzo è di un'app dell'elenco (chiesto, deciso o taciuto), falso se no: chi chiama lo ferma con
// l'avviso. Senza gesto la pagina resta muta, come per le finestre. `riquadro`: l'origine del riquadro di un altro sito
// che chiede (il widget di un calendario): come in Chrome la domanda lo nomina e il sì resta suo, non di chi lo ospita.
function chiediApp(wc, url, { gesto = false, apri, rifiutata, riquadro = null } = {}) {
  const A = globalThis.SN_APP_ESTERNE || require('../../shared/appEsterne.js');
  const app = A.appDi(url);
  const ses = wc && wc.session;
  const origine = app && ses ? (origineWeb(riquadro) || origineDi(wc).origine) : null;
  // Dove non c'è la striscia (la finestrella di un accesso) resta l'avviso di sempre.
  if (!origine || !(ses._filoSchedaDi && ses._filoSchedaDi(wc))) return false;
  if (!gesto) return true;
  const parte = NomiPermessi.parteApp(app.id);
  const scelta = decisione(ses, wc, origine, parte);
  if (scelta === true) { segnaUsati(wc, origine, [parte]); apri(app.url, app); return true; }
  if (scelta === false) {
    segnaNegati(wc, origine, [parte]);
    if (typeof rifiutata === 'function') rifiutata(app, sitoDaMostrare(origine));
    return true;
  }
  // Due clic prima della risposta sono una domanda sola: al sì si apre l'ultimo indirizzo, una volta.
  const attesa = (wc._filoAppDaAprire ||= new Map());
  const chiave = `${origine}|${parte}`;
  const chiesta = attesa.has(chiave);
  attesa.set(chiave, app.url);
  if (chiesta) return true;
  chiedi({
    ses, wc, origine, tipo: 'app', parti: [parte], oggetto: { nome: app.nome }, schedaDi: ses._filoSchedaDi || (() => null),
    callback: (si) => {
      const u = attesa.get(chiave);
      attesa.delete(chiave);
      if (si && u) { segnaUsati(wc, origine, [parte]); apri(u, app); }
    },
  });
  return true;
}

// L'origine del riquadro di un altro sito che chiede, o null se chiede la pagina (o un riquadro con la sua origine).
function riquadroCheChiede(wc, details) {
  const d = details || {};
  if (d.isMainFrame !== false) return null;
  const o = origineWeb(origineDelRiquadro(wc, d.requestingUrl));
  return o && !comeLaPagina(wc, o) ? o : null;
}

// «meet.google.com», come la riga della pagina Sicurezza.
function sitoDaMostrare(origine) {
  const { sotto, dominio } = nomeDaMostrare(origine);
  return `${sotto ? `${sotto}.` : ''}${dominio}`;
}

// Quello che l'utente ha deciso per il sito di una pagina: si vede e si toglie dal menu della scheda.
function scelteDi(wc) {
  const origine = origineWeb(urlDi(wc));
  const ses = wc && wc.session;
  if (!origine || !ses) return { origine, scelte: [] };
  const scelte = [];
  const sito = sitoDegliScaricamenti(origine);
  // Le app aperte dai riquadri di altri siti nella pagina hanno un sì loro (chiediApp): l'avviso dopo un no manda qui.
  const riquadri = new Set();
  try {
    for (const f of wc.mainFrame.framesInSubtree) {
      const o = f.parent ? origineWeb(f.origin) : null;
      if (o && o !== origine) riquadri.add(o);
    }
  } catch (_) {}
  for (const [chiave, si] of sceltePer(ses)) {
    const i = chiave.lastIndexOf('|');
    const da = chiave.slice(0, i);
    const parte = chiave.slice(i + 1);
    // La risposta sui file senza clic vale per tutto il sito (sceltaScaricamenti): si vede e si toglie da ogni suo indirizzo.
    const delSito = parte === SCARICAMENTI && da !== origine && sitoDegliScaricamenti(da) === sito;
    if (da === origine) scelte.push({ parte, si });
    else if (delSito) scelte.push({ parte, si, chiave });
    else if (riquadri.has(da) && NomiPermessi.base(parte) === 'app') scelte.push({ parte, si, chiave, riquadro: da });
  }
  // Il no dato su un altro sito della stessa scheda la ferma (scaricamentoSenzaGesto): si vede e si toglie da qui.
  const fermaScheda = wc._filoScaricamentiNoAlle && dopoUltimoGesto(wc, wc._filoScaricamentiNoAlle);
  if (fermaScheda && !scelte.some((s) => s.parte === SCARICAMENTI)) scelte.push({ parte: SCARICAMENTI, si: false, scheda: true });
  return { origine, scelte };
}

// La pagina già aperta tiene quello che ha ottenuto, e un no alle notifiche lo legge finché non si ricarica.
// Con `parte` toglie quella scelta sola (le righe del menu della scheda, #2087), senza tutte; con `riquadro` quella del
// riquadro di un altro sito nella pagina. Senza `parte` toglie le scelte del sito della pagina, non dei suoi riquadri.
function dimentica(wc, parte, riquadro = null) {
  const { origine, scelte: tutte } = scelteDi(wc);
  const scelte = tutte.filter((s) => (parte ? s.parte === parte && (s.riquadro || null) === (riquadro || null) : !s.riquadro));
  if (!scelte.length) return { tolte: 0, ricarica: false };
  if (!parte || parte === SCARICAMENTI) {
    wc._filoScaricamentiNoAlle = 0;
    schedeFerme.delete(wc);
  }
  const mappa = sceltePer(wc.session);
  for (const s of scelte) if (!s.scheda) mappa.delete(s.chiave || `${origine}|${s.parte}`);
  if (mappa === sceltePersistenti) salva();
  const negati = wc._filoSegni && wc._filoSegni.negati;
  if (!riquadro && negati && negati.size && (parte ? negati.delete(NomiPermessi.base(parte)) : (negati.clear(), true))) {
    try { aggiornaScheda(wc); } catch (_) {}
  }
  return { tolte: scelte.length, ricarica: scelte.some((s) => s.si || s.parte === 'notifiche') };
}

// Un sito usa-e-getta della Privacy buttato all'uscita (services/cookies.js): le risposte date lì se ne vanno col jar.
function dimenticaSessione(ses) {
  if (ses && !persistente(ses)) delete ses._filoScelte;
}

// Tutte le risposte che restano, per la pagina Sicurezza: si vedono e si tolgono anche senza aprire il sito.
function scelteRicordate() {
  const out = [];
  for (const [chiave, si] of sceltePersistenti) {
    const i = chiave.lastIndexOf('|');
    const origine = chiave.slice(0, i);
    out.push({ origine, parte: chiave.slice(i + 1), si, ...nomeDaMostrare(origine) });
  }
  return out.sort((a, b) => a.dominio.localeCompare(b.dominio) || a.origine.localeCompare(b.origine) || a.parte.localeCompare(b.parte));
}

function togliScelta(origine, parte) {
  const ok = sceltePersistenti.delete(`${origine}|${parte}`);
  if (ok) salva();
  if (parte === SCARICAMENTI) liberaSchede(new Set([sitoDegliScaricamenti(origine)]));
  return ok;
}

// ── Le stesse risposte per la chat (#949): lette come nella pagina Sicurezza, tolte per sito e per permesso ──
const PAROLE_PARTE = {
  microfono: 'audio', mic: 'audio', audio: 'audio', fotocamera: 'video', videocamera: 'video', webcam: 'video',
  camera: 'video', video: 'video', appunti: 'appunti', posizione: 'posizione', geolocalizzazione: 'posizione',
  localizzazione: 'posizione', notifiche: 'notifiche', notifica: 'notifiche', schermi: 'schermi', schermo: 'schermi',
  presenza: 'presenza', 'presenza al computer': 'presenza', strumenti: 'strumenti', 'strumenti musicali': 'strumenti', midi: 'strumenti',
  rete: 'rete', 'rete locale': 'rete', 'rete di casa': 'rete', lan: 'rete',
  file: 'file', cartella: 'file', cartelle: 'file', 'modifica dei file': 'file', 'modificare i file': 'file', scrittura: 'file',
  scaricamenti: SCARICAMENTI, download: SCARICAMENTI, 'download automatici': SCARICAMENTI, 'scaricamenti automatici': SCARICAMENTI,
  'scaricare più file': SCARICAMENTI, 'più file': SCARICAMENTI,
  app: 'app', 'app esterne': 'app', applicazioni: 'app', programmi: 'app', 'apertura di app': 'app',
};
// I nomi che la chat riconosce, come li legge il modello nello strumento: una sentinella li confronta.
const PERMESSI_DA_CHAT = Object.freeze(['microfono', 'fotocamera', 'appunti', 'posizione', 'notifiche', 'schermi', 'presenza', 'strumenti', 'rete', 'file', 'scaricamenti', 'app']);
// «zoom», «apertura di Microsoft Teams», «msteams» → la scelta su quell'app sola (#482.1); `app` le toglie tutte.
function parteDaParola(p) {
  if (PAROLE_PARTE[p] || TIPI[p]) return PAROLE_PARTE[p] || TIPI[p];
  const nome = p.replace(/^(?:l'|la )?(?:apertura (?:di |dell'|della )?|aprire |apri )/, '').trim();
  if (PAROLE_PARTE[nome] === 'app') return 'app';
  const A = globalThis.SN_APP_ESTERNE || require('../../shared/appEsterne.js');
  for (const [id, a] of Object.entries(A.APP)) {
    const nomi = [id, a.nome.toLowerCase(), ...a.nome.toLowerCase().split(' '), ...a.schemi.map((s) => s.slice(0, -1))];
    if (nomi.includes(nome) && nome !== 'microsoft') return NomiPermessi.parteApp(id);
  }
  return '';
}
function rigaScelta(s) {
  return `${sitoDaMostrare(s.origine)} · ${NomiPermessi.etichetta(s)}`;
}
function righeRicordate() {
  return scelteRicordate().map(rigaScelta);
}
// Un sito scritto come capita (con «www.», con l'indirizzo intero, accentato) → il nome con cui si confronta.
function hostDaTesto(raw) {
  let t = String(raw || '').trim().toLowerCase().replace(/^["'«(]+|["'»),.;]+$/g, '');
  if (!t) return '';
  try { t = new URL(t.includes('://') ? t : `http://${t}`).hostname; } catch (_) { return ''; }
  return t.replace(/^www\./, '');
}
// Toglie le risposte ricordate di un sito (anche dei suoi sottodomini); `permesso` vuoto o «tutti» le toglie tutte.
// Toglierle non concede niente: alla prossima richiesta il sito torna a chiedere.
function togliPerChat(sito, permesso) {
  const host = hostDaTesto(sito);
  if (!host) return { errore: `«${String(sito || '').slice(0, 60)}» non è un sito: scrivilo come meet.google.com` };
  const p = String(permesso || '').trim().toLowerCase();
  const tutti = !p || /^(tutt[oiea]|ogni|qualsiasi|all)$/.test(p);
  const parte = tutti ? '' : parteDaParola(p);
  if (!tutti && !parte) return { errore: `«${p.slice(0, 40)}» non è un permesso che un sito chiede (${PERMESSI_DA_CHAT.join(', ')})` };
  // La risposta sui file senza clic vale per tutto il sito (sceltaScaricamenti): si toglie da qualunque suo indirizzo.
  const registrato = registrabileDi(host);
  const delSito = scelteRicordate().filter((s) => {
    let h = '';
    try { h = new URL(s.origine).hostname.replace(/^www\./, ''); } catch (_) { return false; }
    if (s.parte === SCARICAMENTI && dominioDegliScaricamenti(s.origine) === registrato) return true;
    return h === host || h.endsWith(`.${host}`);
  });
  // «file» toglie il sì o il no di ogni cartella del sito (#1069.2), «app» quello di ogni app (#482.1).
  const prese = delSito.filter((s) => tutti || s.parte === parte || NomiPermessi.base(s.parte) === parte);
  for (const s of prese) togliScelta(s.origine, s.parte);
  return { tolte: prese.map(rigaScelta), restano: righeRicordate(), host, ricarica: prese.some((s) => s.si || s.parte === 'notifiche') };
}

// Quello che una pagina deve leggere delle notifiche prima di chiedere, come in Chrome: il controllo di Electron sa dire
// solo sì o no, e il sì mostrerebbe le notifiche senza domanda. La traduzione nella pagina: preload/stato-permessi.js.
function statoNotifiche(ses, url) {
  const origine = origineWeb(url);
  const scelta = origine && ses ? sceltePer(ses).get(`${origine}|notifiche`) : undefined;
  return scelta === true ? 'granted' : scelta === false ? 'denied' : 'default';
}

// Il controllo di Chromium dice concessi fotocamera, microfono, posizione e strumenti musicali anche a chi nessuno ha
// risposto: la pagina li legge «da chiedere» finché qui non c'è un sì (preload/stato-permessi.js, #1057).
const PARTI_CON_SI = new Set(['audio', 'video', 'posizione', 'strumenti']);
function siDato(ses, url, parte, wc = null) {
  const origine = origineWeb(url);
  return Boolean(origine && ses && PARTI_CON_SI.has(parte) && decisione(ses, wc, origine, parte) === true);
}

module.exports = {
  installa, negaTutto, rispondi, scaricamentoSenzaGesto, chiScarica, navigazioneDiFilo, passaScheda, PERMESSI_DA_CHAT, chiediScaricamenti, sitoDegliScaricamenti, SCARICAMENTI_FINESTRA_MS, seguiGesti, segniDi, gestoRecente, gestoPerUnAvviso, gestoEntro, gestoPer, gestoDellUtente, gestoPerFilo, GESTO_FILO_MS, tastoGiu, navigazioneDaGesto, scelteDi, dimentica, dimenticaSessione, nomeDaMostrare, statoNotifiche, siDato,
  carica, scelteRicordate, togliScelta, righeRicordate, togliPerChat, classifica, gestoDellaPagina, gestoSullaScheda, schermoVecchio, gestoPerUnaFinestra, gestoPerLaNavigazione, clicDiFilo, delClicDiFilo, attivazioneDiFilo, ereditaGesto,
  SOLO_COL_GESTO, soloSulVuoto, vestitaDiFilo, gestoDiFilo, segnoDiFilo, gestoSulloStrato, gestoNelloStrato, gestoSuFilo, aperturaScelta, azioneDellApertura, perUnaFinestra, aperturaDichiarata, gestoSu, sceltaDallUtente, chiediScrittura,
  chiediApp, parteFile, comeLaPagina, riquadroDiAltri, sitoDaMostrare,
  TIPI, SECONDO_L_ACCESSO, INNOCUI, NON_DISPONIBILI, GESTO_MS, TASTI_SENZA_GESTO, tastoPerLaPagina, inputDellUtente,_inAttesa: inAttesa,
  _usaDisco: (d) => { disco = () => d; },
  _usaAnnuncio: (fn) => { annuncia = fn; },
  _usaFontiSchermo: (f) => { fontiDelloSchermo = f; },
};
