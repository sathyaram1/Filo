// Le quattro scorciatoie di Filo (Spiega, Traduci, Salva per dopo, Aiuto), sui tasti scelti dall'utente (#842), e lo schermo intero:
// valgono solo con Filo in primo piano, mai come scorciatoie di sistema (#838). Tasti e nomi: src/shared/tasti.js.
// Sentinelle: tests/unit/scorciatoieSoloInFilo.test.mjs, tests/unit/scorciatoieFilo.test.mjs.

const { BrowserWindow } = require('electron');
require('../shared/tasti');
require('../shared/urlNav');
const Strade = require('./services/contatoriStrade');
const { origineDellaFinestrella } = require('./mittente');

// I tasti di serie, combinazione → comando: la scelta dell'utente la tiene SN_TASTI.
const COMMANDS = Object.freeze(Object.fromEntries(globalThis.SN_TASTI.AZIONI_FILO.map((a) => [a.serie, a.id])));

// All'avvio e a ogni cambio delle impostazioni: da qui in poi valgono i tasti nuovi, e i vecchi tornano alla pagina.
function configura(settings) {
  globalThis.SN_TASTI.usaScorciatoieFilo(settings && settings.scorciatoie, settings && settings.combinazioni);
  require('./lettereDiFilo').configura(settings);
  require('./combinazioni').configura(settings);
}

// Le combinazioni degli elementi dei pannelli delle app (#1433): la chat e il salvataggio le confrontano con le quattro,
// quindi il main le segue da quando parte e a ogni cambio dei pannelli.
const PANNELLI = 'sn_pannelli_app';
let pannelliSeguiti = false;
async function seguiPannelli() {
  const Storage = require('./shim/storage');
  if (!pannelliSeguiti) {
    pannelliSeguiti = true;
    Storage.onChanged((cambi) => {
      if (cambi && cambi[PANNELLI]) globalThis.SN_TASTI.usaScorciatoiePannelli(cambi[PANNELLI].newValue);
    });
  }
  try {
    const r = await Storage.get(PANNELLI);
    globalThis.SN_TASTI.usaScorciatoiePannelli(r && r[PANNELLI]);
  } catch (_) {}
}

function comandoDaTasto(input, piattaforma = process.platform) {
  if (!input || input.type !== 'keyDown') return null;
  return globalThis.SN_TASTI.azioneFiloDaTasto(input, piattaforma);
}

// Le Preferenze stanno registrando una combinazione: i tasti che Filo si prende prima
// della pagina (le quattro, schede, zoom, barra) devono arrivarle, o Ctrl+T aprirebbe
// una scheda invece di dire perché non si può. Lo chiede solo una pagina di Filo, e scade da sé.
const REGISTRA_PER_MS = 60_000;
const chiRegistra = new Set();
let scadenzaAscolto = null;
function registraTasti(wc, attivo) {
  if (!wc) return;
  wc._filoRegistraTastiFino = attivo ? Date.now() + REGISTRA_PER_MS : 0;
  if (attivo) chiRegistra.add(wc);
  avvisaLaBarra();
}
// Su Mac la barra dei menu cambia mentre qualcuno registra (src/main/menu.js), e torna com'era anche se la pagina
// che registrava se ne va senza dirlo.
function avvisaLaBarra() {
  for (const wc of chiRegistra) {
    if (!staRegistrandoTasti(wc) || (typeof wc.isDestroyed === 'function' && wc.isDestroyed())) chiRegistra.delete(wc);
  }
  clearTimeout(scadenzaAscolto);
  if (chiRegistra.size) {
    scadenzaAscolto = setTimeout(avvisaLaBarra, REGISTRA_PER_MS + 1000);
    if (scadenzaAscolto.unref) scadenzaAscolto.unref();
  }
  try { require('./menu').registrazioneCambiata(chiRegistra.size > 0); } catch (_) {}
}
function staRegistrandoTasti(wc) {
  return !!(wc && wc._filoRegistraTastiFino && wc._filoRegistraTastiFino > Date.now());
}

