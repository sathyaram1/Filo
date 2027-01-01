// Preload per le pagine web caricate dentro i tab del browser.
//
// Equivalente al "content script" Manifest V3 dell'estensione:
//   - inietta i CSS condivisi (theme, menu, popup, sidebar, highlight,
//     spellcheck, feedback)
//   - espone chrome.* dentro il mondo isolato del preload (NON in main world:
//     la pagina è codice non fidato; i content script girano qui)
//   - carica i moduli SN_* (shared) e i content script via require(): gira in
//     sandbox, impacchettato con tutto ciò che richiede (src/main/preloadPacchetto.js)
//
// contextIsolation è TRUE per queste pagine, quindi globalThis qui è isolato
// dal main world della pagina. Le scritture su globalThis NON sono visibili
// alla pagina, ma il DOM (document, window) è condiviso. Esattamente come
// in Chrome con i content script.

const { contextBridge, ipcRenderer, webFrame, webUtils } = require('electron');
const path = require('node:path');
// Ogni sorgente nel mondo della pagina va firmato: i suoi passi non finiscono negli errori della pagina (#1616.1).
const { firmato } = require('./sembraNativa.js');

// Prima di qualunque HTML scritto da Filo: la CSP della pagina non è la sua (#1122).
try { require('./mondo-esente.js')(webFrame); } catch (e) { console.error('[Filo CS] mondo esente', e); }

// Una pagina del computer ritrova quello che aveva salvato (#1905.5).
try { require('./memoria-locale.js').installa({ ipcRenderer, contextBridge }); } catch (e) { console.error('[Filo CS] memoria della pagina locale', e); }

// Prima di ogni ascoltatore: una pagina che si riscrive non spegne Filo (#686.1).
let riscrittura = null;
try { riscrittura = require('./riscrittura.js')(); } catch (e) { console.error('[Filo CS] riscrittura', e); }
let pezziAperti = null;
try { pezziAperti = require('./pezziAperti.js')((si) => ipcRenderer.send('filo:pezzi-aperti', si)); } catch (e) { console.error('[Filo CS] pezzi aperti', e); }

// Prima che nasca un riquadro: chi lo tocca mentre carica il suo indirizzo gli toglie il preload (#1560).
try {
  require(path.join(__dirname, '..', 'shared', 'riquadriInArrivo.js'));
  globalThis.SN_RIQUADRI_IN_ARRIVO.osserva(window);
} catch (e) { console.error('[Filo CS] riquadri in arrivo', e); }
// Uno della stessa origine toccato comunque arriva senza preload: Filo ve lo fa partire questo frame (#1438).
try { require('./riquadri-ospitati.js').installa({ ipcRenderer, webFrame, finestra: window, processo: process }); } catch (e) { console.error('[Filo CS] riquadri ospitati', e); }

// In ogni frame e da subito, anche nei riquadri che Filo non ha ancora montato: quello che l'utente scrive è suo (#810.8).
try {
  const immessi = require('./immessi-utente.js')(
    (n, testo, desde) => ipcRenderer.send('filo:immesso-utente', n, testo, desde),
    (si) => ipcRenderer.send('filo:immessi-in-attesa', si),
  );
  // Il main lo chiede prima di leggere il frame: la risposta parte prima della lettura, sullo stesso canale (#2641).
  if (immessi) ipcRenderer.on('filo:immessi-subito', () => { try { immessi.diTutto(); } catch (_) {} });
} catch (e) { console.error('[Filo CS] immessi', e); }

// ─── #405 — riquadri incorporati (iframe) ───────────────────────────────────
//
// Da quando la scheda usa nodeIntegrationInSubFrames, questo preload gira in
// OGNI frame: la pagina e ciascun riquadro incorporato (video, mappa, modulo,
// blocco commenti, post social). Prima girava solo nel frame principale, e
// dentro il riquadro Filo non esisteva: tasto destro morto, niente correttore,
// niente Spiegazione/Traduci, niente Incolla con la cronologia.
//
// Ma un riquadro NON è una pagina: caricare tutti i content script in ognuno
// significherebbe pagare decine di volte lo stesso prezzo su una pagina piena
// di pubblicità e widget, per frame che l'utente non tocca mai. Quindi:
//   - nel frame principale tutto resta com'era (caricamento al DOMContentLoaded);
//   - in un riquadro non si carica NIENTE finché l'utente non lo tocca davvero
//     (tasto destro, clic, tasto premuto, o una scorciatoia di Filo diretta a
//     quel frame). Alla prima interazione il riquadro monta l'intero Filo.
// Le funzioni di PAGINA (colore della scheda, segnali di attività, avviso del
// sito pericoloso, traduzione della pagina) restano appannaggio del frame
// principale: dentro un riquadro descriverebbero il rettangolo sbagliato.
// Il modulo cookie è l'eccezione (#754): vedi startCookiesInFrame più sotto.
const IS_SUBFRAME = (() => {
  try { return window.top !== window.self; } catch (_) { return true; }
})();

// #145 — le schede riaperte all'avvio non fanno partire i media da sole, o ripartono tutte
// insieme: il listener si installa prima della pagina e cade alla prima interazione.
if (process.argv.includes('--filo-suppress-autoplay')) {
  try {
    let active = true;
    const onPlay = (e) => {
      if (!active) return;
      const m = e.target;
      if (m && typeof m.pause === 'function') { try { m.pause(); } catch (_) {} }
    };
    document.addEventListener('play', onPlay, true);
    const release = () => {
      if (!active) return;
      active = false;
      document.removeEventListener('play', onPlay, true);
      for (const ev of ['pointerdown', 'keydown', 'click', 'touchstart']) {
        window.removeEventListener(ev, release, true);
      }
    };
    for (const ev of ['pointerdown', 'keydown', 'click', 'touchstart']) {
      window.addEventListener(ev, release, true);
    }
  } catch (_) { /* il blocco non deve MAI impedire il caricamento della pagina */ }
}

// #3491 — la scheda di un file video la veste il lettore di Filo (loadScripts): fino ad allora il video aspetta.
const DOCUMENTO_VIDEO = !IS_SUBFRAME && /^video\//i.test(document.contentType || '');
if (DOCUMENTO_VIDEO) try {
  globalThis.__snVideoInAttesa = require('./video-in-attesa.js')(document, { fermo: process.argv.includes('--filo-suppress-autoplay') });
} catch (e) { console.error('[Filo CS] video in attesa', e); }

// Va registrato prima degli script di pagina: certi siti fermano il contextmenu in capture,
// e a parità di fase vince chi si è registrato prima.
let contextMenuHandler = null;
// I siti col menu proprio (#975): la sonda va nel mondo della pagina prima dei suoi script. content.js dice, coi siti
// scelti nelle impostazioni, se qui il tasto destro va prima alla pagina; Shift allora porta al menu di Filo.
let MenuDelSito = null;
try { MenuDelSito = require('./menu-del-sito.js').crea({ webFrame, riserva: (clic) => menuDiRiserva(clic) }); } catch (e) { console.error('[Filo CS] menu del sito', e); }
let menuDelSitoPrima = () => false;
try {
  globalThis.__snMenuDelSito = MenuDelSito;
  globalThis.__snSetMenuDelSitoPrima = (fn) => { if (typeof fn === 'function') menuDelSitoPrima = fn; };
} catch (_) {}
function sitoPrima() {
  try { return !!MenuDelSito && menuDelSitoPrima() === true; } catch (_) { return false; }
}
// Ogni tasto destro dell'utente apre un menu: quello di Filo o, se non parte (guasto, pagina ancora in caricamento,
// Filo spento sul sito, Shift), quello di riserva del main, salvo che la pagina mostri il suo (#1122).
// `clic` è l'ora del gesto: il main la usa per accoppiarlo al suo `context-menu`, non a quello di un clic prima.
function menuDiRiserva(clic, motivo = '') {
  try { ipcRenderer.send('filo:menu-di-riserva', { clic, motivo: String(motivo || '').slice(0, 2000) }); } catch (_) {}
}
function riservaSeLaPaginaTace(e, clic) {
  setTimeout(() => { if (!e.defaultPrevented) menuDiRiserva(clic); }, 0);
}
function apriMenuDiFilo(e, clic = Date.now(), opzioni = undefined) {
  let esito;
  try { esito = contextMenuHandler(e, opzioni); } catch (err) { esito = Promise.reject(err); }
  Promise.resolve(esito).catch((err) => {
    console.error('[Filo CS] menu del tasto destro', err);
    menuDiRiserva(clic, (err && err.stack) || err || 'errore');
  });
}
try {
  globalThis.__snSetContextMenuHandler = (fn) => { contextMenuHandler = fn; };
  window.addEventListener('contextmenu', (e) => {
    // Solo il tasto destro dell'utente: uno fabbricato dallo script del sito aprirebbe il menu, e con lui
    // Incolla e la cronologia degli appunti, senza che l'utente l'abbia chiesto (#589.8).
    if (!e.isTrusted) return;
    const clic = Date.now();
    // Filo spento sul sito (#843): il clic è della pagina, e se lei tace il menu di riserva offre di riaccenderlo.
    if (globalThis.__snFiloSpento === true) { riservaSeLaPaginaTace(e, clic); return; }
    const prima = typeof contextMenuHandler === 'function' && sitoPrima();
    // Shift lascia l'evento alla pagina: se non mostra un menu suo, compare quello del browser. Sui siti dove il tasto
    // destro apre il loro menu, Shift è la strada per quello di Filo.
    if (e.shiftKey && !prima) {
      // Chi scavalca il menu di Filo (#1468): solo il conto, mai il sito.
      try { Promise.resolve(filoMessage({ type: 'contatori_evento', misura: 'menu-nativo', voce: 'shift_tasto_destro' })).catch(() => {}); } catch (_) {}
      riservaSeLaPaginaTace(e, clic);
      return;
    }
    if (prima && !e.shiftKey) {
      MenuDelSito.lasciaAllaPagina(e, (copia) => apriMenuDiFilo(copia, clic));
      return;
    }
    // Il sito non deve vedere il clic che apre il menu di Filo, nemmeno dal suo ascolto in cattura su window: se lo annulla,
    // il main non sa che l'utente ha aperto il menu e Incolla resta senza cronologia (#589.4). Chromium lo emette lo stesso.
    if (typeof contextMenuHandler === 'function') {
      apriMenuDiFilo(e, clic, prima ? { conMaiusc: true } : undefined);
      try { e.stopImmediatePropagation(); } catch (_) {}
      return;
    }
    if (!IS_SUBFRAME) { riservaSeLaPaginaTace(e, clic); return; }
    // #405 — primo tasto destro dentro un riquadro: i content script non sono
    // ancora montati (li montiamo solo all'uso). Montali ORA e rigioca questo
    // stesso clic appena l'handler è pronto, così il primo tentativo apre il
    // menu invece di andare perso — l'utente non deve cliccare due volte.
    try { e.stopImmediatePropagation(); } catch (_) {}
    replayContextMenu(e, clic);
    ensureContentScripts();
  }, { capture: true });
} catch (_) { /* il bridge non deve MAI impedire il caricamento della pagina */ }

// Un tasto, un inserimento, un incolla o un trascinamento in un riquadro chiuso di Filo li prende Filo prima di ogni
// script del sito, anche in cattura (#1071, #1509): per questo l'ascolto nasce qui, a document_start. Li smista
// SN_FILO_UI.eventoNelRiquadro; i tipi sono i suoi EVENTI_DEL_RIQUADRO (sentinella in tests/unit/filoUi.test.mjs).
try {
  for (const tipo of ['keydown', 'keypress', 'keyup', 'beforeinput', 'input', 'compositionstart', 'compositionupdate',
    'compositionend', 'paste', 'dragstart', 'drop', 'textInput']) {
    const ascolto = (e) => {
      const UI = globalThis.SN_FILO_UI;
      // L'Esc va prima a ogni ascolto di Filo: un sito che lo ferma sulla finestra lasciava aperto il riquadro (#859).
      if (tipo === 'keydown' && e.key === 'Escape') { escPrimaAFilo(e, ascolto, UI); return; }
      if (UI && typeof UI.eventoNelRiquadro === 'function') UI.eventoNelRiquadro(e);
    };
    window.addEventListener(tipo, ascolto, { capture: true });
  }
} catch (_) { /* il bridge non deve MAI impedire il caricamento della pagina */ }

// Solo il tasto dell'utente, o quello che il main ci consegna sopra lo schermo pieno del sito: uno fabbricato dal sito
// fa il giro di sempre.
function escPrimaAFilo(e, ascolto, UI) {
  try {
    if (!riscrittura || typeof riscrittura.anticipa !== 'function') return;
    if (!e.isTrusted && !(UI && typeof UI.veroONostro === 'function' && UI.veroONostro(e))) return;
    if (riscrittura.anticipa(e, ascolto)) e.stopImmediatePropagation();
  } catch (_) {}
}