// Da chiamare su ogni webContents di Filo che può avere il fuoco (scheda, barra,
// menu a comparsa): il tasto arriva lì solo se Filo è davanti. `finestra` è
// quella su cui agire (o una funzione che la dà), mai un'altra finestra di Filo.
function collegaScorciatoie(wc, finestra) {
  if (!wc || typeof wc.on !== 'function') return;
  // Il doppio Ctrl (#2377) vede ogni tasto e ogni clic: i tocchi valgono da qualunque vista abbia il fuoco.
  const Lettere = require('./lettereDiFilo');
  const Combinazioni = require('./combinazioni');
  wc.on('input-event', (_e, input) => { try { Lettere.mouse(wc, input); } catch (_) {} });
  wc.on('before-input-event', (event, input) => {
    if (staRegistrandoTasti(wc)) return;
    try { if (Lettere.tasto(wc, event, input, finestra)) return; } catch (e) { console.warn('[Filo] doppio Ctrl', e && e.message ? e.message : e); }
    if (tastoSchermoIntero(wc, event, input, finestra)) return;
    if (tastoTastiera(event, input, finestra)) return;
    if (tastoAscolto(event, input, finestra)) return;
    try { if (Combinazioni.tasto(wc, event, input, finestra)) return; } catch (e) { console.warn('[Filo] combinazione di tasti', e && e.message ? e.message : e); }
    const command = comandoDaTasto(input);
    if (!command) return;
    event.preventDefault();
    // Tenuto premuto non si ripete: Alt+S chiuderebbe una scheda dopo l'altra.
    if (input.isAutoRepeat) return;
    dispatch(command, typeof finestra === 'function' ? finestra() : finestra);
  });
}

// Lo schermo intero da tastiera, la stessa commutazione della voce di menu, da qualunque vista abbia il fuoco
// (tranne la pagina che s'è presa lo schermo pieno col suo pulsante: `schermoPienoDi`).
function tastoSchermoIntero(wc, event, input, finestra) {
  if (!input || input.type !== 'keyDown' || !globalThis.SN_TASTI.comandoSchermoIntero(input)) return false;
  const tabs = finestraDelGesto(typeof finestra === 'function' ? finestra() : finestra, 'schermo')?._filoTabs;
  if (!tabs || tabs.schermoPienoDi(wc)) return false;
  event.preventDefault();
  // Tenuto premuto non lampeggia: entra una volta sola. È la stessa azione contata della voce di menu (#1461).
  if (!input.isAutoRepeat) {
    Strade.misura('azione', 'fullscreen', 'scorciatoia', { incognito: !!(tabs.win && tabs.win._filoIncognito) });
    require('./services/azioniContate').azione('fullscreen', () => tabs.toggleContentFullscreen(), { incognito: !!(tabs.win && tabs.win._filoIncognito) });
  }
  return true;
}

// La tastiera su schermo (#1982): apre e chiude, la stessa porta dell'icona della barra e della chat.
function tastoTastiera(event, input, finestra) {
  if (!input || input.type !== 'keyDown' || !globalThis.SN_TASTI.comandoTastiera(input)) return false;
  event.preventDefault();
  const win = finestraDelGesto(typeof finestra === 'function' ? finestra() : finestra, 'finestra');
  if (input.isAutoRepeat || !win) return true;
  require('./services/azioniContate').azione('on-screen-keyboard', () => {
    require('./tastieraSchermo').comanda(win, { via: 'scorciatoia' }).catch(() => {});
    return true;
  }, { incognito: !!win._filoIncognito });
  return true;
}

// L'audio del lettore mentre si scrive nell'Editor (#3492). Solo con una pagina di Filo davanti e un audio da comandare:
// altrimenti il tasto resta di chi c'è.
function tastoAscolto(event, input, finestra) {
  const comando = input && input.type === 'keyDown' ? globalThis.SN_TASTI.comandoAscolto(input) : null;
  if (!comando) return false;
  const tm = (typeof finestra === 'function' ? finestra() : finestra)?._filoTabs;
  if (!tm || !isInternalTab(tm.tabs.find((t) => t.id === tm.activeId))) return false;
  if (!require('./services/lettoreAudioAscolto').comandaDaTasto(tm, comando, { ripetuto: input.isAutoRepeat === true })) return false;
  event.preventDefault();
  return true;
}

// L'URL serve alle schede in transizione, dove `isInternal` non è ancora aggiornato.
function isInternalTab(tab) {
  if (!tab) return false;
  return !!tab.isInternal || String(tab.url || '').startsWith('filo://');
}

// Perché la scheda non si salva per dopo, '' se si salva: SN_URL_NAV.nonSiSalvaPerDopo, per Alt+S e per la chat.
// Nel lettore PDF conta il documento (#3490).
function nonSalvabile(tab) {
  return isInternalTab(tab) && !require('./services/lettorePdf').nonDiFilo(tab) ? 'interna' : globalThis.SN_URL_NAV.nonSiSalvaPerDopo(tab && tab.url);
}

// La finestrella di accesso (#1806): una finestra senza schede nata da una di Filo. Un menu a comparsa non lo è.
const eFinestrella = (w) => !!(w && !w._filoTabs && w._filoOrigine);

// Le scorciatoie vanno alla finestra di Filo che l'utente ha davanti (anche l'incognito):
// `ripiego` vale solo se a fuoco non c'è una finestra con schede (un menu a comparsa).
function finestraDiFilo(ripiego) {
  const viva = (w) => !!(w && w._filoTabs && !(typeof w.isDestroyed === 'function' && w.isDestroyed()));
  let aFuoco = null;
  try { aFuoco = BrowserWindow.getFocusedWindow?.() || null; } catch (_) {}
  if (viva(aFuoco)) return aFuoco;
  if (viva(ripiego)) return ripiego;
  // Da una finestrella vale solo la finestra da cui è nata (#2866): da un incognito mai la normale; chiusa quella, nessuna.
  const finestrella = [ripiego, aFuoco].find(eFinestrella);
  if (finestrella) return origineDellaFinestrella(finestrella);
  try { return (BrowserWindow.getAllWindows?.() || []).find(viva) || null; } catch (_) { return null; }
}

// La finestra su cui agisce un gesto (tasto o lettera del doppio Ctrl) nato in `da`. Da una finestrella le azioni della
// scheda e lo schermo intero non fanno niente: la scheda dietro aspetta l'accesso, come nella barra dei menu (#2031,
// #1066). Quelle della finestra vanno alla sua d'origine, portata davanti; quelle del computer ci vanno e basta (#2866).
// `portata`: 'scheda' | 'schermo' | 'finestra' | 'sistema'.
function finestraDelGesto(da, portata) {
  if (!eFinestrella(da)) return finestraDiFilo(da);
  if (portata !== 'finestra' && portata !== 'sistema') return null;
  const origine = origineDellaFinestrella(da);
  if (origine && portata === 'finestra') { try { require('./window').portaDavanti(origine); } catch (_) {} }
  return origine;
}

// Dove agisce ciò che una finestrella chiede per la finestra (Aiuto, barra laterale), da tasto o da barra dei menu
// (#2934.1): quella da cui è nata; chiusa quella, la normale che la barra ridà anche su Mac senza finestre, ma da un
// incognito nessuna. Senza finestrella (`null`) è la normale ridata. Può essere appena nata: si aspetta `quandoPronta`.
function finestraPerLaFinestrella(finestrella) {
  const origine = origineDellaFinestrella(finestrella);
  if (origine) return origine;
  if (finestrella && finestrella._filoIncognito) return null;
  try { return require('./window').ridaiFinestraNormale(); } catch (_) { return null; }
}