// Riscritto il documento, i suoi ascolti vengono prima dei nostri e il primo qui sopra non è più primo (#859.1): l'Esc lo
// prende il main e lo manda qui, ai nostri ascolti; se nessuno lo ferma torna alla pagina (src/main/escAiPezziDiFilo.js).
// Non è segnato come nostro: il primo ascolto, che lo anticiperebbe una seconda volta, lo lascia passare.
ipcRenderer.on('filo:esc-dal-main', (_event, giro, mod) => {
  let usato = false;
  try {
    const con = new Set(Array.isArray(mod) ? mod : []);
    const tasto = new KeyboardEvent('keydown', {
      key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true, composed: true,
      shiftKey: con.has('shift'), ctrlKey: con.has('control'), altKey: con.has('alt'), metaKey: con.has('meta'),
    });
    if (riscrittura && typeof riscrittura.anticipa === 'function') usato = riscrittura.anticipa(tasto, null);
  } catch (_) {}
  // Prima della risposta: il pezzo chiuso da questo Esc non tiene al main l'Esc dopo.
  try { pezziAperti?.ricontrolla(); } catch (_) {}
  try { ipcRenderer.send('filo:esc-usato', giro, !!usato); } catch (_) {}
});

// Il clic destro si rigioca, in copia, quando l'handler vero è pronto; un gesto dato intanto lo scarta senza menu.
// L'ascolto dei gesti nasce qui, prima degli script del sito, che in cattura potrebbero fermarli.
let tastoDestroInAttesa = null;
if (IS_SUBFRAME) {
  try { tastoDestroInAttesa = require('./menu-del-sito.js').tastoDestroInAttesa(window); } catch (e) { console.error('[Filo CS] tasto destro in attesa', e); }
}
function replayContextMenu(e, clic) {
  const { RIGIOCO_MS } = require('./menu-del-sito.js');
  const attesa = tastoDestroInAttesa;
  if (!attesa) { menuDiRiserva(clic); return; }
  const mio = attesa.tieni(e);
  const tick = () => {
    if (!attesa.ancora(mio)) return;
    if (globalThis.__snFiloSpento === true) { attesa.prendi(); menuDiRiserva(clic); return; }
    if (typeof contextMenuHandler === 'function') {
      const copia = attesa.prendi();
      if (copia) apriMenuDiFilo(copia, clic); else menuDiRiserva(clic);
      return;
    }
    if (Date.now() - mio.alle > RIGIOCO_MS) { attesa.prendi(); menuDiRiserva(clic); return; }
    setTimeout(tick, 16);
  };
  setTimeout(tick, 16);
}

// Modalità zoom con la rotella (clic centrale) e zoom con Ctrl/Cmd: vedi
// wheel-zoom.js. Zoom e riquadro sono della scheda intera e stanno nel frame
// principale; un riquadro incorporato gli passa solo i gesti (#686.1).
if (!IS_SUBFRAME) {
  try { require('./wheel-zoom.js')(webFrame, { pageZoom: true, ipcRenderer }); } catch (e) { console.error('[Filo CS] wheel-zoom', e); }
} else {
  try { require('./wheel-zoom.js').riquadro(webFrame, { ipcRenderer }); } catch (e) { console.error('[Filo CS] wheel-zoom riquadro', e); }
}

// In ogni frame, riquadri compresi: il tasto arriva solo al frame che ha il fuoco.
try { require('./cmd-freccia.js')(window, ipcRenderer); } catch (e) { console.error('[Filo CS] cmd-freccia', e); }
try { require('./trascina-bordo.js')(window, ipcRenderer); } catch (e) { console.error('[Filo CS] trascina-bordo', e); }

// Quello che il frame principale deve sapere prima degli script della pagina (fingerprint, pubblicità, cookie, permessi)
// arriva in una chiamata sincrona sola: la pagina resta ferma finché non risponde (#1093). Lato main: ipc.js.
let GATE_PUBBLICITA = '';
const AVVIO = (() => {
  if (IS_SUBFRAME) return null;
  try {
    const loc = (typeof window !== 'undefined' && window.location && window.location.href) || '';
    if (!/^https?:/i.test(loc)) return null;
    GATE_PUBBLICITA = require('./nascondi-pubblicita.js').attributoDelBlocco();
    return ipcRenderer.sendSync('filo:avvio-pagina', loc, GATE_PUBBLICITA) || {};
  } catch (_) { return {}; }
})();

// ─── Protezione anti-fingerprinting ────────────────────────────────────────
//
// Inietta nel MAIN WORLD (prima degli script di pagina) gli override di
// canvas/WebGL/audio che aggiungono rumore deterministico per-sito ai segnali
// ad alta entropia. Il seed arriva SINCRONO dal main (HMAC col master secret),
// così il secret non tocca mai il mondo non fidato della pagina. Solo http(s);
// se la protezione è spenta (livello 0) non iniettiamo nulla.
// Un riquadro la riceve, col seme della pagina principale, se è del suo stesso sito o è contenuto suo (srcdoc,
// data:, blob:): lo decide il main dal frame che chiede (#798). I widget di altri siti restano come sono, scelta a sé
// (#405). Un riquadro fuori dall'elenco dei documenti col preload (vie-dei-riquadri.js) lo prepara la guardia della
// pagina (fingerprint-guard.js): una regola sola, o un documento avrebbe due guardie o nessuna.
try {
  const loc = (typeof window !== 'undefined' && window.location && window.location.href) || '';
  if (IS_SUBFRAME ? require('./vie-dei-riquadri.js').RE_CON_PRELOAD.test(loc) : /^https?:/i.test(loc)) {
    // Il frame principale l'ha già nella risposta di avvio; un riquadro la chiede da sé.
    const cfg = (IS_SUBFRAME ? ipcRenderer.sendSync('filo:fp-config', loc, { riquadro: true }) : (AVVIO && AVVIO.fp))
      || { level: 0, seed: 0 };
    if (cfg && cfg.level > 0) {
      // Un riquadro della stessa origine chiede prima la guardia della finestra che lo contiene: se gliela monta lei,
      // le due finestre condividono ciò che sanno dei canvas (fingerprint-guard.js, alCanale). Alla finestra, non al suo
      // elemento: dentro un'ombra la richiesta arriverebbe dall'ospite dell'ombra, e nessuno la riconoscerebbe.
      let unito = false;
      if (IS_SUBFRAME && cfg.canale) {
        try {
          if (window.frameElement) unito = !window.parent.dispatchEvent(new MessageEvent(cfg.canale, { cancelable: true, source: window }));
        } catch (_) { unito = false; }
      }
      if (!unito) {
        const { buildGuardSource } = require('./fingerprint-guard.js');
        webFrame.executeJavaScript(firmato(buildGuardSource(cfg.seed, cfg.level, cfg.canale, cfg.sonda, cfg.esenti)), false).catch(() => {});
      }
    }
  }
} catch (e) { /* la protezione non deve MAI bloccare il caricamento della pagina */ }

// Il mondo della pagina come in Chrome (passkey condizionale in sospeso, passkey del telefono dal QR; window.chrome
// arriva coi corpi dei riquadri vuoti, qui sotto): regole in preload/mondo-chrome.js. In ogni frame http(s), finestrelle
// di accesso comprese, prima degli script del sito.
try {
  const loc = (typeof window !== 'undefined' && window.location && window.location.href) || '';
  if (/^https?:/i.test(loc)) webFrame.executeJavaScript(firmato(require('./mondo-chrome.js').buildSource()), false).catch(() => {});
} catch (_) { /* mai bloccare il caricamento */ }

// Il testo mandato su un collegamento sempre aperto e a cui il server ha risposto è arrivato al sito (#824.4): la sonda
// sta in preload/collegamento-aperto.js, il nome del suo evento lo legge content.js. In ogni frame http(s).
try {
  const loc = (typeof window !== 'undefined' && window.location && window.location.href) || '';
  if (/^https?:/i.test(loc)) require('./collegamento-aperto.js').installa({ webFrame });
} catch (_) { /* mai bloccare il caricamento */ }

// #1660 — l'audio che la pagina suona fuori dal documento (il vocale di WhatsApp Web), per «Trascrivi» e per
// «rimettimi la musica» (#1686.2): la sonda sta in preload/media-staccati.js, il nome del suo evento lo legge actions.js.
// In ogni frame http(s).
try {
  const loc = (typeof window !== 'undefined' && window.location && window.location.href) || '';
  const sonda = /^https?:/i.test(loc) ? require('./media-staccati.js').installa({ webFrame, ipcRenderer }) : null;
  // #2406 — il volume e l'uscita di questa scheda sola, dall'app Volume della home e dalla chat; anche un file aperto.
  if (/^(https?|file):/i.test(loc)) require('./volume-scheda.js').installa({ ipcRenderer, window, evento: sonda && `${sonda}-lettore` });
} catch (_) { /* mai bloccare il caricamento */ }

// #1974 — le pubblicità di YouTube tolte prima che partano, in ogni frame di YouTube (anche i video incorporati), prima
// degli script del sito; la guardia rimanda al solo «Salta» quando le regole non reggono. Regole in preload/youtube-guardia.js.
try {
  const loc = (typeof window !== 'undefined' && window.location && window.location.href) || '';
  if (/^https?:/i.test(loc)) require('./youtube-guardia.js').avvia({ ipcRenderer, webFrame, window, href: loc });
} catch (_) { /* mai bloccare il caricamento */ }

// Gli alberi chiusi dei componenti del sito, per l'avviso della traduzione (#472): regole in preload/ombre-chiuse.js.
// In ogni frame http(s): un riquadro incorporato ha i suoi componenti, e lì si giudicano come nella pagina.
try {
  const loc = (typeof window !== 'undefined' && window.location && window.location.href) || '';
  if (/^https?:/i.test(loc)) require('./ombre-chiuse.js').installa({ webFrame });
} catch (_) { /* mai bloccare il caricamento */ }

// Prima di chi guarda la pagina da sé: il colore della scheda, i banner dei cookie, la pubblicità bloccata.
try {
  require('../shared/aStileFatto.js');
  globalThis.SN_A_STILE_FATTO.mondoDellaPagina(require('./misura-nella-pagina.js').installa({ webFrame }));
} catch (e) { console.error('[Filo CS] aStileFatto', e); }

// #576 — i riquadri della pubblicità che il blocco di rete lascia vuoti o che il sito serve da sé: regole in preload/nascondi-pubblicita.js.
// Ciò che il blocco ferma si chiude in ogni frame, riquadri compresi: lì può stare l'annuncio.
try {
  const nascondi = require('./nascondi-pubblicita.js');
  nascondi.chiudiBloccati({ ipcRenderer, webFrame });
  const loc = (typeof window !== 'undefined' && window.location && window.location.href) || '';
  if (!IS_SUBFRAME && /^https?:/i.test(loc)) nascondi({ ipcRenderer, webFrame, href: loc, gate: GATE_PUBBLICITA, risposta: AVVIO && AVVIO.adblock });
} catch (e) { /* come sopra: mai bloccare il caricamento */ }

// #1277.1 — il segnaposto dei riquadri di un sito della lista dei bloccati, in ogni frame che ne ospita uno.
try { require('./riquadroBloccato.js')({ ipcRenderer }); } catch (_) { /* mai bloccare il caricamento */ }

// Banner dei cookie e «Resta connesso»: la memoria della pagina prima dei suoi script (preload/memoria-del-sito.js).
if (!IS_SUBFRAME) try {
  const loc = (typeof window !== 'undefined' && window.location && window.location.href) || '';
  if (/^https?:/i.test(loc)) require('./memoria-del-sito.js').sistemaMemoria(window, AVVIO && AVVIO.cookie);
} catch (e) { /* come sopra: mai bloccare il caricamento */ }

// #1986 — la pagina costruita prima del clic: Filo ci si monta quando l'utente la apre (preload/pagina-al-buio.js).
let alBuio = { dopo: (fn) => fn() };
try {
  alBuio = require('./pagina-al-buio.js').crea({ ipcRenderer, finestra: window, argomenti: process.argv, sottoriquadro: IS_SUBFRAME });
} catch (e) { console.error('[Filo CS] pagina al buio', e); }