// L'Aiuto laterale e Salva per dopo si contano qui, dove arrivano il tasto, la barra dei menu e chi altro li chiede
// (#1461): la stessa azione dell'icona del tasto destro.
// `via`: la strada del gesto (#1468), il tasto, la barra dei menu o la chat.
const AZIONE_DEL_COMANDO = { 'open-help-sidebar': 'help-sidebar', 'save-for-later': 'save-for-later' };
function dispatch(command, window, via = 'scorciatoia') {
  // Spiega, Traduci e Salva sono della scheda; l'Aiuto è della finestra, come nella barra dei menu.
  if (eFinestrella(window)) {
    const portata = command === 'open-help-sidebar' ? 'finestra' : 'scheda';
    const origine = finestraDelGesto(window, portata);
    // Chiusa la finestra d'origine, l'Aiuto va dove lo manda la barra dei menu (#2934.1).
    const per = origine || (portata === 'finestra' ? finestraPerLaFinestrella(window) : null);
    if (!per) return undefined;
    if (per !== origine) {
      try { require('./window').portaDavanti(per); } catch (_) {}
      return require('./window').quandoPronta(per).then((pronta) => (pronta && !per.isDestroyed() ? dispatch(command, per, via) : undefined));
    }
    window = per;
  }
  const win = finestraDiFilo(window);
  contaStrada(command, via, win);
  const azione = AZIONE_DEL_COMANDO[command];
  if (!azione) return dispatchOra(command, window);
  return require('./services/azioniContate').azione(azione, () => dispatchOra(command, window), { incognito: !!(win && win._filoIncognito) });
}

// Sotto l'avviso del sito l'Aiuto è la domanda dell'avviso, da qualunque strada lo si chieda.
// L'ultima consegnata e da dove: la pagina che la trova muta lo dice (#1468), e conta solo se era il tasto.
let ultima = null;
function daTastoDaPoco(command, entroMs = 5000) {
  return !!ultima && ultima.command === command && ultima.via === 'scorciatoia' && Date.now() - ultima.t <= entroMs;
}

function contaStrada(command, via, win) {
  if (!globalThis.SN_TASTI.AZIONI_FILO.some((a) => a.id === command)) return;
  ultima = { command, via, t: Date.now() };
  const incognito = !!(win && win._filoIncognito);
  Strade.misura('azione', command, via, { incognito });
  if (command !== 'open-help-sidebar') return;
  const tm = win && win._filoTabs;
  const active = tm && tm.tabs.find((t) => t.id === tm.activeId);
  const coperta = !!(active && tm.avvisoSito && tm.avvisoSito.coperta() === active);
  Strade.misura('aiuto', coperta ? 'avviso_sito' : via, { incognito });
}

function dispatchOra(command, window) {
  // Manda al webContents della tab attiva. Se è una pagina interna senza
  // content script, nessuno raccoglie: ok, è il comportamento atteso.
  const win = finestraDiFilo(window);
  if (!win) return;
  const active = win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId);
  if (!active) return;

  if (command === 'save-for-later') {
    // La scheda sta chiudendosi per un Alt+S di prima: questo tocca a quella dopo, in fila (#1283).
    if (passate.has(active.id) || (rafficaInCoda.has(win) && salvataggiInCorso.has(active.id))) {
      rafficaInCoda.set(win, (rafficaInCoda.get(win) || 0) + 1);
      return;
    }
    // La scheda non ha ancora risposto al tasto di prima (in caricamento, bloccata: fino a ATTESA_RICEVUTA_MS): questo
    // aspetta la risposta e poi vale come gli altri, invece di perdersi (#1719).
    if (salvataggiInCorso.has(active.id)) {
      tastiInAttesa.set(win, (tastiInAttesa.get(win) || 0) + 1);
      return;
    }
    // Una pagina filo:// non va salvata né chiusa, come la sua voce del menu che lì non compare; il tasto non resta
    // muto (#1283). La pagina d'errore non è interna: salva il sito che non si è caricato.
    // Un file del computer nemmeno: la lista non lo riaprirebbe (#2371.1).
    const perche = nonSalvabile(active);
    if (perche) {
      Strade.misura('aVuoto', command, 'pagina_interna', { incognito: !!win._filoIncognito });
      try {
        win.webContents.send('shell:toast', {
          text: globalThis.SN_I18N.t(perche === 'interna' ? 'toast_save_internal' : 'toast_save_not_web'),
          opts: { durationSec: 4, unica: 'salva-pagina-interna', tipo: 'salva_pagina_interna' },
        });
      } catch (_) {}
      return;
    }
    return saveForLater(win, active, { raffica: true }).catch((e) => console.warn('[Filo] save-for-later failed', e));
  }
  // Sotto l'avviso del sito pericoloso un pannello della pagina non si vedrebbe: l'Aiuto lì è la domanda a Filo (#813.5).
  const tm = win._filoTabs;
  if (tm.avvisoSito && tm.avvisoSito.coperta() === active) {
    if (command === 'open-help-sidebar') require('./services/interruttoreAiuto').seAcceso(win, () => tm._sbScelta(active, 'chiedi'));
    else Strade.misura('aVuoto', command, 'avviso_sito', { incognito: !!win._filoIncognito });
    return;
  }
  // #2259 — fuori dalla home e dall'Editor l'Aiuto è la chat della home accanto alla pagina: il tasto la apre, ci riporta
  // la tastiera e la chiude. La guida passo passo sulla pagina la chiede quella chat (`guida-sulla-pagina`).
  let indirizzo = String(active.url || '');
  try { indirizzo = active.view.webContents.getURL() || indirizzo; } catch (_) {}
  if (command === 'open-help-sidebar' && tm.chatAccanto && require('./chatAccanto').alPostoDellAiuto(indirizzo)) {
    tm.chatAccanto.comanda('alterna');
    return;
  }
  const wc = active.view.webContents;
  // #405 — la selezione può stare in un riquadro incorporato, e `webContents.send` parla solo
  // col frame principale: questi comandi vanno all'ultimo frame toccato dall'utente.
  const SELECTION_COMMANDS = new Set(['explain-selection', 'translate-selection']);
  let target = wc;
  if (SELECTION_COMMANDS.has(command)) {
    try {
      const frame = wc._filoActiveFrame;
      if (frame && !frame.detached) target = frame;
      // Con la tastiera nei riquadri sopra la pagina (#1509.1) la selezione è la loro.
      const strato = tm.riquadri && tm.riquadri.conTastiera(wc);
      if (strato) target = strato;
    } catch (_) { target = wc; }
  }
  // Il tasto di Filo vale come scelta dell'utente per ciò che la scheda chiede subito dopo (appuntiDaiSiti.js).
  wc._filoScorciatoiaAlle = Date.now();
  // Il tasto della spiegazione l'ha visto il main: vale come gesto su Filo per la chat che la manda (#2259).
  if (command === 'explain-selection') require('./services/permessiPagine').gestoSulloStrato(wc);
  // I tasti battuti mentre l'Aiuto nasce sono suoi, Ctrl+V compreso (#1509.10): li trattiene lo strato da adesso.
  if (command === 'open-help-sidebar' && tm.riquadri && !isInternalTab(active)) {
    try { tm.riquadri.prenota(wc, require('./services/interruttoreAiuto').accesoPer(win)); } catch (_) {}
  }
  try { target.send('shortcut:triggered', { command }); } catch (_) {
    try { wc.send('shortcut:triggered', { command }); } catch (_) {}
  }
}

// #839 — Alt+S e il menu sono la stessa azione: la fa la pagina (savePage nel content script), con la sua
// miniatura, la conferma cliccabile e la chiusura, anche dove Filo è spento. Il main salva da solo solo se la pagina non risponde.
const ATTESA_RICEVUTA_MS = 3500;
const ricevuteInAttesa = new Map();

function consegnaConRicevuta(tab, command, attesaMs = ATTESA_RICEVUTA_MS, context) {
  return new Promise((resolve) => {
    const ricevuta = crypto.randomUUID();
    const chiudi = (presa) => {
      clearTimeout(timer);
      ricevuteInAttesa.delete(ricevuta);
      resolve(presa);
    };
    const timer = setTimeout(() => chiudi(false), attesaMs);
    ricevuteInAttesa.set(ricevuta, { tabId: tab.id, chiudi });
    // `scade`: una pagina che la prende quando il main ha smesso di aspettare non la esegue, se no si salva due volte.
    const scade = Date.now() + attesaMs;
    try { tab.view.webContents.send('shortcut:triggered', { command, ricevuta, context, scade }); } catch (_) { chiudi(false); }
  });
}