// Nel mondo della pagina, e nei riquadri vuoti che lei si crea (#1057, regole in preload/riquadri-vuoti.js): GPC, lo schermo
// alla maniera vecchia fa la domanda di sempre e poi riceve un no, senza far morire la scheda (#586, preload/
// schermo-vecchio.js; un avviso finto della pagina fa negare solo la sua prossima domanda), e nel frame principale i
// permessi mai decisi si leggono «da chiedere» (#591, preload/stato-permessi.js).
try {
  const loc = (typeof window !== 'undefined' && window.location && window.location.href) || '';
  if (!/^(filo|devtools):/i.test(loc)) {
    const { buildSchermoVecchioCorpo, EVENTO_SCHERMO_VECCHIO } = require('./schermo-vecchio.js');
    const { buildRiquadriVuotiSource } = require('./riquadri-vuoti.js');
    const corpi = [buildSchermoVecchioCorpo()];
    if (alBuio.corpo) corpi.push(alBuio.corpo);
    // window.chrome uguale nella pagina e nei riquadri vuoti che si crea (#1616.1); un srcdoc ha il preload suo.
    if (/^https?:/i.test(loc) || (IS_SUBFRAME && /^about:srcdoc$/i.test(loc))) corpi.push(require('./mondo-chrome.js').buildChromeCorpo());
    // GPC dal primo script in ogni frame (#753, preload/gpc.js): il frame principale l'ha nella risposta di avvio.
    if (/^(https?|blob|data|about):/i.test(loc)) {
      const gpc = AVVIO && !IS_SUBFRAME ? AVVIO.gpc : ipcRenderer.sendSync('filo:gpc', loc);
      if (gpc === true) corpi.push(require('./gpc.js').buildGpcCorpo());
      // Embed di YouTube senza cookie aggiunti da script, e il canale coi lettori deviati (#755, preload/youtube-nocookie.js).
      const yt = AVVIO && !IS_SUBFRAME ? AVVIO.youtubeCanale : ipcRenderer.sendSync('filo:youtube-canale', loc);
      if (yt === true) corpi.push(require('./youtube-nocookie.js').buildYouTubeCorpo());
    }
    const ascolti = [[EVENTO_SCHERMO_VECCHIO, () => { try { ipcRenderer.sendSync('filo:schermo-vecchio'); } catch (_) {} }]];
    // L'elenco dei dispositivi aspetta mentre Filo porta il suono altrove (#2406): il nome dell'evento è segreto, o la
    // pagina direbbe «ho finito» al posto suo.
    if (/^(https?|file|blob):|^about:srcdoc$/i.test(loc)) {
      const nome = `x${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
      corpi.push(require('./nomi-uscite.js').buildNomiUsciteCorpo(nome));
      ascolti.push([nome, (e) => {
        let si = true;
        try { si = ipcRenderer.sendSync('filo:volume-legge', true) !== false; } catch (_) {}
        if (si) e.preventDefault();
      }], [`${nome}-fine`, () => { try { ipcRenderer.send('filo:volume-legge', false); } catch (_) {} }]);
      // Il microfono, la fotocamera o lo schermo accesi dalla pagina: finché lo sono Filo non si chiude da solo (#4296).
      let accesa = false;
      const riferisci = (v) => { accesa = v; try { ipcRenderer.send('filo:ripresa', v); } catch (_) {} };
      corpi.push(require('./tracce-vive.js').buildTracceViveCorpo(`${nome}-ripresa`));
      ascolti.push([`${nome}-ripresa`, (e) => riferisci(e.detail === true)], ['pagehide', () => { if (accesa) riferisci(false); }]);
    }
    // La diagnostica delle passkey (#1608, preload/diagnosi-passkey.js): spenta, qui non entra niente.
    const passkey = require('./diagnosi-passkey.js');
    const modoPasskey = passkey.modoDiagnosiPasskey(process.env[passkey.VARIABILE_PASSKEY]);
    if (modoPasskey && /^(https?|blob):/i.test(loc)) {
      corpi.push(passkey.buildPasskeyCorpo(modoPasskey));
      ascolti.push([passkey.EVENTO_PASSKEY, (e) => {
        try { if (typeof e.detail === 'string') ipcRenderer.send('filo:passkey-diagnosi', e.detail.slice(0, 32768)); } catch (_) {}
      }]);
    }
    // Anche un documento blob è la pagina del sito che l'ha creato (#591, giro 20). Un riquadro della stessa origine,
    // srcdoc compreso, legge come la pagina (#1057.4): per gli altri il main risponde null, e lì resta Chromium.
    let statoPermessi = null;
    const dellaPagina = !IS_SUBFRAME && /^(https?|blob):/i.test(loc);
    if (dellaPagina || (IS_SUBFRAME && /^(https?|blob):|^about:srcdoc$/i.test(loc))) {
      // Un documento blob non ha fatto la chiamata d'avvio, un riquadro nemmeno: chiedono da soli.
      try { statoPermessi = AVVIO ? AVVIO.permessi : ipcRenderer.sendSync('filo:permessi-stato', loc); } catch (_) {}
      if (dellaPagina && !statoPermessi) statoPermessi = {};
    }
    if (statoPermessi) try {
      const { buildStatoPermessiCorpo, SCRITTURA, SCRITTURA_FINE, SCRITTURA_NIENTE, SI_DATO, PARTI_LETTE } = require('./stato-permessi.js');
      corpi.push(buildStatoPermessiCorpo(statoPermessi));
      // La pagina chiede di scrivere su un file che ha già; a risposta data rilegge il permesso da Chromium (#1069).
      // Il dettaglio è «numero, tipo, nome» della maniglia: la risposta torna col numero di chi ha chiesto (#1069.2).
      ascolti.push([SCRITTURA, (e) => {
        let n = '';
        let chi = null;
        try {
          const p = String(e.detail == null ? '' : e.detail).split('\n');
          if (p.length >= 3 && /^\d{1,12}$/.test(p[0])) { n = p[0]; chi = { cartella: p[1] === 'directory', nome: p.slice(2).join('\n') }; }
        } catch (_) {}
        ipcRenderer.invoke('filo:permessi-scrittura', chi).catch(() => null)
          .then((r) => window.dispatchEvent(new Event((r === null ? SCRITTURA_NIENTE : SCRITTURA_FINE) + (n ? `:${n}` : ''))));
      }]);
      for (const parte of new Set(Object.values(PARTI_LETTE))) {
        ascolti.push([SI_DATO + parte, (e) => { try { if (ipcRenderer.sendSync('filo:permessi-si', parte) === true) e.preventDefault(); } catch (_) {} }]);
      }
    } catch (_) {}
    // La riscrittura da capo (document.open) toglie gli ascolti della finestra: si rimettono.
    const ascolta = () => { for (const [tipo, f] of ascolti) window.addEventListener(tipo, f, true); };
    ascolta();
    new MutationObserver(ascolta).observe(document, { childList: true });
    // Senza gesto: con `true` la pagina riceverebbe un clic mai fatto.
    webFrame.executeJavaScript(firmato(buildRiquadriVuotiSource(corpi)), false).catch(() => {});
  }
} catch (e) { /* come sopra: mai bloccare il caricamento */ }

// ─── chrome.* shim per i content script ────────────────────────────────────
//
// Gira nel preload context (mondo isolato), invisibile alla pagina. I content
// script importati sotto useranno questo chrome via globalThis.

let streamCounter = 0;

const filoMessage = (msg) => ipcRenderer.invoke('filo:message', msg);

// Una pagina aperta dal computer trova il web chiuso dalla sua CSP (fileDelComputer.js): il main lo dice all'utente.
if (location.protocol === 'file:') {
  document.addEventListener('securitypolicyviolation', (e) => {
    const u = String((e && e.blockedURI) || '');
    if (/^(?:https?|wss?):/i.test(u)) { try { ipcRenderer.send('filo:senza-rete', u); } catch (_) {} }
  }, { passive: true });
}

// Le conferme di Filo su un sito le disegna il main sopra la scheda, fuori dal documento
// che il sito può ridisegnare (#592.6): SN_CONFIRM_UI manda qui la domanda. Ai tasti che
// l'utente batte sul popup mentre scriveva risponde il suo campo, in questo frame.
const tastiConferme = new Map();
let seqConferme = 0;
ipcRenderer.on('filo:conferma-tasto', (_event, d) => {
  const suTasto = d && tastiConferme.get(d.id);
  if (suTasto) suTasto(d.tasto);
});
globalThis.SN_CONFERMA_FUORI = (richiesta, suTasto, segnale) => {
  const id = ++seqConferme;
  tastiConferme.set(id, suTasto);
  const ritira = () => ipcRenderer.send('filo:conferma-ritira', { id });
  const ascolta = segnale && typeof segnale.addEventListener === 'function';
  if (ascolta) segnale.addEventListener('abort', ritira, { once: true });
  return ipcRenderer.invoke('filo:conferma', { ...richiesta, id }).finally(() => {
    tastiConferme.delete(id);
    if (ascolta) segnale.removeEventListener('abort', ritira);
  });
};
// ─── #664 — il collegamento d'invito cliccato dentro Filo ──────────────────
// `filo://invito/<codice>` non è una pagina: da fuori lo consegna il sistema e
// Filo riscatta. Dentro Filo lo stesso clic deve fare lo stesso, ma solo un
// clic VERO: una pagina che lo spinge da sé non riscatta niente (il main la
// ferma). Il tipo è letterale: qui SN_MSG non c'è ancora.
try {
  const INVITO = /^filo:\/*invito(?:[/?#]|$)/i;
  const suInvito = (e) => {
    if (!e.isTrusted || (e.type === 'click' ? e.button !== 0 : e.button !== 1)) return;
    const a = (e.composedPath ? e.composedPath() : []).find((n) => n && typeof n.href === 'string' && /^(A|AREA)$/.test(n.tagName));
    if (!a || !INVITO.test(a.href)) return;
    e.preventDefault();
    filoMessage({ type: 'wallet_invite_open', link: a.href }).catch(() => {});
  };
  window.addEventListener('click', suInvito, true);
  window.addEventListener('auxclick', suInvito, true);
} catch (_) { /* mai bloccare il caricamento della pagina */ }

const broadcastListeners = new Set();
// #407 — messaggi che devono SVEGLIARE un riquadro: senza, resterebbe in lingua originale
// sotto un avviso che dice «fatto». Valore letterale: qui SN_MSG non è ancora caricato.
// Una scheda trascinata sopra il riquadro (#2084) lo sveglia: il suo campo la deve poter ricevere. Una combinazione di
// tasti (#2556): la manda il main a quello sotto il puntatore. Lo screenshot del feedback (#2116.3) pure: chi dorme non
// risponderebbe, e un campo non misurato lascia grigio ogni riquadro.
const WAKE_BROADCASTS = new Set(['frame_translate', 'scheda_trascinata', 'combinazione_esegui', 'riquadro_segreti']);

// #503 — il giudizio di chi ospita il riquadro, arrivato per lettera dalla finestra madre (translatePage.js lo
// scrive con la stessa chiave). Un riquadro che lei non vede non si sveglia, non risponde al conto e non si paga.
const VERDETTO_ATTESA_MS = 1500;
const verdettiRiquadro = new Map();
const inAttesaDiVerdetto = new Set();
// Anche quelli dentro un riquadro riempito dalla pagina (about:, srcdoc): lì non c'è un Filo che passi parola.
function riquadriFigli() {
  const out = [];
  const docs = [document];
  while (docs.length && out.length < 500) {
    let lista = [];
    try { lista = Array.from(docs.pop().querySelectorAll('iframe, frame')); } catch (_) {}
    for (const f of lista) {
      out.push(f);
      const R = globalThis.SN_RIQUADRI_IN_ARRIVO;
      try {
        const w = R && R.finestra(f);
        const d = w && w.location.protocol === 'about:' ? R.documento(f) : null;
        if (d) docs.push(d);
      } catch (_) {}
    }
  }
  return out;
}
// Il giudizio arriva da chi ha un Filo e mi vede: la madre, o un antenato quando fra noi c'è solo un riquadro riempito
// dalla pagina, che un Filo non ce l'ha.
function daUnAntenato(src) {
  try {
    for (let w = window.parent, hops = 0; w && hops < 16; hops++) {
      if (src === w) return true;
      if (w === w.parent) break;
      w = w.parent;
    }
  } catch (_) {}
  return false;
}
if (IS_SUBFRAME) try {
  window.addEventListener('message', (e) => {
    const d = e && e.data;
    if (!d || typeof d !== 'object' || d.filoFrameVerdict !== 1 || !daUnAntenato(e.source)) return;
    const runId = typeof d.runId === 'string' ? d.runId.slice(0, 64) : '';
    if (!runId) return;
    const visto = d.visible === true;
    verdettiRiquadro.delete(runId);
    // Nascosto ma da tradurre in sottofondo (D61): si sveglia, e lo dice nel conto come fuori conto.
    // `n`: il numero con cui chi mi ospita mi riconoscerà nella risposta (#1290.6).
    verdettiRiquadro.set(runId, { visto, fuoriConto: visto && d.fuoriConto === true, n: Number(d.n) || 0 });
    if (verdettiRiquadro.size > 20) verdettiRiquadro.delete(verdettiRiquadro.keys().next().value);
    // Nascosto io, nascosti quelli dentro di me: nessuno qui dentro può farsi vedere.
    if (!visto) {
      for (const f of riquadriFigli()) {
        try { globalThis.SN_RIQUADRI_IN_ARRIVO?.finestra(f)?.postMessage({ filoFrameVerdict: 1, runId, visible: false }, '*'); } catch (_) {}
      }
    }
    for (const fn of inAttesaDiVerdetto) fn();
  });
} catch (_) { /* mai bloccare il caricamento della pagina */ }

// Senza un giudizio entro l'attesa (chi ospita non ha Filo dentro) vale quello di prima: si traduce.
function conVerdetto(runId, fn) {
  if (verdettiRiquadro.has(runId)) { fn(verdettiRiquadro.get(runId)); return; }
  let fatto = false;
  const chiudi = (visto) => {
    if (fatto) return;
    fatto = true;
    inAttesaDiVerdetto.delete(guarda);
    clearTimeout(timer);
    fn(visto);
  };
  const guarda = () => { if (verdettiRiquadro.has(runId)) chiudi(verdettiRiquadro.get(runId)); };
  const timer = setTimeout(() => chiudi({ visto: true, fuoriConto: false }), VERDETTO_ATTESA_MS);
  inAttesaDiVerdetto.add(guarda);
}

ipcRenderer.on('filo:broadcast', (_event, msg) => {
  if (IS_SUBFRAME && msg && msg.type === 'frame_translate' && msg.mode !== 'restore') {
    conVerdetto(String(msg.runId || ''), (v) => {
      if (v.visto) consegnaBroadcast(Object.assign({}, msg, v.fuoriConto ? { fuoriConto: true } : {}, v.n ? { n: v.n } : {}));
    });
    return;
  }
  consegnaBroadcast(msg);
});

function consegnaBroadcast(msg) {
  const deliver = () => {
    for (const fn of broadcastListeners) {
      try { fn(msg, { id: 'filo-desktop' }, () => {}); } catch (e) { console.warn('[Filo CS] listener err', e); }
    }
  };
  const type = msg && msg.type;
  // Il ritorno all'originale non sveglia: un riquadro che dorme non ha tradotto. Né una luce che si spegne.
  const wakes = WAKE_BROADCASTS.has(type) && msg.mode !== 'restore' && msg.fase !== 'esci';
  // Svegliato ma non ancora pronto: anche i messaggi che seguono il primo aspettano i suoi ascoltatori.
  if (IS_SUBFRAME && wakes && (!contentScriptsStarted || !contenutiPronti())) {
    ensureContentScripts();
    waitForContentScripts(deliver);
    return;
  }
  deliver();
}

const chromeShim = {
  runtime: {
    id: 'filo-desktop',
    lastError: null,
    sendMessage: (msg, callback) => {
      const p = filoMessage(msg);
      if (typeof callback === 'function') {
        p.then((r) => { try { callback(r); } catch (_) {} },
               (err) => { try { callback({ ok: false, error: err.message }); } catch (_) {} });
        return undefined;
      }
      return p;
    },
    onMessage: {
      addListener(fn) { broadcastListeners.add(fn); },
      removeListener(fn) { broadcastListeners.delete(fn); },
    },
    connect: ({ name } = {}) => {
      let onMessage = null;
      let onDisconnect = null;
      let active = null;
      return {
        name: name || 'unknown',
        postMessage(msg) {
          if (msg?.type !== 'start') return;
          const requestId = `s${Date.now()}_${++streamCounter}`;
          const offMeta = (_e, data) => onMessage && onMessage({ type: 'meta', ...data });
          const offDelta = (_e, data) => onMessage && onMessage({ type: 'delta', delta: data.delta });
          // #273 — reset: provider caduto a metà, i delta accumulati si buttano.
          const offReset = () => onMessage && onMessage({ type: 'reset' });
          const offDone = (_e, data) => {
            cleanup();
            if (onMessage) onMessage({ type: 'done', ...data });
            if (onDisconnect) onDisconnect();
          };
          const offError = (_e, data) => {
            cleanup();
            // Tutto quello che il main ha detto sull'errore, non i due campi
            // che servivano ieri: chi mostra l'errore ne ha bisogno per
            // ricomporre la frase già scritta per l'utente (#663).
            if (onMessage) onMessage({ type: 'error', ...data });
            if (onDisconnect) onDisconnect();
          };
          const cleanup = () => {
            ipcRenderer.removeListener(`ai-stream:${requestId}:meta`, offMeta);
            ipcRenderer.removeListener(`ai-stream:${requestId}:delta`, offDelta);
            ipcRenderer.removeListener(`ai-stream:${requestId}:reset`, offReset);
            ipcRenderer.removeListener(`ai-stream:${requestId}:done`, offDone);
            ipcRenderer.removeListener(`ai-stream:${requestId}:error`, offError);
          };
          ipcRenderer.on(`ai-stream:${requestId}:meta`, offMeta);
          ipcRenderer.on(`ai-stream:${requestId}:delta`, offDelta);
          ipcRenderer.on(`ai-stream:${requestId}:reset`, offReset);
          ipcRenderer.on(`ai-stream:${requestId}:done`, offDone);
          ipcRenderer.on(`ai-stream:${requestId}:error`, offError);
          ipcRenderer.invoke('ai-stream:start', { requestId, action: msg.action, payload: msg.payload });
          active = { abort: () => { ipcRenderer.send('ai-stream:abort', { requestId }); cleanup(); } };
        },
        onMessage: { addListener: (fn) => { onMessage = fn; } },
        onDisconnect: { addListener: (fn) => { onDisconnect = fn; } },
        disconnect() { if (active) active.abort(); },
      };
    },
    getURL: (rel) => 'filo://' + String(rel || '').replace(/^\/+/, ''),
    openOptionsPage: () => filoMessage({ type: 'open_options' }),
  },
  storage: {
    local: {
      get(keys, callback) {
        const p = filoMessage({ type: '_storage:get', keys }).then(r => r?.value || {});
        if (typeof callback === 'function') {
          p.then(v => { try { callback(v); } catch (_) {} })
           .catch(() => { try { callback({}); } catch (_) {} });
          return;
        }
        return p;
      },
      async set(obj) { await filoMessage({ type: '_storage:set', obj }); },
      async remove(keys) { await filoMessage({ type: '_storage:remove', keys }); },
    },
    onChanged: {
      addListener(fn) {
        broadcastListeners.add((m) => {
          if (m?.type === '_storage:changed') {
            try { fn(m.changes, 'local'); } catch (_) {}
          }
        });
      },
    },
  },
};

// Un collegamento diretto a un audio: la pagina che Chromium ci fa intorno è solo il suo lettore, Filo apre il proprio (#3492).
// Costruita prima del clic non è ancora una scheda: lo dice quando si accende.
if (!IS_SUBFRAME && /^audio\//i.test(document.contentType || '')) alBuio.dopo(() => { try { ipcRenderer.send('filo:audio-diretto', document.contentType); } catch (_) {} });

globalThis.chrome = chromeShim;
globalThis.self = globalThis; // i moduli IIFE controllano `self` come fallback

// Prima degli script della pagina: un'immagine lasciata dove la pagina non la vuole va all'Aiuto (#1623). Il pannello
// vive nel frame principale: da un riquadro, che Filo forse non l'ha ancora montato, le immagini lette passano dal main.
try {
  require(path.join(__dirname, '..', 'shared', 'tipiImmagine.js'));
  const leggi = (f) => new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(typeof r.result === 'string' ? r.result : '');
    r.onerror = () => ok('');
    r.readAsDataURL(f);
  });
  // #1623.1 — un'immagine della pagina che parte verso una chat di Filo si scarica per conto di questa scheda.
  window.addEventListener('dragstart', (e) => {
    const t = e.isTrusted && typeof e.composedPath === 'function' ? e.composedPath()[0] : null;
    if (!t || t.localName !== 'img') return;
    const url = String(t.currentSrc || t.src || '');
    if (/^https?:\/\//i.test(url)) { try { ipcRenderer.send('filo:trascino-immagine', url); } catch (_) {} }
  }, true);
  const percorsoDi = (f) => webUtils.getPathForFile(f);
  require('./rilascio-file.js')(window, IS_SUBFRAME ? {
    ipc: ipcRenderer, percorsoDi,
    pronta: () => true,
    consegna: async (files) => {
      const voci = [];
      for (const f of files) {
        if (!globalThis.SN_TIPI_IMMAGINE.eImmagine(f)) { voci.push({ nome: f.name || '', altro: true }); continue; }
        const dataUrl = await leggi(f);
        if (dataUrl) voci.push({ nome: f.name || '', dataUrl });
      }
      if (voci.length) { try { ipcRenderer.send('filo:rilascio-riquadro', voci); } catch (_) {} }
    },
  } : {
    ipc: ipcRenderer, percorsoDi,
    pronta: () => globalThis.SN_SIDEBAR?.accoglieRilascio?.() === true,
    consegna: (files, come) => globalThis.SN_SIDEBAR.allega(files, come),
    pannello: (t) => globalThis.SN_SIDEBAR?.contiene?.(t) === true,
    nelPannello: (e) => globalThis.SN_SIDEBAR?.rilascio?.(e),
  });
} catch (e) { console.error('[Filo CS] rilascio', e); }

// Il gesto che vale per finestre e schermo pieno lo dice solo questo ascolto, in ogni frame, prima della pagina: è
// l'unico a sapere se l'input è caduto sull'interfaccia di Filo (#737.1 giri 6 e 7). Solo l'input vero: la pagina non
// lo fabbrica. Il collegamento cliccato si apre anche se la pagina ha speso il gesto per sé. Regole: services/permessiPagine.js.
try {
  let ultimoGesto = 0;
  let ultimoDiFilo = 0;
  const Presenza = require('./presenza.js');
  const { gestoSu } = require('./gesto-su.js');
  const suUiDiFilo = (e) => {
    const ui = globalThis.SN_FILO_UI;
    if (!ui || typeof ui.aperti !== 'function') return false;
    const radici = ui.aperti();
    if (!radici.length) return false;
    const percorso = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    return radici.some((r) => {
      for (let n = r, k = 0; n && k < 32; k++) {
        if (percorso.includes(n)) return true;
        const radice = n.getRootNode && n.getRootNode();
        n = radice && radice.host ? radice.host : null;
      }
      return false;
    });
  };
  // Quanti ms fa è stato dato: mentre il sito esegue il suo codice resta in fila, e se la scheda era vuota non è suo
  // (#3423.1). `timeStamp` parte dalla nascita del documento che lo riceve, che in un riquadro è un'altra.
  const daQuando = (e) => {
    const p = e.currentTarget.performance;
    return Math.max(0, p.now() - e.timeStamp);
  };
  // `proprio`: il gesto è caduto nel documento di questo frame, non in uno che la pagina si è scritto da sé. Lo stesso
  // segnale dice al main dove l'utente lavora (scorciatoie sulla selezione, Esc) e che è al computer (#592.20, #1618.1).
  const gesto = (e, proprio) => {
    if (!e.isTrusted || (e.type === 'keydown' && Presenza.SENZA_GESTO.has(e.key))) return;
    const ora = Date.now();
    if (suUiDiFilo(e)) {
      // pointerdown e mousedown dello stesso clic sono un gesto solo.
      if (e.type === 'mousedown' && ora - ultimoDiFilo < 100) return;
      if (e.type === 'pointerdown') ultimoDiFilo = ora;
      try { ipcRenderer.sendSync('filo:gesto-di-filo'); } catch (_) {}
      return;
    }
    if (e.type === 'pointerdown' && e.pointerType === 'touch') return;
    if (e.type === 'mousedown' && ora - ultimoGesto < 100) return;
    if (e.type === 'pointerdown') ultimoGesto = ora;
    const tasto = e.type === 'keydown'
      ? { key: e.key, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey } : null;
    // Il punto fa riconoscere al main il clic che Filo dà da sé (il «Salta»), senza oscurare quelli dell'utente; il
    // pulsante gli dice se è quello del menu di Filo (apreIlMenu in src/main/tastoDelMouse.js). Control e non Cmd: su
    // Mac Ctrl+clic è il tasto destro, Cmd+clic apre il collegamento in una scheda.
    const punto = /^(pointer|mouse)down$/.test(e.type)
      ? { x: e.clientX, y: e.clientY, pulsante: e.button, ctrl: e.getModifierState('Control') } : null;
    try { ipcRenderer.sendSync('filo:gesto-pagina', tasto, proprio === true, punto, daQuando(e), gestoSu(e)); } catch (_) {}
  };
  const gestoProprio = (e) => gesto(e, true);
  const gestoSeguito = (e) => gesto(e, false);
  const presenza = Presenza.presenza(ipcRenderer);
  const rotella = (e) => { if (e.isTrusted) presenza(); };
  const SCHEMI_APRIBILI = /^(https?|mailto|tel|sms):/i;
  // Il pulsante d'invio cliccato porta dove lo manda il suo modulo: con GET i campi diventano la domanda dell'indirizzo.
  const indirizzoDelModulo = (percorso) => {
    try {
      const b = percorso.find((n) => n && n.form && /^(submit|image)$/i.test(n.type || ''));
      if (!b) return '';
      const f = b.form;
      const u = new URL(b.hasAttribute('formaction') ? b.formAction : f.action, (b.ownerDocument || document).baseURI);
      if (String(b.formMethod || f.method || 'get').toLowerCase() === 'get') u.search = new URLSearchParams(new FormData(f, b)).toString();
      return u.href;
    } catch (_) { return ''; }
  };
  const scelto = (e) => {
    if (!e.isTrusted || (e.type === 'auxclick' && e.button !== 1)) return;
    const percorso = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    const a = percorso.find((n) => n && (n.localName === 'a' || n.localName === 'area') && n.href);
    const url = a ? String(a.href) : indirizzoDelModulo(percorso);
    // Un collegamento a un file che Chromium poi rifiuta senza dire niente: il main sa che era un clic vero (#1318).
    if (/^(?:file|data):/i.test(url) && e.eventPhase === Event.CAPTURING_PHASE) {
      try { ipcRenderer.sendSync('filo:collegamento-a-file', url.slice(0, 65536)); } catch (_) {}
      return;
    }
    if (!SCHEMI_APRIBILI.test(url)) return;
    try { ipcRenderer.sendSync('filo:apertura-scelta', url); } catch (_) {}
  };
  // #965 — un link «scarica» verso un file da avviso non parte: l'avviso compare sulla pagina, come per un link che apre.
  // Dopo la pagina, che può gestire il clic da sé; confermato, il main lo riclicca da qui (SN_RISCARICA).
  let scaricaDaRifare = null;
  const scaricaScelto = (e) => {
    if (!e.isTrusted || e.defaultPrevented || e.button !== 0) return;
    const percorso = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    const a = percorso.find((n) => n && (n.localName === 'a' || n.localName === 'area') && n.href && n.hasAttribute('download'));
    if (!a || !/^https?:/i.test(String(a.href))) return;
    let fermo = false;
    try { fermo = ipcRenderer.sendSync('filo:scaricamento-scelto', String(a.href), String(a.getAttribute('download') || '')) === true; } catch (_) {}
    if (!fermo) return;
    e.preventDefault();
    scaricaDaRifare = a;
  };
  // `nome`: un file che la pagina ha costruito da sé (blob:, data:) e scaricato senza un link cliccato, rifatto col suo nome.
  globalThis.SN_RISCARICA = (url, nome) => {
    const a = scaricaDaRifare;
    scaricaDaRifare = null;
    if (a && a.isConnected && String(a.href) === String(url)) { a.click(); return true; }
    if (!nome || !/^(blob|data|filesystem):/i.test(String(url))) return false;
    const b = document.createElement('a');
    b.href = String(url);
    b.download = String(nome);
    b.style.display = 'none';
    (document.body || document.documentElement).appendChild(b);
    b.click();
    b.remove();
    return true;
  };
  const ascolta = (win) => {
    const proprio = win === window;
    for (const ev of Presenza.GESTI) {
      win.addEventListener(ev, proprio ? gestoProprio : gestoSeguito, { capture: true, passive: true });
    }
    win.addEventListener('wheel', rotella, { capture: true, passive: true });
    // Prima della pagina e dopo di lei: un sito che riscrive il collegamento al clic apre quello riscritto.
    for (const ev of ['click', 'auxclick']) {
      win.addEventListener(ev, scelto, { capture: true, passive: true });
      win.addEventListener(ev, scelto, { passive: true });
    }
    win.addEventListener('click', scaricaScelto);
    win.addEventListener('pointerover', confine, { capture: true, passive: true });
  };
  // I documenti che la pagina si scrive da sé non hanno un preload loro (il riquadro vuoto riempito dallo script), o
  // perdono gli ascolti (la riscrittura da capo): il gesto si ascolta anche lì (#737.1).
  // Il segno lo mette solo il preload di un frame per sé; lo vedono i preload degli altri frame dello stesso sito.
  const PRELOAD_PROPRIO = Symbol.for('filo:gesto-preload-proprio');
  const seguiti = new WeakSet();
  // Visto per la prima volta con un indirizzo, si presume in arrivo: in una radice ombra il conto dei load non c'è.
  const conIndirizzo = (f) => (f.hasAttribute('src') && !/^(about:blank)?$/i.test(f.getAttribute('src').trim())) || f.hasAttribute('srcdoc');
  const senzaPreload = (f, caricato) => {
    if (!caricato && conIndirizzo(f)) return null;
    try { const w = globalThis.SN_RIQUADRI_IN_ARRIVO?.finestra(f); return w && w.document && !w[PRELOAD_PROPRIO] ? w : null; } catch (_) { return null; }
  };
  // Riquadri che aspettano il primo load: finché c'è, nessuna finestra si tocca alla cieca.
  const inAttesa = new Set();
  // Lo stesso riquadro cambia documento tenendo la finestra (il vuoto iniziale, la riscrittura): si riaggancia al load.
  const riquadro = (f) => {
    if (seguiti.has(f)) return;
    seguiti.add(f);
    f.addEventListener('load', () => { inAttesa.delete(f); const w = senzaPreload(f, true); if (w) segui(w); }, true);
    if (conIndirizzo(f)) inAttesa.add(f);
    const w = senzaPreload(f, false);
    if (w) segui(w);
  };
  const segui = (win) => {
    ascolta(win);
    let doc = null;
    try { doc = win.document; } catch (_) {}
    if (!doc || seguiti.has(doc)) return;
    seguiti.add(doc);
    new MutationObserver(() => ascolta(win)).observe(doc, { childList: true });
    const riquadri = doc.getElementsByTagName('iframe');
    const nuovi = () => { for (const f of riquadri) riquadro(f); };
    new MutationObserver(nuovi).observe(doc, { childList: true, subtree: true });
    nuovi();
  };
  // Un riquadro dentro una radice ombra sfugge agli osservatori del documento e a window.frames (#737.1 giro 10): si
  // cerca quando il puntatore passa, prima della pressione. Una radice chiusa mostra solo l'ospite: lì il riquadro lo
  // trova l'albero dei frame, e si presenta lui nel mondo isolato del preload (lo stesso in tutti i frame).
  const OSPITI_DI_FINESTRE = 'iframe,frame,object,embed';
  const NASCOSTO = Symbol.for('filo:gesto-riquadro-nascosto');
  const MONDO_DEL_PRELOAD = 999;
  const PRESENTATI = `(()=>{try{const f=parent[Symbol.for('filo:gesto-riquadro-nascosto')];if(typeof f==='function'&&!window[Symbol.for('filo:gesto-preload-proprio')])f(window)}catch(_){}})()`;
  let figliContati = 0;
  const inOmbre = (doc) => {
    let n = 0;
    const visita = (radice) => {
      const passi = doc.createTreeWalker(radice, NodeFilter.SHOW_ELEMENT);
      for (let el = passi.nextNode(); el; el = passi.nextNode()) {
        const r = el.shadowRoot;
        if (!r) continue;
        for (const f of r.querySelectorAll(OSPITI_DI_FINESTRE)) { n++; if (f.localName === 'iframe' || f.localName === 'frame') riquadro(f); }
        visita(r);
      }
    };
    visita(doc);
    return n;
  };
  const confine = (e) => {
    if (!e.isTrusted) return;
    const n = typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target;
    if (n && (n.localName === 'iframe' || n.localName === 'frame')) { riquadro(n); return; }
    if (e.currentTarget !== window) return;
    const figli = [];
    try { for (let c = webFrame.firstChild; c && figli.length < 256; c = c.nextSibling) figli.push(c); } catch (_) { return; }
    if (!figli.length || figli.length === figliContati) return;
    let visti = document.querySelectorAll(OSPITI_DI_FINESTRE).length;
    if (figli.length > visti) visti += inOmbre(document);
    if (figli.length > visti) {
      for (const f of inAttesa) if (!f.isConnected) inAttesa.delete(f);
      // Toccato prima del suo load un riquadro perde il preload: alla cieca solo quando nessuno è in arrivo.
      if (inAttesa.size || globalThis.SN_RIQUADRI_IN_ARRIVO?.qualcunoInArrivo()) return;
      for (const c of figli) { try { c.executeJavaScriptInIsolatedWorld(MONDO_DEL_PRELOAD, [{ code: PRESENTATI }], false).catch(() => {}); } catch (_) {} }
    }
    figliContati = figli.length;
  };
  try {
    Object.defineProperty(window, NASCOSTO, { value: (w) => { try { if (w && w.parent === window && !seguiti.has(w.document)) segui(w); } catch (_) {} } });
  } catch (_) {}
  try { Object.defineProperty(window, PRELOAD_PROPRIO, { value: true }); } catch (_) {}
  segui(window);
  globalThis.SN_APERTURA_SCELTA = require('./apertura-scelta.js')(ipcRenderer);
} catch (_) {}

// Electron fa di window.close() la chiusura dell'intera finestra di Filo, da ogni pagina e riquadro: qui la pagina chiede
// e il main chiude solo la sua scheda, quando un browser lo permetterebbe (#737.1 giro 11, ipc.js `filo:chiudi-pagina`).
try {
  const CHIUDI = 'filo:chiudi-pagina';
  const chiudi = () => { try { ipcRenderer.send(CHIUDI); } catch (_) {} };
  const ascolta = () => window.addEventListener(CHIUDI, chiudi, true);
  ascolta();
  // La riscrittura da capo (document.open, la ricevuta scritta dalla pagina che l'ha aperta) toglie gli ascolti.
  new MutationObserver(ascolta).observe(document, { childList: true });
  webFrame.executeJavaScript(firmato(`(()=>{const w=window,d=EventTarget.prototype.dispatchEvent,E=Event;
    Object.defineProperty(w,'close',{value:function close(){d.call(w,new E(${JSON.stringify(CHIUDI)}))},writable:true,configurable:true,enumerable:true})})()`), false).catch(() => {});
} catch (_) {}
try { require('./finestra-per-nome.js').installa({ ipcRenderer, webFrame, sottoriquadro: IS_SUBFRAME, ascoltaIlClic: (n) => !!MenuDelSito && MenuDelSito.ascoltaIlClic(n) }); } catch (e) { console.error('[Filo CS] finestra per nome', e); }

// ─── shortcut hook ─────────────────────────────────────────────────────────
// La scorciatoia (shortcuts.js) fa un webContents.send('shortcut:triggered'); il content
// script registra un listener via chrome.runtime.onMessage su MSG.SHORTCUT_TRIGGERED.
// Il microfono di Filo su una pagina web lo apre la cornice (#586): qui arrivano i campioni a 16 kHz per SN_ASCOLTO,
// solo nel mondo di Filo. La pagina non riceve il permesso, nemmeno durante una dettatura. Main: services/microfonoDiFilo.js.
const microfoniAperti = new Map();
ipcRenderer.on('microfono:dati', (_event, d) => {
  const m = d && microfoniAperti.get(d.id);
  if (!m) return;
  if (d.fine) { microfoniAperti.delete(d.id); try { m.suFine(); } catch (_) {} return; }
  if (d.dati) { try { m.suDati(d.dati instanceof Float32Array ? d.dati : Float32Array.from(d.dati)); } catch (_) {} }
});
globalThis.SN_MICROFONO_CORNICE = {
  async apri({ suDati, suFine } = {}) {
    let r = null;
    try { r = await ipcRenderer.invoke('microfono:apri'); } catch (_) { r = null; }
    if (!r || !r.ok || !r.id) throw Object.assign(new Error('microfono'), { name: (r && r.errore) || 'NotAllowedError' });
    microfoniAperti.set(r.id, { suDati: suDati || (() => {}), suFine: suFine || (() => {}) });
    return {
      rate: r.rate,
      chiudi: () => {
        if (!microfoniAperti.delete(r.id)) return;
        ipcRenderer.invoke('microfono:chiudi', { id: r.id }).catch(() => {});
      },
    };
  },
};

// Adattatore: ascolto shortcut:triggered e ribroadcast come filo:broadcast.
// `context` è opzionale: lo usa la voce "Aiuto" del menu tasto destro su una
// tab per dire all'agente da dove è stato invocato (url + titolo della scheda).
const consegnaScorciatoia = require('./scorciatoia.js');
ipcRenderer.on('shortcut:triggered', (_event, payload = {}) => {
  const deliver = () => consegnaScorciatoia(broadcastListeners, payload, filoMessage);
  // #405 — una scorciatoia indirizzata a un riquadro (Alt+E su testo
  // selezionato dentro un video incorporato) può arrivare prima che il
  // riquadro abbia montato Filo: montalo e consegna appena è pronto.
  if (IS_SUBFRAME && !contentScriptsStarted) {
    ensureContentScripts();
    waitForContentScripts(deliver);
    return;
  }
  // Premuta a pagina ancora in caricamento, aspetta che Filo ci sia invece di perdersi.
  if (!contenutiPronti()) { waitForContentScripts(deliver); return; }
  deliver();
});

// «Traduci la pagina» chiesto a Filo in chat (#504): la stessa traduzione dell'icona, con la risposta su com'è andata.
// Dove Filo è spento il menu non c'è, e nemmeno questa strada.
ipcRenderer.on('filo:traduci-pagina', (_event, d = {}) => {
  if (IS_SUBFRAME) return;
  const rid = String((d && d.rid) || '');
  const rispondi = () => {
    let esito = { stato: 'muto' };
    if (globalThis.__snFiloSpento === true) esito = { stato: 'spento' };
    else if (contenutiPronti()) {
      try { esito = globalThis.SN_TRANSLATE_PAGE.daChat(d.originale === true) || esito; } catch (_) {}
    }
    try { ipcRenderer.send('filo:traduci-pagina-esito', { rid, ...esito }); } catch (_) {}
  };
  // Chi chiede dice quanto può aspettare (`entroMs`): oltre, la sua risposta «muta» arriverebbe prima della nostra.
  const entro = Number(d && d.entroMs);
  if (!contenutiPronti()) { waitForContentScripts(rispondi, Number.isFinite(entro) && entro > 0 ? entro : undefined); return; }
  rispondi();
});

const STYLES = [
  'theme.css', 'menu.css', 'popup.css', 'sidebar.css', 'voce.css',
  'highlight.css', 'spellcheck.css', 'feedback.css', 'redteam-attack.css',
];

let stiliMessi = false;
function injectStyles() {
  // Non è una pagina: about:blank, data:, view-source.
  if (!document.head) return;
  stiliMessi = true;
  for (const f of STYLES) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'filo://style/' + f;
    document.head.appendChild(link);
  }
}

// La testa del documento riscritto è nuova: i fogli di Filo vanno rimessi.
if (riscrittura) {
  riscrittura.allaRiscrittura((r) => {
    if (r && r.daCapo) {
      try { ipcRenderer.send('filo:documento-riscritto'); } catch (_) {}
      try { pezziAperti?.riscritto(); } catch (_) {}
    }
    if (!stiliMessi) return;
    if (document.head) injectStyles();
    else document.addEventListener('DOMContentLoaded', injectStyles, { once: true });
  });
}

const SHARED_DIR = path.join(__dirname, '..', 'shared');
const CONTENT_DIR = path.join(__dirname, '..', 'content');

// I moduli che servono solo a richiesta (#1093): il primo che legge uno dei loro nomi su globalThis li carica, nell'ordine
// dell'elenco; fino ad allora la pagina non li paga. Su un sito dove Filo è spento non si caricano: chi li cerca trova il
// vuoto, come prima che arrivassero. Quali sono e quanto pesa il resto: tests/unit/moduliSubito.test.mjs.
const inAttesaDiRichiesta = new Set();
function segnaInAttesa() {
  try { document.documentElement.dataset.filoSuRichiesta = [...inAttesaDiRichiesta].join(','); } catch (_) {}
}
function suRichiesta(nomi, carica) {
  let partito = false;
  const avvia = () => {
    if (partito || globalThis.__snFiloSpento === true) return;
    partito = true;
    try { carica(); } finally {
      for (const n of nomi) inAttesaDiRichiesta.delete(n);
      segnaInAttesa();
    }
  };
  for (const nome of nomi) {
    if (Object.prototype.hasOwnProperty.call(globalThis, nome)) continue;
    inAttesaDiRichiesta.add(nome);
    Object.defineProperty(globalThis, nome, {
      configurable: true,
      get() {
        avvia();
        const d = Object.getOwnPropertyDescriptor(globalThis, nome);
        return d && 'value' in d ? d.value : undefined;
      },
      // Il modulo che si registra rimette il nome come un valore qualunque.
      set(v) { Object.defineProperty(globalThis, nome, { value: v, writable: true, configurable: true, enumerable: true }); },
    });
  }
  segnaInAttesa();
}

// Stesso elenco di loadContentScripts() in internal-preload.js: le differenze
// ammesse stanno in tests/unit/contentScriptPreload.test.mjs.
function loadScripts() {
  // #405 — `PAGE_ONLY` marca i moduli che parlano della SCHEDA intera (banner, colore della
  // tab): in un riquadro descriverebbero il rettangolo sbagliato e lì non si caricano.
  const PAGE_ONLY = !IS_SUBFRAME;
  try { require(path.join(SHARED_DIR, 'constants.js')); } catch (e) { console.error('[Filo CS] constants', e); }
  try { require(path.join(SHARED_DIR, 'prompts.js')); } catch (e) { console.error('[Filo CS] prompts', e); } // #631 — i prompt di popup.js e sidebar.js
  try { require(path.join(SHARED_DIR, 'immaginiChat.js')); } catch (e) { console.error('[Filo CS] immaginiChat', e); } // #1623 — le immagini date all'Aiuto: PRIMA di sidebar.js
  try { require(path.join(SHARED_DIR, 'tipiImmagine.js')); } catch (e) { console.error('[Filo CS] tipiImmagine', e); } // #1623.4 — l'elenco unico dei tipi d'immagine: PRIMA di sidebar.js
  try { require(path.join(SHARED_DIR, 'indirizziTrascinati.js')); } catch (e) { console.error('[Filo CS] indirizziTrascinati', e); } // #1623.1 — l'immagine presa da una pagina: PRIMA di sidebar.js
  try { require(path.join(SHARED_DIR, 'riferimentiChat.js')); } catch (e) { console.error('[Filo CS] riferimentiChat', e); } // #870.1 — i riferimenti trascinati in chat: PRIMA di sidebar.js
  suRichiesta(['SN_NUMERI'], () => { try { require(path.join(SHARED_DIR, 'numeri.js')); } catch (e) { console.error('[Filo CS] numeri', e); } }); // #1261 — costi e dimensioni in italiano
  suRichiesta(['SN_ALLEGATI_SEGNALAZIONE'], () => { try { require(path.join(SHARED_DIR, 'allegatiSegnalazione.js')); } catch (e) { console.error('[Filo CS] allegatiSegnalazione', e); } }); // #1664 — le immagini di una segnalazione dell'Aiuto
  try { require(path.join(SHARED_DIR, 'contenutoEsterno.js')); } catch (e) { console.error('[Filo CS] contenutoEsterno', e); } // #593 — imbusta il contenuto esterno: PRIMA di sidebar.js e spellcheck.js
  // Per primo fra i moduli che toccano il DOM: chi disegna un pezzo di UI di
  // Filo dentro la pagina lo marca alla nascita, e chi cammina sulla pagina
  // (traduzione, sentinella del testo nuovo) lo riconosce da quel marchio.
  try { require(path.join(SHARED_DIR, 'filoUi.js')); } catch (e) { console.error('[Filo CS] filoUi', e); }
  try { require(path.join(SHARED_DIR, 'fontGenerico.js')); } catch (e) { console.error('[Filo CS] fontGenerico', e); } // #1342 — il carattere dei riquadri chiusi
  try { require(path.join(SHARED_DIR, 'i18n.js')); } catch (e) { console.error('[Filo CS] i18n', e); }
  try { require(path.join(SHARED_DIR, 'clipboardHistory.js')); } catch (e) { console.error('[Filo CS] clipboardHistory', e); } // #256 — PRIMA di menu.js
  suRichiesta(['SN_FORME'], () => { try { require(path.join(SHARED_DIR, 'formeAppunti.js')); } catch (e) { console.error('[Filo CS] formeAppunti', e); } }); // #2557 — le forme di una copia
  try { require(path.join(SHARED_DIR, 'messages.js')); } catch (e) { console.error('[Filo CS] messages', e); }
  try { require(path.join(SHARED_DIR, 'tasti.js')); } catch (e) { console.error('[Filo CS] tasti', e); } // nomi delle scorciatoie per il sistema di chi legge: PRIMA di menu/actions/content
  try { require(path.join(SHARED_DIR, 'disposizioneIcone.js')); } catch (e) { console.error('[Filo CS] disposizioneIcone', e); } // dove sta ogni icona globale: PRIMA di menuIcons
  try { require(path.join(SHARED_DIR, 'gestiContati.js')); } catch (e) { console.error('[Filo CS] gestiContati', e); } // #1471 — segno dei trascinamenti e nome letto su un'icona: PRIMA di menu.js
  try { require(path.join(SHARED_DIR, 'campoTesto.js')); } catch (e) { console.error('[Filo CS] campoTesto', e); } // "si sta scrivendo qui?": PRIMA di content.js, che ci decide Ctrl+Z
  try { require(path.join(SHARED_DIR, 'testoScritto.js')); } catch (e) { console.error('[Filo CS] testoScritto', e); } // #2378.4 — PRIMA di editorDelSito.js, testoDeiCampi.js e content.js
  suRichiesta(['SN_SCHEDE_IN_CHAT'], () => { try { require(path.join(SHARED_DIR, 'schedeInChat.js')); } catch (e) { console.error('[Filo CS] schedeInChat', e); } }); // #2085 — gettoni delle schede nell'Aiuto
  try { require(path.join(SHARED_DIR, 'puntiFinestra.js')); } catch (e) { console.error('[Filo CS] puntiFinestra', e); } // #3927 — la posa di riquadri e cornici col testo ingrandito: PRIMA di chi li disegna
  try { require(path.join(SHARED_DIR, 'schedaTrascinata.js')); } catch (e) { console.error('[Filo CS] schedaTrascinata', e); } // #2084 — la scheda lasciata qui: PRIMA di content.js e sidebar.js
  try { require(path.join(SHARED_DIR, 'testoDiAltri.js')); } catch (e) { console.error('[Filo CS] testoDiAltri', e); } // #1840 — il testo incollato è di altri: PRIMA di sidebar.js
  try { require(path.join(SHARED_DIR, 'ricercaCampo.js')); } catch (e) { console.error('[Filo CS] ricercaCampo', e); } // #824 — "è una ricerca?": PRIMA di content.js
  try { require(path.join(SHARED_DIR, 'accessoFisso.js')); } catch (e) { console.error('[Filo CS] accessoFisso', e); } // #1808 — la password dell'accesso fisso: PRIMA di content.js
  try { require(path.join(CONTENT_DIR, 'scelteModulo.js')); } catch (e) { console.error('[Filo CS] scelteModulo', e); } // #824.5 — le scelte di un questionario: PRIMA di content.js
  try { require(path.join(SHARED_DIR, 'urlNav.js')); } catch (e) { console.error('[Filo CS] urlNav', e); } // #437 — "è davvero un indirizzo?" per Copia URL/Condividi
  try { require(path.join(SHARED_DIR, 'nomiSito.js')); } catch (e) { console.error('[Filo CS] nomiSito', e); } // #843 — il sito di «Spegni Filo su questo sito»
  // #664 «è un link d'invito?» per il tasto destro; #3148 il giorno dell'azzeramento nella frase del limite.
  suRichiesta(['SN_WALLET', 'SN_LIMITE_SETTIMANALE'], () => {
    try { require(path.join(SHARED_DIR, 'limiteSettimanale.js')); require(path.join(SHARED_DIR, 'wallet.js')); } catch (e) { console.error('[Filo CS] wallet', e); }
  });
  try { require(path.join(SHARED_DIR, 'filoMarkdown.js')); } catch (e) { console.error('[Filo CS] filoMarkdown', e); }
  suRichiesta(['SN_SPIEGAZIONI'], () => { try { require(path.join(SHARED_DIR, 'spiegazioni.js')); } catch (e) { console.error('[Filo CS] spiegazioni', e); } }); // #2388 — le spiegazioni al passaggio di popup e Aiuto
  try { require(path.join(SHARED_DIR, 'linkSospetto.js')); } catch (e) { console.error('[Filo CS] linkSospetto', e); } // #725 — link sospetti: euristica e frasi, PRIMA di actions.js
  try { require(path.join(SHARED_DIR, 'themeTokens.js')); } catch (e) { console.error('[Filo CS] themeTokens', e); }
  try { require(path.join(SHARED_DIR, 'suggerimento.js')); } catch (e) { console.error('[Filo CS] suggerimento', e); } // #2095 — il fumetto sui pezzi di Filo: DOPO filoUi e themeTokens
  try { require(path.join(SHARED_DIR, 'confirmUi.js')); } catch (e) { console.error('[Filo CS] confirmUi', e); }
  suRichiesta(['SN_RIFIUTO_MODELLO', 'SN_RIGA_RIFIUTO'], () => {
    try { require(path.join(SHARED_DIR, 'rifiutoModello.js')); require(path.join(SHARED_DIR, 'rigaRifiuto.js')); } catch (e) { console.error('[Filo CS] rigaRifiuto', e); }
  }); // #2187 — un rifiuto nell'Aiuto senza lo strato
  try { require(path.join(SHARED_DIR, 'chatErrors.js')); } catch (e) { console.error('[Filo CS] chatErrors', e); } // #360 — errori tecnici → frasi per l'utente
  try { require(path.join(SHARED_DIR, 'icons.js')); } catch (e) { console.error('[Filo CS] icons', e); }
  suRichiesta(['SN_MOTO'], () => { try { require(path.join(SHARED_DIR, 'iconeMoto.js')); } catch (e) { console.error('[Filo CS] iconeMoto', e); } });
  suRichiesta(['SN_QR'], () => { try { require(path.join(SHARED_DIR, 'qr.js')); } catch (e) { console.error('[Filo CS] qr', e); } });
  try { require(path.join(SHARED_DIR, 'calcMarkers.js')); } catch (e) { console.error('[Filo CS] calcMarkers', e); } // #724 — calcolatrice e marker [[calc:]]: PRIMA di popup.js
  try { require(path.join(SHARED_DIR, 'overlayPlacement.js')); } catch (e) { console.error('[Filo CS] overlayPlacement', e); } // #500 — geometria di menu e riquadro risposta: PRIMA di popup.js e menu.js
  try { require(path.join(SHARED_DIR, 'guardianoStatico.js')); } catch (e) { console.error('[Filo CS] guardianoStatico', e); } // #810.7 — la forma di un numero di carta: PRIMA di extractContext
  suRichiesta(['SN_PATHS_SAFETY'], () => { try { require(path.join(SHARED_DIR, 'pathsSafety.js')); } catch (e) { console.error('[Filo CS] pathsSafety', e); } }); // #3489 — la forma del codice fiscale, per datiPersonali.js
  try { require(path.join(SHARED_DIR, 'datiPersonali.js')); } catch (e) { console.error('[Filo CS] datiPersonali', e); } // #3489 — DOPO guardianoStatico.js, PRIMA di actions.js
  try { require(path.join(SHARED_DIR, 'campiSegreti.js')); } catch (e) { console.error('[Filo CS] campiSegreti', e); } // #810.7 — campi che non vanno al modello: PRIMA di extractContext
  try { require(path.join(CONTENT_DIR, 'testoDellaSelezione.js')); } catch (e) { console.error('[Filo CS] testoDellaSelezione', e); } // #2633 — PRIMA di extractContext
  try { require(path.join(CONTENT_DIR, 'comandoDellaSezione.js')); } catch (e) { console.error('[Filo CS] comandoDellaSezione', e); } // #1290.5 — PRIMA di extractContext
  try { require(path.join(CONTENT_DIR, 'extractContext.js')); } catch (e) { console.error('[Filo CS] extractContext', e); }
  try { require(path.join(CONTENT_DIR, 'gesto.js')); } catch (e) { console.error('[Filo CS] gesto', e); } // #1070 — «l'utente ha appena fatto qualcosa?»: PRIMA di spellcheck.js e actions.js
  try { require(path.join(CONTENT_DIR, 'editorDelSito.js')); } catch (e) { console.error('[Filo CS] editorDelSito', e); } // #2378.2 — PRIMA di spellcheck.js, testoDeiCampi.js e actions.js
  try { require(path.join(CONTENT_DIR, 'gestoDiScorrimento.js')); } catch (e) { console.error('[Filo CS] gestoDiScorrimento', e); } // #2798.1 — PRIMA di menu.js e content.js
  try { require(path.join(SHARED_DIR, 'avvisiTempo.js')); } catch (e) { console.error('[Filo CS] avvisiTempo', e); } // tempi della pila degli avvisi: PRIMA di popup.js
  try { require(path.join(SHARED_DIR, 'azioniMessaggio.js')); } catch (e) { console.error('[Filo CS] azioniMessaggio', e); } // #2096 — Copia e Rispondi sui messaggi: PRIMA di popup.js e sidebar.js
  try { require(path.join(CONTENT_DIR, 'riquadriSopraLaScheda.js')); } catch (e) { console.error('[Filo CS] riquadriSopraLaScheda', e); } // #1509.1 — i riquadri nello strato sopra la scheda: PRIMA di popup.js
  try { require(path.join(CONTENT_DIR, 'popup.js')); } catch (e) { console.error('[Filo CS] popup', e); }
  try { require(path.join(CONTENT_DIR, 'menu.js')); } catch (e) { console.error('[Filo CS] menu', e); }
  try { require(path.join(SHARED_DIR, 'menuDescritto.js')); } catch (e) { console.error('[Filo CS] menuDescritto', e); } // #1054 — il menu come dati per lo strato
  try { require(path.join(CONTENT_DIR, 'menuNelloStrato.js')); } catch (e) { console.error('[Filo CS] menuNelloStrato', e); } // #1054 — DOPO menu.js, PRIMA di chi lo usa
  try { require(path.join(CONTENT_DIR, 'highlight.js')); } catch (e) { console.error('[Filo CS] highlight', e); }
  try { require(path.join(SHARED_DIR, 'immaginePrincipale.js')); } catch (e) { console.error('[Filo CS] immaginePrincipale', e); } // #2371 — l'immagine che cercano Aiuto e chat: PRIMA di aiutoPagina.js
  try { require(path.join(SHARED_DIR, 'traduzioneDellaPagina.js')); } catch (e) { console.error('[Filo CS] traduzioneDellaPagina', e); } // #504 — le risposte sulla traduzione chiesta a parole: PRIMA di aiutoPagina.js
  try { require(path.join(SHARED_DIR, 'commentiPagina.js')); } catch (e) { console.error('[Filo CS] commentiPagina', e); } // #3018 — i commenti caricati per l'Aiuto: PRIMA di aiutoPagina.js
  try { require(path.join(SHARED_DIR, 'pezzoNelTesto.js')); } catch (e) { console.error('[Filo CS] pezzoNelTesto', e); } // #1449.1 — PRIMA di campoValutato.js, correzioniValuta.js e spellcheck.js
  try { require(path.join(SHARED_DIR, 'domandeInsieme.js')); } catch (e) { console.error('[Filo CS] domandeInsieme', e); } // #1449.1 — PRIMA di sidebar.js
  try { require(path.join(CONTENT_DIR, 'campoValutato.js')); } catch (e) { console.error('[Filo CS] campoValutato', e); } // #1449.1 — PRIMA di aiutoPagina.js e sidebar.js
  try { require(path.join(CONTENT_DIR, 'correzioniValuta.js')); } catch (e) { console.error('[Filo CS] correzioniValuta', e); } // #1449.1 — PRIMA di sidebar.js
  try { require(path.join(CONTENT_DIR, 'aiutoPagina.js')); } catch (e) { console.error('[Filo CS] aiutoPagina', e); } // #1509.3 — quello che l'Aiuto fa sulla pagina, anche dallo strato: DOPO highlight.js
  try { require(path.join(CONTENT_DIR, 'postoDelPannello.js')); } catch (e) { console.error('[Filo CS] postoDelPannello', e); } // PRIMA di sidebar.js
  try { require(path.join(CONTENT_DIR, 'sidebar.js')); } catch (e) { console.error('[Filo CS] sidebar', e); }
  try { require(path.join(CONTENT_DIR, 'coerenza.js')); } catch (e) { console.error('[Filo CS] coerenza', e); } // #1115 — date e citazioni del segno ocra: PRIMA di spellcheck.js
  try { require(path.join(CONTENT_DIR, 'correttoreRegole.js')); } catch (e) { console.error('[Filo CS] correttoreRegole', e); } // #1446 — PRIMA di spellcheck.js
  try { require(path.join(CONTENT_DIR, 'correttoreAutomatica.js')); } catch (e) { console.error('[Filo CS] correttoreAutomatica', e); } // #1447 — DOPO correttoreRegole.js, PRIMA di spellcheck.js
  try { globalThis.SN_DIZIONARIO = require('./dizionario.js')(ipcRenderer, webFrame); } catch (e) { console.error('[Filo CS] dizionario', e); } // #1446 — PRIMA di spellcheck.js
  try { require(path.join(CONTENT_DIR, 'spellcheck.js')); } catch (e) { console.error('[Filo CS] spellcheck', e); }
  if (PAGE_ONLY) try { require(path.join(CONTENT_DIR, 'safebrowse.js')); } catch (e) { console.error('[Filo CS] safebrowse', e); }
  if (PAGE_ONLY) try { require(path.join(CONTENT_DIR, 'geoProposal.js')); } catch (e) { console.error('[Filo CS] geoProposal', e); }
  if (PAGE_ONLY) try { require(path.join(SHARED_DIR, 'precarico.js')); require(path.join(CONTENT_DIR, 'precarico.js')); } catch (e) { console.error('[Filo CS] precarico', e); } // #1985 — PRIMA di content.js, che lo avvia
  if (PAGE_ONLY) try { require(path.join(CONTENT_DIR, 'cookieRules.js')); } catch (e) { console.error('[Filo CS] cookieRules', e); }
  if (PAGE_ONLY) try { require(path.join(CONTENT_DIR, 'cookieBanners.js')); } catch (e) { console.error('[Filo CS] cookieBanners', e); }
  if (PAGE_ONLY) try { require(path.join(SHARED_DIR, 'youtubeNocookie.js')); } catch (e) { console.error('[Filo CS] youtubeNocookie', e); }
  if (PAGE_ONLY) try { require(path.join(CONTENT_DIR, 'youtubeRipiego.js')); } catch (e) { console.error('[Filo CS] youtubeRipiego', e); } // #755 — PRIMA di cookies.js
  if (PAGE_ONLY) try { require(path.join(CONTENT_DIR, 'cookieRiconosci.js')); } catch (e) { console.error('[Filo CS] cookieRiconosci', e); } // #2800 — PRIMA di cookies.js
  if (PAGE_ONLY) try { require(path.join(CONTENT_DIR, 'cookieCmp.js')); } catch (e) { console.error('[Filo CS] cookieCmp', e); } // PRIMA di cookies.js
  if (PAGE_ONLY) try { require(path.join(CONTENT_DIR, 'cookies.js')); } catch (e) { console.error('[Filo CS] cookies', e); }
  if (PAGE_ONLY) try { require(path.join(CONTENT_DIR, 'riquadroRotto.js')); } catch (e) { console.error('[Filo CS] riquadroRotto', e); } // #760 — la proposta sopra il riquadro
  if (PAGE_ONLY) try { require(path.join(CONTENT_DIR, 'riquadroDaNascondere.js')); } catch (e) { console.error('[Filo CS] riquadroDaNascondere', e); } // #576.2 — «Nascondi questo riquadro»
  try { require(path.join(CONTENT_DIR, 'adSkip.js')); } catch (e) { console.error('[Filo CS] adSkip', e); } // #737 — nei riquadri è già partito da solo
  try { require(path.join(SHARED_DIR, 'campoAccesso.js')); } catch (e) { console.error('[Filo CS] campoAccesso', e); } // #1124 — quali campi chiedono l'email
  try { require(path.join(SHARED_DIR, 'campoCredenziali.js')); } catch (e) { console.error('[Filo CS] campoCredenziali', e); } // #1762 — quale dato salvato chiede un campo
  try { require(path.join(CONTENT_DIR, 'campiDelModulo.js')); } catch (e) { console.error('[Filo CS] campiDelModulo', e); } // #1762
  try { require(path.join(CONTENT_DIR, 'credenziali.js')); } catch (e) { console.error('[Filo CS] credenziali', e); } // #1762 — il modulo appena inviato, da proporre di salvare
  try { require(path.join(CONTENT_DIR, 'campoCoperto.js')); } catch (e) { console.error('[Filo CS] campoCoperto', e); } // #1819 — PRIMA di propostaEmail.js
  try { require(path.join(CONTENT_DIR, 'propostaEmail.js')); } catch (e) { console.error('[Filo CS] propostaEmail', e); } // #1124 — anche nei riquadri: il campo può stare lì
  try { require(path.join(SHARED_DIR, 'testoDeiCampi.js')); } catch (e) { console.error('[Filo CS] testoDeiCampi shared', e); } // #2378 — firma e abbinamento dei campi
  try { require(path.join(CONTENT_DIR, 'firmaDeiCampi.js')); } catch (e) { console.error('[Filo CS] firmaDeiCampi', e); } // #2378 — PRIMA di testoDeiCampi.js
  try { require(path.join(CONTENT_DIR, 'testoDeiCampi.js')); } catch (e) { console.error('[Filo CS] testoDeiCampi', e); } // #2378 — anche nei riquadri: il campo può stare lì
  suRichiesta(['SN_FEEDBACK', 'SN_FEEDBACK_CLIENT_ID_HASH', 'SN_FEEDBACK_ATTACH', 'SN_FB_DIAGNOSI', 'SN_FEEDBACK_UI'], () => {
    try { require(path.join(SHARED_DIR, 'feedback.js')); } catch (e) { console.error('[Filo CS] feedback shared', e); }
    try { require(path.join(SHARED_DIR, 'feedbackClientIdHash.js')); } catch (e) { console.error('[Filo CS] feedbackClientIdHash', e); }
    try { require(path.join(SHARED_DIR, 'feedbackAttachTypes.js')); } catch (e) { console.error('[Filo CS] feedbackAttachTypes', e); }
    try { require(path.join(CONTENT_DIR, 'feedbackDiagnosi.js')); } catch (e) { console.error('[Filo CS] feedbackDiagnosi', e); }
    try { require(path.join(CONTENT_DIR, 'feedback.js')); } catch (e) { console.error('[Filo CS] feedback content', e); }
  });
  suRichiesta(['SN_REDTEAM_ATTACK_UI'], () => { try { require(path.join(CONTENT_DIR, 'redteamAttack.js')); } catch (e) { console.error('[Filo CS] redteamAttack content', e); } });
  try { require(path.join(SHARED_DIR, 'tabColor.js')); } catch (e) { console.error('[Filo CS] tabColor', e); }
  try { require(path.join(SHARED_DIR, 'aStileFatto.js')); } catch (e) { console.error('[Filo CS] aStileFatto', e); } // #3423.1 — PRIMA di pageColor
  try { require(path.join(CONTENT_DIR, 'pageColor.js')); } catch (e) { console.error('[Filo CS] pageColor', e); } // anche nei riquadri: «Trascrivi» e l'anteprima chiedono il colore sotto l'elemento
  try { require(path.join(CONTENT_DIR, 'riquadriDaTradurre.js')); } catch (e) { console.error('[Filo CS] riquadriDaTradurre', e); } // #1290.5 — PRIMA di translatePage
  try { require(path.join(CONTENT_DIR, 'blocchiTradotti.js')); } catch (e) { console.error('[Filo CS] blocchiTradotti', e); }
  try { require(path.join(CONTENT_DIR, 'toccoSullaPagina.js')); } catch (e) { console.error('[Filo CS] toccoSullaPagina', e); }
  try { require(path.join(CONTENT_DIR, 'translatePage.js')); } catch (e) { console.error('[Filo CS] translatePage', e); }
  suRichiesta(['SN_TTS_CHUNK'], () => { try { require(path.join(SHARED_DIR, 'ttsChunk.js')); } catch (e) { console.error('[Filo CS] ttsChunk', e); } });
  suRichiesta(['SN_MODEL_CAPS'], () => { try { require(path.join(SHARED_DIR, 'modelCaps.js')); } catch (e) { console.error('[Filo CS] modelCaps', e); } });
  suRichiesta(['SN_TTS_VOICES'], () => { try { require(path.join(SHARED_DIR, 'ttsVoices.js')); } catch (e) { console.error('[Filo CS] ttsVoices', e); } });
  // Microfono e trascrizione: Detta e le chat; voceChat è il tasto microfono delle chat, a cui «Detta» passa la mano.
  suRichiesta(['SN_DICTATION_SEGMENTER', 'SN_ASCOLTO', 'SN_VOCE_CHAT'], () => {
    try { require(path.join(SHARED_DIR, 'dictationSegmenter.js')); } catch (e) { console.error('[Filo CS] dictationSegmenter', e); }
    try { require(path.join(SHARED_DIR, 'ascolto.js')); } catch (e) { console.error('[Filo CS] ascolto', e); }
    try { require(path.join(SHARED_DIR, 'voceChat.js')); } catch (e) { console.error('[Filo CS] voceChat', e); }
  });
  // #1660 — i tetti della trascrizione di un audio: «Trascrivi» li dice prima di mandare i byte al main.
  suRichiesta(['SN_TRASCRIVI_MEDIA'], () => { try { require(path.join(SHARED_DIR, 'trascriviMedia.js')); } catch (e) { console.error('[Filo CS] trascriviMedia', e); } });
  // «Trascrivi» e i lettori disegnati dal sito: al primo tasto destro o al primo vocale suonato fuori dal documento.
  suRichiesta(['SN_TRASCRIVI_MEDIA_PAGINA'], () => { try { require(path.join(CONTENT_DIR, 'trascriviMediaPagina.js')); } catch (e) { console.error('[Filo CS] trascriviMediaPagina', e); } });
  try { require(path.join(CONTENT_DIR, 'tts.js')); } catch (e) { console.error('[Filo CS] tts', e); }
  try { require(path.join(CONTENT_DIR, 'editBox.js')); } catch (e) { console.error('[Filo CS] editBox', e); }
  suRichiesta(['SN_TRASCRIZIONE_RIGHE', 'SN_TRASCRIZIONE'], () => {
    try { require(path.join(SHARED_DIR, 'trascrizioneRighe.js')); } catch (e) { console.error('[Filo CS] trascrizioneRighe', e); }
    try { require(path.join(CONTENT_DIR, 'trascrizione.js')); } catch (e) { console.error('[Filo CS] trascrizione', e); }
  });
  try { require(path.join(CONTENT_DIR, 'incolla.js')); } catch (e) { console.error('[Filo CS] incolla', e); } // #2557 — PRIMA di actions.js, che lo prepara
  try { require(path.join(CONTENT_DIR, 'actions.js')); } catch (e) { console.error('[Filo CS] actions', e); }
  try { require(path.join(CONTENT_DIR, 'menuIcons.js')); } catch (e) { console.error('[Filo CS] menuIcons', e); }
  try { require(path.join(CONTENT_DIR, 'puntatoreQui.js')); } catch (e) { console.error('[Filo CS] puntatoreQui', e); }
  try { require(path.join(CONTENT_DIR, 'combinazioni.js')); } catch (e) { console.error('[Filo CS] combinazioni', e); }
  try { require(path.join(CONTENT_DIR, 'rigaARiposo.js')); } catch (e) { console.error('[Filo CS] rigaARiposo', e); }
  // #3491 — PRIMA di content.js: il Ctrl+Z del lettore annulla l'ultimo comando, poi tocca a «torna indietro».
  if (DOCUMENTO_VIDEO) try {
    require(path.join(SHARED_DIR, 'lettoreVideo.js'));
    require(path.join(SHARED_DIR, 'pannelliApp.js'));
    require(path.join(SHARED_DIR, 'colonnaStrumenti.js'));
    require(path.join(CONTENT_DIR, 'lettoreFotogrammi.js'));
    require(path.join(CONTENT_DIR, 'lettorePannelli.js'));
    require(path.join(CONTENT_DIR, 'lettoreBarra.js'));
    require(path.join(CONTENT_DIR, 'lettoreUscite.js'));
    require(path.join(CONTENT_DIR, 'lettoreVideo.js'));
  } catch (e) { console.error('[Filo CS] lettore video', e); globalThis.__snVideoInAttesa?.lascia(true); }
  // Il sito ha risposto con un errore, o non ha risposto: se l'indirizzo era quello di un video, lo dice Filo.
  if ((PAGE_ONLY && !DOCUMENTO_VIDEO && performance.getEntriesByType('navigation')[0]?.responseStatus >= 400) || location.href.startsWith('filo://error/')) try {
    require(path.join(CONTENT_DIR, 'lettorePannelli.js'));
    require(path.join(CONTENT_DIR, 'lettoreAssente.js'));
  } catch (e) { console.error('[Filo CS] lettoreAssente', e); }
  try { require(path.join(CONTENT_DIR, 'content.js')); } catch (e) { console.error('[Filo CS] content', e); }
}

function start() {
  injectStyles();
  loadScripts();
  try { pezziAperti?.segui(); } catch (_) {}
  // I moduli girano nel mondo isolato: il DOM è l'unico posto da cui i test
  // possono vedere che si sono caricati.
  try {
    const loaded = ['SN_CONST', 'SN_MSG', 'SN_I18N', 'SN_ICONS', 'SN_EXTRACT',
      'SN_POPUP', 'SN_MENU', 'SN_HIGHLIGHT', 'SN_SIDEBAR', 'SN_SPELLCHECK',
      'SN_FEEDBACK', 'SN_COOKIES_CS'].filter((k) => 'value' in (Object.getOwnPropertyDescriptor(globalThis, k) || {}));
    document.documentElement.dataset.filoModules = loaded.join(',');
    document.documentElement.dataset.filoReady = '1';
  } catch (_) {}
}

// #754 — molti banner dei cookie vivono in un riquadro (Sourcepoint, TrustArc, varianti di Didomi e
// Quantcast): lì il modulo cookie parte da solo, senza il resto di Filo, e solo sulle pagine web.
// #737 — così il «Salta» delle pubblicità: il lettore incorporato e quello di Google IMA stanno in un riquadro.
function startCookiesInFrame() {
  let href = '';
  try { href = window.location.href || ''; } catch (_) {}
  if (!/^https?:/i.test(href)) return;
  const go = () => {
    try { require(path.join(CONTENT_DIR, 'cookieRules.js')); } catch (e) { console.error('[Filo CS] cookieRules (riquadro)', e); }
    try { require(path.join(SHARED_DIR, 'youtubeNocookie.js')); } catch (e) { console.error('[Filo CS] youtubeNocookie (riquadro)', e); }
    try { require(path.join(CONTENT_DIR, 'youtubeRipiego.js')); } catch (e) { console.error('[Filo CS] youtubeRipiego (riquadro)', e); } // #755 — PRIMA di cookies.js
    try { require(path.join(CONTENT_DIR, 'cookieRiconosci.js')); } catch (e) { console.error('[Filo CS] cookieRiconosci (riquadro)', e); } // #2800 — PRIMA di cookies.js
    try { require(path.join(CONTENT_DIR, 'cookieCmp.js')); } catch (e) { console.error('[Filo CS] cookieCmp (riquadro)', e); } // PRIMA di cookies.js
    try { require(path.join(CONTENT_DIR, 'cookies.js')); } catch (e) { console.error('[Filo CS] cookies (riquadro)', e); }
    try { require(path.join(CONTENT_DIR, 'riquadroRotto.js')); } catch (e) { console.error('[Filo CS] riquadroRotto (riquadro)', e); } // #760
    try { require(path.join(CONTENT_DIR, 'adSkip.js')); } catch (e) { console.error('[Filo CS] adSkip (riquadro)', e); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true });
  else go();
}

// #405 — montaggio dei content script in un riquadro incorporato: una volta
// sola, alla prima interazione dell'utente con quel riquadro.
let contentScriptsStarted = false;
function ensureContentScripts() {
  if (contentScriptsStarted) return;
  contentScriptsStarted = true;
  try { start(); } catch (e) { console.error('[Filo CS] avvio nel riquadro', e); }
}

// Chiama `fn` quando i content script del riquadro hanno finito di installare i
// propri listener (content.js marca `filoContentReady` a fine init).
// Su una pagina dove Filo è spento (sito escluso, pagina di sistema) content.js
// non mette ascoltatori: lo dichiara, e chi aspetta non resta appeso tre secondi.
function contenutiPronti() {
  try { if (document.documentElement.dataset.filoContentReady === '1') return true; } catch (_) {}
  return globalThis.__snFiloSpento === true;
}

function waitForContentScripts(fn, entroMs = 3000) {
  const deadline = Date.now() + entroMs;
  const tick = () => {
    if (contenutiPronti() || Date.now() > deadline) { try { fn(); } catch (_) {} return; }
    setTimeout(tick, 16);
  };
  tick();
}

// Una pagina costruita al buio (#1986) si accende spesso già caricata.
function aPaginaCaricata(fn) {
  if (document.readyState === 'complete') fn();
  else window.addEventListener('load', fn, { once: true });
}

// Il modulo di pagamento o di accesso di un altro sito, in un riquadro, rende delicata la pagina che lo contiene (#1004):
// il content script della pagina non lo vede. Si guarda a pagina caricata e quando si entra in un campo, e si dice una volta.
function vediCampiDelicati() {
  let detto = false;
  const guarda = () => {
    if (detto) return;
    let h = null;
    try { h = require(path.join(CONTENT_DIR, 'safebrowseHints.js')).pageHints(document); } catch (_) { return; }
    if (!h || !(h.shownPassword || h.shownPayment)) return;
    detto = true;
    filoMessage({ type: 'campi_delicati', hasPassword: !!h.shownPassword, hasPayment: !!h.shownPayment }).catch(() => {});
  };
  try {
    aPaginaCaricata(guarda);
    window.addEventListener('focusin', (e) => { if (e.target && e.target.tagName === 'INPUT') guarda(); }, { capture: true, passive: true });
  } catch (_) {}
}

// #2378 — un riquadro monta Filo solo quando lo si usa: col testo dei campi conservato per lui lo monta subito, o il
// testo tornerebbe solo dopo un clic lì dentro. Chiede solo un riquadro che ha dei campi, una volta; l'editor dei commenti
// di solito lo costruisce uno script dopo il caricamento, e per un po' lo si aspetta.
function testoDaRimettere() {
  let chiesto = false;
  const guarda = () => {
    if (chiesto || contentScriptsStarted || !document.querySelector('textarea, input, [contenteditable]:not([contenteditable="false"])')) return;
    chiesto = true;
    require(path.join(SHARED_DIR, 'messages.js'));
    filoMessage({ type: globalThis.SN_MSG.MSG.TESTO_CAMPI, fase: 'ce' })
      .then((r) => { if (r && r.ce) ensureContentScripts(); }, () => {});
  };
  try {
    aPaginaCaricata(() => { for (const ms of [0, 1000, 3000, 8000]) setTimeout(guarda, ms); });
  } catch (_) {}
}

// L'avviso del sito pericoloso non aspetta la pagina costruita: un modulo password già a schermo sopra uno script che
// non arriva mai resterebbe scrivibile senza avviso (#813.1). loadScripts() ritrova questi moduli già caricati.
function startSafebrowse() {
  try { require(path.join(SHARED_DIR, 'messages.js')); } catch (e) { console.error('[Filo CS] messages', e); }
  try { require(path.join(CONTENT_DIR, 'safebrowse.js')); } catch (e) { console.error('[Filo CS] safebrowse', e); }
  try { require(path.join(CONTENT_DIR, 'safebrowseLinks.js')); } catch (e) { console.error('[Filo CS] safebrowseLinks', e); } // #965
}

// Il colore del sito sulla scheda non aspetta la pagina letta per intero: uno script lento a metà pagina lo tratteneva
// per secondi a pagina già a schermo (#1701.r1). Dopo startSafebrowse(), che carica i messaggi.
function startColoreSito() {
  try {
    require(path.join(SHARED_DIR, 'tabColor.js'));
    require(path.join(CONTENT_DIR, 'pageColor.js'));
  } catch (e) { console.error('[Filo CS] colore del sito', e); return; }
  let params = null;
  const parti = () => { try { globalThis.SN_PAGE_COLOR.reportTabIdentityColor(() => params); } catch (_) {} };
  try {
    Promise.resolve(chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.GET_SETTINGS }))
      .then((res) => { params = (res && res.settings && res.settings.tabColor) || null; }, () => {})
      .then(parti);
  } catch (_) { parti(); }
}