// La ricevuta vale solo dalla scheda a cui era stata consegnata. `avanti`: la pagina si chiude da sé e lascia al main la
// scheda dopo (Alt+S a raffica, #1283).
const AVANTI = 'avanti';
function riceviRicevuta(ricevuta, tabId, presa, avanti = false) {
  const attesa = ricevuteInAttesa.get(ricevuta);
  if (!attesa || attesa.tabId !== tabId) return false;
  attesa.chiudi(presa ? (avanti ? AVANTI : true) : false);
  return true;
}

// Un secondo Alt+S sulla scheda che aspetta ancora la pagina o il ripiego non avvia un altro salvataggio con la sua conferma.
const salvataggiInCorso = new Set();

// Le schede che passano avanti, finché si chiudono, e gli Alt+S arrivati intanto per finestra.
const passate = new Set();
const rafficaInCoda = new WeakMap();
// Gli Alt+S arrivati mentre la scheda non aveva ancora risposto al primo, per finestra.
const tastiInAttesa = new WeakMap();

// La scheda che passa avanti si chiude da sé; il tasto vale per quella che resta davanti solo dopo.
async function quandoChiusa(win, tab, entroMs = 5000) {
  const fine = Date.now() + entroMs;
  while (Date.now() < fine) {
    const tm = win && !(win.isDestroyed && win.isDestroyed()) ? win._filoTabs : null;
    if (!tm) return false;
    if (!tm.tabs.some((t) => t.id === tab.id)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

// Torna true a salvataggio fatto (anche dalla pagina), false se ne era già in corso uno. La chat (#2371) non aspetta la
// conferma sulla scheda davanti: la risposta arriva subito e la conferma compare lo stesso.
// `raffica`: solo il tasto. Un secondo Alt+S sulla scheda in conferma la chiude e salva la seguente (#1283); la chat che
// nomina una scheda non deve salvarne un'altra.
async function saveForLater(win, tab, { attendiConferma = true, raffica = false } = {}) {
  if (salvataggiInCorso.has(tab.id)) return false;
  salvataggiInCorso.add(tab.id);
  let entry = null;
  try { entry = await salvaPerDopo(win, tab, { raffica }); } finally { salvataggiInCorso.delete(tab.id); }
  const attesi = tastiInAttesa.get(win) || 0;
  tastiInAttesa.delete(win);
  if (entry === AVANTI) {
    // La coda esiste finché la catena gira: chi arriva intanto ci si mette, e la catena lo consuma.
    const capo = !rafficaInCoda.has(win);
    if (capo) rafficaInCoda.set(win, 0);
    rafficaInCoda.set(win, rafficaInCoda.get(win) + attesi);
    passate.add(tab.id);
    let chiusa = false;
    try { chiusa = await quandoChiusa(win, tab); } finally { passate.delete(tab.id); }
    if (chiusa) await dispatchOra('save-for-later', win);
    if (!capo) return true;
    // Gli Alt+S arrivati mentre si chiudeva: uno per volta, ognuno sulla scheda davanti in quel momento.
    while (chiusa && (rafficaInCoda.get(win) || 0) > 0) {
      rafficaInCoda.set(win, rafficaInCoda.get(win) - 1);
      await dispatchOra('save-for-later', win);
    }
    rafficaInCoda.delete(win);
    return true;
  }
  if (entry && attendiConferma) await confermaSullaSchedaDavanti(win, entry);
  else if (entry) confermaSullaSchedaDavanti(win, entry).catch(() => {});
  // Gli Alt+S arrivati prima della risposta, uno per volta sulla scheda davanti: la prima, se ha preso il tasto, è in
  // conferma e passa avanti come in ogni raffica.
  for (let i = 0; i < attesi; i += 1) await dispatchOra('save-for-later', win);
  return true;
}

// Il ripiego scrive dove scriverebbe la pagina passando dall'IPC: in incognito, nella memoria della sessione e non sul disco.
function comeLaFinestra(win, lavoro) {
  return win && win._filoIncognito ? require('./shim/storage').runIncognito(lavoro) : lavoro();
}

async function salvaPerDopo(win, tab, { raffica = false } = {}) {
  const { handleMessage } = require('./services/handlers');
  const { dallaScheda } = require('./services/miniature');
  const { MSG } = globalThis.SN_MSG;
  // I dati della scheda si fotografano prima di ogni attesa: un redirect intanto farebbe salvare la pagina sbagliata (#334).
  const url = tab.url;
  const title = tab._titoloInAttesa ? '' : tab.title;
  // L'icona già scaricata con la sessione della scheda (proxy compreso): la voce ne tiene la copia (#1273).
  const favicon = tab.favicon || '';
  // Chiesto a Filo (tasto, barra dei menu, chat) vale come la voce del menu: senza, il salvataggio che la pagina fa
  // per lui da un sito si rifiuta per mancanza di gesto (#2927).
  require('./services/permessiPagine').gestoSulloStrato(tab.view && tab.view.webContents);
  // Il lettore PDF non ha il content script: nessuno risponderebbe, e l'attesa si vedrebbe tutta.
  const presa = require('./services/lettorePdf').idDellaScheda(tab) ? false
    : await consegnaConRicevuta(tab, 'save-for-later', ATTESA_RICEVUTA_MS, raffica ? { raffica: true } : undefined);
  if (presa === AVANTI) return AVANTI;
  if (presa) return null;
  // Pagina che non l'ha presa (ancora in caricamento, bloccata): si salva comunque, prima della miniatura.
  // Il sito che non ha ancora risposto lascia alla scheda il titolo di Filo (tabs.js): la carta prende il titolo arrivato
  // intanto o l'indirizzo, e niente foto di una scheda vuota (#2934).
  const senzaTitolo = (t) => !t || t === 'Nuova scheda';
  const arrivato = tab.url === url && !tab._titoloInAttesa && !senzaTitolo(tab.title) ? tab.title : '';
  const titolo = senzaTitolo(title) ? arrivato : title;
  const entry = await comeLaFinestra(win, async () => {
    const faviconDaChiedere = favicon ? '' : require('./services/iconeVecchie').dichiarataDa(tab, url);
    const res = await handleMessage({ type: MSG.SAVE_PAGE, page: { url, title: titolo, favicon, faviconDaChiedere }, proxy: tab.proxy || null });
    const thumbnail = titolo ? await dallaScheda(tab.view.webContents) : '';
    if (thumbnail && res?.entry?.id) await globalThis.SN_SAVED_PAGES.setThumbnail(res.entry.id, thumbnail);
    return res?.entry;
  });
  try { win._filoTabs.closeTab(tab.id, { via: 'salva_per_dopo' }); } catch (_) {}
  return entry;
}

// La scheda salvata non poteva mostrare la conferma: la mostra quella che l'utente ha davanti adesso, senza chiudersi.
// Vale solo quando una pagina l'ha presa: la scheda nata al posto dell'ultima, o una che sta navigando, la prima la perde.
// Gli avvisi della cornice finiscono sotto la pagina, per questo non passa di lì.
async function confermaSullaSchedaDavanti(win, entry, { tentativoMs = 800, totaleMs = 10000 } = {}) {
  if (!entry?.id) return false;
  const context = { entry: { id: entry.id }, conferma: crypto.randomUUID() };
  const fine = Date.now() + totaleMs;
  while (Date.now() < fine) {
    const tm = win && !(win.isDestroyed && win.isDestroyed()) ? win._filoTabs : null;
    if (!tm) return false;
    const davanti = tm.tabs.find((t) => t.id === tm.activeId);
    if (davanti && await consegnaConRicevuta(davanti, 'save-for-later-confirm', tentativoMs, context)) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

module.exports = {
  collegaScorciatoie, comandoDaTasto, configura, seguiPannelli, registraTasti, staRegistrandoTasti, dispatch, saveForLater, daTastoDaPoco,
  consegnaConRicevuta, riceviRicevuta, confermaSullaSchedaDavanti, isInternalTab, nonSalvabile, finestraDiFilo, finestraDelGesto, eFinestrella,
  finestraPerLaFinestrella, COMMANDS,
};