try { require('./gestoDiAvvio.js')(); } catch (e) { console.error('[Filo CS] gestoDiAvvio', e); } // #1819 — PRIMA di chi monta i content script
try { require('./campo-in-uso.js').ascolta(window, ipcRenderer); } catch (e) { console.error('[Filo CS] campo in uso', e); }
try { require('./prima-lettera.js').ascolta(window, ipcRenderer); } catch (e) { console.error('[Filo CS] prima lettera', e); }
try { require(path.join(CONTENT_DIR, 'nascitaDeiCampi.js')); } catch (e) { console.error('[Filo CS] nascitaDeiCampi', e); } // #3377 — PRIMA di chi monta i content script: in un riquadro li monta lo stesso clic che apre la casella

if (!IS_SUBFRAME) {
  contentScriptsStarted = true;
  alBuio.dopo(() => {
    startSafebrowse();
    startColoreSito();
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
      start();
    }
  });
} else {
  alBuio.dopo(() => {
    startCookiesInFrame();
    vediCampiDelicati();
    testoDaRimettere();
  });
  // #2556 — una combinazione di tasti deve trovare il riquadro sotto il puntatore anche se nessuno ci ha ancora cliccato.
  try {
    require(path.join(CONTENT_DIR, 'puntatoreQui.js'));
    globalThis.SN_PUNTATORE_QUI.segui((dentro) => { filoMessage({ type: 'combinazioni_stato', puntatore: dentro }).catch(() => {}); });
  } catch (e) { console.error('[Filo CS] puntatore nel riquadro', e); }
  // Un clic, un tasto premuto o il fuoco su un campo dentro il riquadro dicono
  // "sto usando questa cosa": da lì in poi il riquadro deve rispondere come il
  // resto della pagina. Il tasto destro ha il suo cammino (il bridge qui sopra),
  // che monta e rigioca il clic.
  for (const ev of ['pointerdown', 'keydown', 'focusin']) {
    try {
      window.addEventListener(ev, (e) => {
        // Chi segue i gesti (content.js) arriva dopo: il primo glielo si tiene (#4296).
        if (ev !== 'focusin') globalThis.SN_PRIMO_GESTO ||= e;
        ensureContentScripts();
      }, { capture: true, passive: true, once: true });
    } catch (_) {}
  }
  // #1124 — un campo email in un riquadro qui dentro chiede dove sta: il gesto è stato là, ma la misura tocca a noi.
  try {
    window.addEventListener('message', (e) => {
      const segno = e.data && typeof e.data === 'object' ? e.data.filoPropostaEmail : null;
      if (contentScriptsStarted || typeof segno !== 'string' || !e.source) return;
      const sorgente = e.source;
      ensureContentScripts();
      waitForContentScripts(() => { try { globalThis.SN_PROPOSTA_EMAIL?.segno?.(segno, sorgente); } catch (_) {} });
    });
  } catch (_) {}
}

