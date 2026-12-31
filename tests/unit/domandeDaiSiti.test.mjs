// #589.1, #1527 — da una pagina che non è di Filo il main risponde solo alle domande e sui canali che il codice di Filo
// dentro le pagine usa davvero (liste in impostazioniPerOrigine.js), ognuna col suo confine; ogni canale di ipc.js
// dichiara chi ci parla. Senza il lavoro è ROSSO: memoria, pagine salvate e stato rispondevano a qualunque sito.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { definisceMessaggi } from '../helpers/sorgenteMessaggi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

require(join(ROOT, 'src', 'shared', 'messages.js'));
const { MSG } = globalThis.SN_MSG;
const W = require(join(ROOT, 'src', 'main', 'services', 'impostazioniPerOrigine.js'));
const O = require(join(ROOT, 'src', 'main', 'services', 'handlers', 'origine.js'));

const leggi = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/^\s*\/\/.*$/gm, '');

// Gli script che girano nelle pagine web: i moduli del preload impacchettato (preloadPacchetto.js).
function moduliDelPreload() {
  const { componi } = require(join(ROOT, 'src', 'main', 'preloadPacchetto.js'));
  return componi().moduli.filter((m) => m.endsWith('.js')).map((f) => ({ f, src: leggi(f) }));
}
// constants.js porta i nomi delle azioni dei modelli, non domande al main: alcune si chiamano come un tipo.
function scriptDeiSiti() {
  const file = moduliDelPreload().filter(({ f }) => /^src\/(?:preload|content|shared)\//.test(f)
    && !definisceMessaggi(f) && !f.endsWith('/constants.js'));
  assert.ok(file.some(({ f }) => f.endsWith('content/content.js')) && file.length > 20, 'elenco degli script dei siti non trovato');
  return file;
}

function fileJs(dir, out = []) {
  for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) fileJs(rel, out); else if (e.name.endsWith('.js')) out.push(rel);
  }
  return out;
}

// I tipi che hanno un handler nel main (`on(MSG.X, …)` o `on('x', …)`).
function tipiRegistrati() {
  const tipi = new Set();
  for (const f of fileJs('src/main')) {
    for (const m of leggi(f).matchAll(/(?<![.\w$])on\(\s*(?:MSG\.([A-Z_0-9]+)|'([\w:-]+)')\s*,/g)) tipi.add(m[1] ? MSG[m[1]] : m[2]);
  }
  return tipi;
}

// I tipi che uno script può mettere in un messaggio, comunque ci arrivino: `type: MSG.X`, una costante, un argomento
// (il tipo nominato altrove come MSG.X, MSG().X o scritto per esteso fra apici, #589.1 giro 5).
function tipiNominati(src, registrati) {
  const tipi = new Set();
  for (const m of src.matchAll(/\bMSG(?:\(\))?\??\.([A-Z_0-9]+)/g)) if (MSG[m[1]]) tipi.add(MSG[m[1]]);
  for (const m of src.matchAll(/'([\w:-]+)'/g)) if (registrati.has(m[1])) tipi.add(m[1]);
  return tipi;
}

// Nominati da un modulo caricato nelle pagine, ma mai chiesti da lì.
const NOMINATI_MA_NON_CHIESTI = new Map([
  ['feedback_fetch', 'shared/feedback.js lo chiede solo dal ponte window.filo delle pagine di Filo'],
  ['lettore_audio_salva', 'content/popup.js toglie «Non mandare ai modelli» solo dalle pagine di Filo (#3492)'],
]);

test('da un sito passano le domande dei content script, le altre no', () => {
  // Gli appunti e la loro cronologia passano la lista per lo strato dei riquadri: il loro cancello è appuntiDaiSiti.js.
  for (const t of ['get_settings', 'save_page', 'close_tab', 'ai_request', '_storage:get', 'get_clipboard_history']) {
    assert.equal(W.domandaAmmessaDaUnSito(t), true, t);
  }
  const personali = [
    MSG.FILO_GET_MEMORY, MSG.GET_SAVED_PAGES, MSG.FILO_GET_STATE, MSG.GET_ARCHIVED_TABS, MSG.WALLET_STATE,MSG.AUTH_SIGNOUT, MSG.OPEN_INCOGNITO, MSG.CLOSE_ALL_TABS, '_tabs:remove', '_tabs:create', '_storage:clear',
  ];
  for (const t of personali) {
    assert.ok(t, 'un tipo della prova non esiste più');
    assert.equal(W.domandaAmmessaDaUnSito(t, { inVista: true, schedaInVista: true }), false, t);
  }
  for (const t of ['', undefined, null, 42, {}, 'GET_SETTINGS', ' get_settings', '__proto__', 'constructor']) {
    assert.equal(W.domandaAmmessaDaUnSito(t, { inVista: true }), false, String(t));
  }
});

test('le fotografie da un sito le chiede solo la scheda in primo piano', () => {
  const tutto = { inVista: true, schedaInVista: true, disegnoSullaBarra: true };
  for (const t of W.DOMANDE_WEB_IN_VISTA) {
    assert.ok(W.DOMANDE_WEB.has(t), `${t} deve essere prima di tutto una domanda ammessa`);
    assert.equal(W.domandaAmmessaDaUnSito(t, tutto), true, t);
    assert.equal(W.domandaAmmessaDaUnSito(t, { ...tutto, inVista: false }), false, t);
    assert.equal(W.domandaAmmessaDaUnSito(t), false, t);
  }
  assert.ok(W.DOMANDE_WEB_IN_VISTA.has(MSG.CAPTURE_VISIBLE_TAB) && W.DOMANDE_WEB_IN_VISTA.has(MSG.CAPTURE_FEEDBACK_TOPBAR));
});

test('ciò che cambia la vista dell\'utente lo chiede solo la scheda in primo piano, da ogni suo riquadro', () => {
  for (const t of [MSG.SHELL_ACTION, MSG.TOGGLE_FULLSCREEN, MSG.EXIT_FULLSCREEN, MSG.OPEN_URL, MSG.OPEN_NEW_TAB,
    MSG.OPEN_HOME, MSG.OPEN_OPTIONS, MSG.FILO_RUN_ACTION, MSG.FILO_CONFIRM_ACTION, MSG.AUTH_SIGNIN_CLIC,
    MSG.APRI_COLLEGAMENTO_FILO, MSG.APRI_COMUNQUE, MSG.WALLET_INVITE_OPEN, MSG.FILA_FINESTRA_ESEGUI, MSG.GETTONE_SCHEDA]) {
    assert.ok(t && W.DOMANDE_WEB_SCHEDA_IN_VISTA.has(t), String(t));
  }
  for (const t of W.DOMANDE_WEB_SCHEDA_IN_VISTA) {
    assert.ok(W.DOMANDE_WEB.has(t), `${t} deve essere prima di tutto una domanda ammessa`);
    const msg = { type: t, on: true, op: 'apri' };
    assert.equal(W.domandaAmmessaDaUnSito(t, { schedaInVista: true }, msg), true, `${t} da un riquadro della scheda in vista`);
    assert.equal(W.domandaAmmessaDaUnSito(t, { inVista: true }, msg), false, `${t} da una finestrella che si vede ma non si usa (#2934)`);
    assert.equal(W.domandaAmmessaDaUnSito(t, { schedaInVista: false }, msg), false, `${t} da una scheda di sfondo`);
  }
  assert.equal(W.domandaAmmessaDaUnSito(MSG.FEEDBACK_ANNOTATE, {}, { type: MSG.FEEDBACK_ANNOTATE, on: false }), true,
    'spegnere l\'ombra del feedback lo chiede anche una pagina che si chiude in secondo piano');
  assert.equal(W.domandaAmmessaDaUnSito(MSG.GETTONE_SCHEDA, {}, { type: MSG.GETTONE_SCHEDA, op: 'nascondi' }), true);
  assert.equal(W.domandaAmmessaDaUnSito(MSG.CLOSE_TAB, {}), true, 'chiudere sé stessa resta a ogni scheda');
});

test('la foto della barra a un sito solo mentre l\'utente ci ha disegnato sopra', () => {
  assert.equal(W.domandaAmmessaDaUnSito(MSG.CAPTURE_FEEDBACK_TOPBAR, { inVista: true }), false);
  assert.equal(W.domandaAmmessaDaUnSito(MSG.CAPTURE_FEEDBACK_TOPBAR, { inVista: true, disegnoSullaBarra: true }), true);
  assert.equal(W.domandaAmmessaDaUnSito(MSG.CAPTURE_VISIBLE_TAB, { inVista: true }), true);
});

test('le domande di un gesto dell\'utente: quali lo vogliono, e quali lo spendono', () => {
  for (const t of [MSG.SAVE_PAGE, MSG.SAVE_LINK, MSG.SET_SAVED_PAGE_THUMB, MSG.UPDATE_SETTINGS, MSG.SUBMIT_FEEDBACK,
    MSG.REDTEAM_SUBMIT, MSG.DOWNLOAD_IMAGE, MSG.DOWNLOAD_MEDIA, MSG.DOWNLOAD_LINK,
    MSG.GEO_PROPOSE_ACCEPT, MSG.SAVE_PATH, MSG.SAVE_STREAMING_VIDEO]) {
    assert.equal(W.vuoleUnGesto(t, { type: t }), true, t);
  }
  for (const t of W.DOMANDE_WEB_COL_GESTO) assert.ok(W.DOMANDE_WEB.has(t), `${t} deve essere prima di tutto una domanda ammessa`);
  for (const t of W.DOMANDE_WEB_UNA_PER_GESTO) assert.ok(W.DOMANDE_WEB_COL_GESTO.has(t), t);
  for (const k of W.CHIAVI_STORAGE_WEB_COL_GESTO) assert.ok(W.CHIAVI_STORAGE_WEB.includes(k), k);
  assert.equal(W.vuoleUnGesto('_storage:remove', { keys: 'sn_autocorrect' }), true);
  assert.equal(W.vuoleUnGesto('_storage:set', { obj: { sn_personal_dict: [] } }), true);
  assert.equal(W.vuoleUnGesto('_storage:set', { obj: { 'sn_feedback_draft_text@https://a.example': 'bozza' } }), false, 'le bozze si scrivono a ogni tasto');
  assert.equal(W.vuoleUnGesto(MSG.GET_SETTINGS, {}), false);
});

test('il segno dell\'installazione non si legge da un sito', () => {
  assert.ok(!W.CHIAVI_STORAGE_WEB.includes('sn_feedback_client_id'));
  assert.deepEqual(W.chiaviStoragePerOrigine(['sn_feedback_client_id', 'settings'], 'https://sito.example/'), ['settings']);
});

test('da un sito il «Ha funzionato?» vale solo per l\'indirizzo della pagina che lo chiede', () => {
  const chiedi = (rawUrl) => ({ type: MSG.SAVE_PATH, payload: { session: { rawUrl } } });
  const pagina = { indirizzi: ['https://negozio.example/carrello?x=1', 'https://negozio.example/carrello?x=1'] };
  assert.equal(W.domandaAmmessaDaUnSito(MSG.SAVE_PATH, pagina, chiedi('https://negozio.example/carrello')), true);
  for (const altro of ['https://banca.example/', 'https://negozio.example.attacco.example/', '', undefined]) {
    assert.equal(W.domandaAmmessaDaUnSito(MSG.SAVE_PATH, pagina, chiedi(altro)), false, String(altro));
  }
});

test('un gesto vero e recente; i salvataggi uno per gesto', () => {
  const P = require(join(ROOT, 'src', 'main', 'services', 'permessiPagine.js'));
  assert.equal(P.gestoPerFilo({}), false, 'senza gesto no');
  assert.equal(P.gestoPerFilo(null, 'save_page'), false);
  assert.equal(P.gestoPerFilo({ _filoGestoAlle: Date.now() - P.GESTO_FILO_MS - 1 }), false, 'un gesto vecchio no');
  const wc = { _filoGestoUiAlle: Date.now() };
  assert.equal(P.gestoPerFilo(wc), true, 'il clic sul menu di Filo nella pagina vale');
  assert.equal(P.gestoPerFilo(wc, 'save_page'), true);
  assert.equal(P.gestoPerFilo(wc, 'save_page'), false, 'un clic, un salvataggio');
  assert.equal(P.gestoPerFilo(wc, 'save_link'), true, 'ogni voce ha il suo conto');
  wc._filoGestoUiAlle += 1;
  assert.equal(P.gestoPerFilo(wc, 'save_page'), true, 'un gesto nuovo, un salvataggio nuovo');
});

test('un margine solo per il gesto: le domande di Filo e l\'apertura di una pagina di Filo da un sito (#1822)', () => {
  const P = require(join(ROOT, 'src', 'main', 'services', 'permessiPagine.js'));
  const sito = (fa) => ({ wc: { _filoGestoAlle: Date.now() - fa }, url: 'https://sito.example/', interna: false });
  for (const fa of [1000, P.GESTO_FILO_MS - 2000, P.GESTO_FILO_MS + 2000]) {
    const s = sito(fa);
    assert.equal(!O.filoNegatoAllaPagina('filo://credits/credits.html', s, 'https://sito.example/'), P.gestoPerFilo(s.wc), `${fa} ms dopo il clic`);
  }
  assert.doesNotMatch(readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'origine.js'), 'utf8'), /_MS\s*=\s*\d/, 'origine.js non tiene un suo margine');
});

test('la domanda d\'invito di un sito vuole un gesto, come il collegamento d\'invito (#1822)', () => {
  assert.equal(W.vuoleUnGesto(MSG.WALLET_INVITE_OPEN, {}), true);
});

test('chi è un sito: conta la vista, non l\'indirizzo che porta', () => {
  assert.equal(O.daUnSito('', {}), false, 'una chiamata interna al main non ha mittente');
  assert.equal(O.daUnSito('', undefined), false);
  assert.equal(O.daUnSito('filo://home/home.html', { url: 'filo://home/home.html', interna: true }), false);
  assert.equal(O.daUnSito('', { isShell: true }), false);
  for (const [origine, mittente] of [
    ['https://sito.example/', {}],
    ['http://127.0.0.1:8080/1', { url: 'http://127.0.0.1:8080/1', wc: {} }],
    ['about:blank', { url: 'about:blank' }],
    ['', { url: 'filo://home/home.html', interna: false, wc: {} }],
    ['', { wc: {} }],
    ['file:///C:/x.html', { url: 'file:///C:/x.html' }],
  ]) assert.equal(O.daUnSito(origine, mittente), true, `${origine} / ${JSON.stringify(mittente)}`);
});

test('la finestrella di accesso è in uso solo mentre l\'utente la usa: attiva o appena toccata (#2934)', () => {
  const A = require(join(ROOT, 'src', 'main', 'services', 'appuntiDaiSiti.js'));
  const finestrella = (visibile, { ridotta = false, attiva = true } = {}) => ({
    isDestroyed: () => false, isVisible: () => visibile, isMinimized: () => ridotta, isFocused: () => attiva,
  });
  const win = { _filoTabs: { activeId: 7, inVista: () => true } };
  const wc = {};
  assert.equal(A.mittenteInUso({ win, wc, tab: null, finestrella: finestrella(true) }), true);
  assert.equal(A.mittenteInUso({ win, wc, tab: null, finestrella: finestrella(false) }), false, 'nascosta');
  assert.equal(A.mittenteInUso({ win, wc, tab: null, finestrella: finestrella(true, { ridotta: true }) }), false, 'ridotta a icona');
  assert.equal(A.mittenteInUso({ win, wc, tab: null, finestrella: finestrella(true, { attiva: false }) }), false, 'coperta da un\'altra finestra');
  assert.equal(A.mittenteInUso({ win, wc: { _filoGestoUiAlle: Date.now() }, tab: null, finestrella: finestrella(true, { attiva: false }) }), true, 'appena scelta una voce del menu di Filo');
  assert.equal(A.mittenteInUso({ win, wc: { _filoGestoAlle: Date.now() - 60000 }, tab: null, finestrella: finestrella(true, { attiva: false }) }), false, 'toccata un minuto fa');
  assert.equal(W.domandaAmmessaDaUnSito('open_url', { schedaInVista: A.mittenteInUso({ win, wc, tab: null, finestrella: finestrella(true) }) }), true);
  assert.equal(W.domandaAmmessaDaUnSito('toggle_fullscreen', { schedaInVista: A.mittenteInUso({ win, wc, tab: null, finestrella: finestrella(true, { attiva: false }) }) }), false);
  // La scheda: in uso è in vista, che la finestra ridotta a icona spegne (tabs.js inVista).
  const tm = { activeId: 7, inVista: (id) => id === 7 && !tm.ridotta, ridotta: false };
  const scheda = { win: { _filoTabs: tm, isDestroyed: () => false }, wc, tab: { id: 7 } };
  assert.equal(A.mittenteInUso(scheda), true);
  tm.ridotta = true;
  assert.equal(A.mittenteInUso(scheda), false, 'finestra ridotta a icona');
});

// #1822.1 — «chi chiede sta in ciò che l'utente guarda» stava due volte, e le due rispondevano diverso (finestra ridotta a
// icona, finestrella): ora il filtro dei siti, le foto, gli appunti e il microfono chiedono allo stesso modulo.
test('sentinella (#1822.1): una regola sola per «in vista»', () => {
  const handlers = leggi('src/main/services/handlers.js');
  const corpo = handlers.slice(handlers.indexOf('function ammessaDaUnSito'), handlers.indexOf('async function handleMessage'));
  assert.match(corpo, /schedaInVista: require\('\.\/appuntiDaiSiti'\)\.mittenteInUso\(sender\)/);
  assert.match(corpo, /inVista: Boolean\(require\('\.\/fotoDellaPagina'\)\.paginaDaFotografare\(sender\)\)/);
  assert.match(leggi('src/main/services/microfonoDiFilo.js'), /mittenteInVista\(info\)/);
  for (const f of fileJs('src/main')) {
    assert.doesNotMatch(leggi(f), /function (?:schedaInPrimoPiano|inPrimoPiano|finestrellaInUso)\b/, `${f} tiene una sua regola di «in vista»`);
  }
});

// #1822.1 — il segno «clic sull'interfaccia di Filo» lo manda il preload, e un sito che ne rompe il confine lo manderebbe
// da solo: dà il gesto a Filo solo dopo un input che il main ha visto davvero su quella scheda.
test('il segno di un clic sull\'interfaccia di Filo vale come gesto solo dopo un input vero visto dal main', () => {
  const P = require(join(ROOT, 'src', 'main', 'services', 'permessiPagine.js'));
  const nuova = () => {
    const ascolti = {};
    const wc = {
      isDestroyed: () => false, getURL: () => 'https://sito.example/', mainFrame: { frameTreeNodeId: 1, origin: 'https://sito.example' },
      on: (ev, fn) => { (ascolti[ev] ||= []).push(fn); }, once: (ev, fn) => { (ascolti[ev] ||= []).push(fn); },
      emetti: (ev, ...a) => { for (const fn of ascolti[ev] || []) fn(...a); },
    };
    P.seguiGesti(wc);
    return wc;
  };

  const finto = nuova();
  assert.equal(P.segnoDiFilo(finto), false, 'senza input il segno non è un gesto');
  assert.equal(P.gestoPerFilo(finto), false, 'e niente passa per lui');
  assert.equal(P.gestoPerFilo(finto, 'save_page'), false);

  const clic = nuova();
  clic.emetti('input-event', {}, { type: 'mouseDown', button: 'left' });
  assert.equal(P.segnoDiFilo(clic), true, 'il clic vero sull\'interfaccia di Filo vale');
  assert.equal(P.gestoPerFilo(clic), true);

  // #3491 — il clic prima della ricevuta aspetta di sapere di chi è: sul lettore video di Filo è di Filo, su un sito no.
  const appenaAperta = (vestita) => {
    const wc = nuova();
    Object.assign(wc, { _filoSenzaRicevuta: true, _filoInputSospesi: [] });
    if (vestita) { P.vestitaDiFilo(wc); wc._filoVestitaDal -= 5; }
    wc.emetti('input-event', {}, { type: 'mouseDown', button: 'left' });
    return P.segnoDiFilo(wc);
  };
  assert.equal(appenaAperta(true), true, 'un clic sulle icone del lettore appena aperto vale');
  assert.equal(appenaAperta(false), false, 'lo stesso clic su un sito no');

  const destro = nuova();
  destro.emetti('context-menu', {}, { frame: { frameTreeNodeId: 9, origin: 'https://altro.example' } });
  assert.equal(P.segnoDiFilo(destro), true,'il tasto destro in un riquadro d\'altra origine vale');

  const vecchio = nuova();
  vecchio.emetti('input-event', {}, { type: 'mouseDown', button: 'left' });
  vecchio._filoGestoVeroAlle -= 10000; vecchio._filoGestoAlle -= 10000;
  const suo = vecchio._filoGestoAlle;
  assert.equal(P.segnoDiFilo(vecchio), false, 'un input di dieci secondi fa no');
  assert.equal(vecchio._filoGestoUiAlle, suo, 'il gesto che c\'era resta a Filo, senza allungarsi');

  const pagina = nuova();
  P.gestoDellaPagina(pagina, pagina.mainFrame);
  P.segnoDiFilo(pagina);
  assert.equal(P.gestoPerUnaFinestra(pagina, 'https://sito.example/'), false, 'il segno finto toglie comunque il gesto alla pagina');

  // #1822.1 giro 1 — tasto destro in un riquadro d'altra origine e voce scelta con calma: il gesto del tasto destro vale.
  const calma = nuova();
  calma.emetti('context-menu', {}, { frame: { frameTreeNodeId: 9, origin: 'https://altro.example' } });
  calma._filoMenuAperto.alle -= 5000; calma._filoGestoAlle -= 5000;
  assert.equal(P.segnoDiFilo(calma), false);
  assert.equal(P.gestoPerFilo(calma), true, 'la voce scelta cinque secondi dopo il tasto destro passa');

  // Il gesto resta alla pagina dove è nato: quella d'arrivo non lo eredita, né col segno.
  const arrivo = nuova();
  arrivo.emetti('input-event', {}, { type: 'mouseDown', button: 'left' });
  P.gestoSulloStrato(arrivo);
  arrivo.emetti('did-start-navigation', { isMainFrame: true, isSameDocument: false, url: 'https://altro.example/' });
  assert.equal(P.gestoPerFilo(arrivo), false, 'il menu di Filo usato sulla pagina di prima non vale qui');
  assert.equal(P.segnoDiFilo(arrivo), false, 'il clic sulla pagina di prima non convalida il segno');
  assert.equal(P.gestoPerFilo(arrivo), false);
});

// #1822.2 — mentre la pagina d'arrivo carica a schermo c'è ancora quella di prima: il clic dato lì resta suo.
test('il clic dato alla pagina di prima mentre quella d\'arrivo carica non passa alla pagina d\'arrivo', () => {
  const P = require(join(ROOT, 'src', 'main', 'services', 'permessiPagine.js'));
  const wc = schedaFinta(P);
  wc.emetti('input-event', {}, { type: 'mouseDown', button: 'left' });
  wc.emetti('did-start-navigation', { isMainFrame: true, isSameDocument: false, url: 'https://lento.example/' });
  wc.emetti('input-event', {}, { type: 'mouseDown', button: 'left' });
  P.gestoDellaPagina(wc, wc.mainFrame);
  P.gestoSulloStrato(wc);
  assert.equal(P.gestoPerFilo(wc), true, 'finché la pagina di prima è a schermo il suo clic vale per lei');
  wc.emetti('did-navigate', {}, 'https://lento.example/', 200);
  assert.equal(P.gestoPerFilo(wc), false, 'la pagina d\'arrivo non ha il secondo clic');
  assert.equal(P.gestoPerUnaFinestra(wc, 'https://lento.example/'), false, 'né per aprire una finestra');
  assert.equal(P.segnoDiFilo(wc), false, 'né per convalidare il segno');
  assert.equal(P.gestoPerFilo(wc), false);

  // La scheda nata da un clic tiene il gesto ereditato per la sua catena (#664 giro 2), anche dopo l'arrivo.
  const nata = schedaFinta(P);
  P.ereditaGesto(nata);
  nata.emetti('did-navigate', {}, 'about:blank', 200);
  assert.equal(P.gestoDellUtente(nata), true);
});

// #1822.2 — il segno «clic sull'interfaccia di Filo» ripetuto dopo un clic solo non dà un gesto nuovo a ogni invio.
test('il segno ripetuto dopo un clic solo cade sullo stesso gesto: una domanda «una volta» passa una volta', async () => {
  const P = require(join(ROOT, 'src', 'main', 'services', 'permessiPagine.js'));
  const wc = schedaFinta(P);
  wc.emetti('input-event', {}, { type: 'mouseDown', button: 'left' });
  const passate = { save_page: 0, save_path: 0 };
  for (let i = 0; i < 4; i++) {
    assert.equal(P.segnoDiFilo(wc), true);
    for (const k of Object.keys(passate)) if (P.gestoPerFilo(wc, k)) passate[k]++;
    await new Promise((ok) => setTimeout(ok, 5));
  }
  assert.deepEqual(passate, { save_page: 1, save_path: 1 });
  wc.emetti('input-event', {}, { type: 'mouseUp', button: 'left' });
  assert.equal(P.gestoPerFilo(wc, 'save_page'), false, 'il tasto rilasciato sull\'interfaccia di Filo non è un gesto nuovo');
  await new Promise((ok) => setTimeout(ok, 5));
  wc.emetti('input-event', {}, { type: 'mouseDown', button: 'left' });
  P.segnoDiFilo(wc);
  assert.equal(P.gestoPerFilo(wc, 'save_page'), true, 'un clic nuovo, un salvataggio nuovo');
});

// #1822.3 — il documento arrivato che non ha ancora disegnato non riceve input: il clic dato lì è per la pagina di prima,
// e conta per la nuova solo quando lei dice di averlo ricevuto.
test('l\'input dato alla pagina d\'arrivo conta solo con la sua ricevuta; senza, dopo i 4 s in cui Chromium tiene quella di prima', async (t) => {
  const P = require(join(ROOT, 'src', 'main', 'services', 'permessiPagine.js'));
  let ora = 9_000_000;
  t.mock.method(Date, 'now', () => ora);
  const clic = (wc) => wc.emetti('input-event', {}, { type: 'mouseDown', button: 'left' });
  const arriva = (wc) => {
    wc.emetti('did-start-navigation', { isMainFrame: true, isSameDocument: false, url: 'https://subito.example/' });
    wc.emetti('did-navigate', {}, 'https://subito.example/', 200);
  };

  // La pagina arrivata mette qualcosa a schermo, e Filo la fotografa.
  const mostra = async (wc) => {
    wc.schermo = 0xff000000;
    while (wc._filoVuotaFinoA > ora) await new Promise((ok) => setTimeout(ok, 5));
  };

  const scartato = schedaFinta(P);
  arriva(scartato);
  ora += 400;
  clic(scartato);
  scartato.emetti('input-event', {}, { type: 'rawKeyDown', key: 'Enter' });
  scartato.emetti('before-input-event', {}, { type: 'keyDown', key: 'Enter' });
  await Promise.resolve();
  assert.equal(P.gestoPerFilo(scartato), false, 'il secondo clic di un doppio clic, scartato da Chromium');
  assert.equal(P.gestoPerUnaFinestra(scartato, 'https://subito.example/'), false);
  ora += 1500;
  await mostra(scartato);
  assert.equal(P.gestoDellaPagina(scartato, scartato.mainFrame), true, 'la ricevuta di un clic nuovo');
  assert.equal(P.gestoPerFilo(scartato), false, 'non porta dietro il clic scartato');
  ora += 100;
  clic(scartato);
  assert.equal(P.gestoPerFilo(scartato), true, 'dopo la ricevuta il clic conta subito');

  const ricevuto = schedaFinta(P);
  arriva(ricevuto);
  await mostra(ricevuto);
  ora += 600;
  clic(ricevuto);
  ricevuto.emetti('input-event', {}, { type: 'mouseUp', button: 'left' });
  assert.equal(P.gestoPerFilo(ricevuto), false);
  ora += 5;
  assert.equal(P.gestoDellaPagina(ricevuto, ricevuto.mainFrame), true, 'la pagina riferisce il clic che ha avuto');
  assert.equal(P.gestoPerFilo(ricevuto), true);

  // #1822.3 giro 1 — il segno del clic su Filo lo può mandare il sito da solo: non è la ricevuta del clic scartato.
  const segno = schedaFinta(P);
  arriva(segno);
  ora += 450;
  clic(segno);
  ora += 100;
  assert.equal(P.segnoDiFilo(segno), false, 'il segno non convalida il clic dato alla pagina di prima');
  assert.equal(P.gestoPerFilo(segno), false, 'né lo fa contare per il sito arrivato');
  assert.equal(P.gestoPerFilo(segno, 'save_page'), false);

  // #1822.3 giro 1 — anche il tasto dato alla pagina arrivata conta con la sua ricevuta.
  const tasto = schedaFinta(P);
  arriva(tasto);
  await mostra(tasto);
  ora += 500;
  tasto.emetti('input-event', {}, { type: 'rawKeyDown', key: 'Enter' });
  tasto.emetti('before-input-event', {}, { type: 'keyDown', key: 'Enter' });
  await Promise.resolve();
  assert.equal(P.gestoPerFilo(tasto), false);
  ora += 5;
  assert.equal(P.gestoDellaPagina(tasto, tasto.mainFrame, { key: 'Enter', code: 'Enter' }), true, 'la pagina riferisce il tasto');
  assert.equal(P.gestoPerFilo(tasto), true, 'il tasto ricevuto vale');
  assert.equal(P.gestoPerUnaFinestra(tasto, 'https://sito.example/'), true, 'anche per una finestra');

  // #1822.3 giro 1 — una pagina di Filo non manda ricevute: il suo clic subito dopo l'apertura vale subito.
  const diFilo = schedaFinta(P, { url: 'filo://newtab/newtab.html' });
  arriva(diFilo);
  ora += 300;
  clic(diFilo);
  assert.equal(P.gestoDellUtente(diFilo), true, 'il clic sulla pagina di Filo appena aperta');

  const destro = schedaFinta(P);
  arriva(destro);
  destro.emetti('input-event', {}, { type: 'mouseDown', button: 'right' });
  destro.emetti('context-menu', {}, { frame: destro.mainFrame });
  assert.equal(P.gestoPerFilo(destro), true, 'il menu lo apre il documento che ha ricevuto il tasto destro');

  // #3423.1 — Chromium dà il clic anche a un documento ancora vuoto: riceverlo prima di disegnare non basta.
  const vuoto = schedaFinta(P);
  arriva(vuoto);
  ora += 450;
  clic(vuoto);
  assert.equal(P.gestoDellaPagina(vuoto, vuoto.mainFrame), false, 'ricevuto senza aver disegnato');
  P.aperturaScelta(vuoto, 'https://scelta.example/');
  vuoto.emetti('context-menu', {}, { frame: vuoto.mainFrame });
  assert.equal(P.gestoPerFilo(vuoto), false, 'né il clic né il menu che ne segue');
  assert.equal(P.perUnaFinestra(vuoto, 'https://scelta.example/', 'https://subito.example/'), false, 'né una finestra, né il collegamento sotto il clic');
  ora += 1200;
  await mostra(vuoto);
  ora += 100;
  assert.equal(P.gestoDellaPagina(vuoto, vuoto.mainFrame, null, null, 150), false, 'dato prima del disegno e consegnato dopo');
  clic(vuoto);
  assert.equal(P.gestoDellaPagina(vuoto, vuoto.mainFrame, null, null, 50), true, 'dopo il disegno');
  P.aperturaScelta(vuoto, 'https://scelta.example/');
  assert.equal(P.gestoPerFilo(vuoto), true);
  assert.equal(P.perUnaFinestra(vuoto, 'https://scelta.example/', 'https://subito.example/'), true);

  // #3423.1 giro 2 — lo stesso per il tasto: il secondo Invio su un collegamento.
  const invio = schedaFinta(P);
  const premiInvio = async () => {
    invio.emetti('input-event', {}, { type: 'rawKeyDown', key: 'Enter' });
    invio.emetti('before-input-event', {}, { type: 'keyDown', key: 'Enter' });
    await Promise.resolve();
  };
  arriva(invio);
  ora += 500;
  await premiInvio();
  assert.equal(P.gestoDellaPagina(invio, invio.mainFrame, { key: 'Enter', code: 'Enter' }), false, 'l\'Invio sulla pagina vuota');
  assert.equal(P.gestoPerFilo(invio), false);
  assert.equal(P.gestoPerUnaFinestra(invio, 'https://sito.example/'), false);
  ora += 1200;
  await mostra(invio);
  await premiInvio();
  assert.equal(P.gestoDellaPagina(invio, invio.mainFrame, { key: 'Enter', code: 'Enter' }), true);
  assert.equal(P.gestoPerFilo(invio), true, 'l\'Invio dopo il disegno');

  // La ricevuta di un documento lasciato, arrivata in ritardo, non vale per quello nuovo.
  const lasciata = schedaFinta(P);
  arriva(lasciata);
  await mostra(lasciata);
  lasciata.mainFrame = { ...lasciata.mainFrame, processId: 7, routingId: 2 };
  clic(lasciata);
  const vecchio = { processId: 5, routingId: 1 };
  vecchio.top = vecchio;
  P.gestoDellaPagina(lasciata, vecchio);
  assert.equal(P.gestoPerFilo(lasciata), false);

  // Una pagina senza preload (un PDF, una pagina d'errore): dopo l'attesa di Chromium l'input conta.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const muta = schedaFinta(P);
  arriva(muta);
  t.mock.timers.tick(3900);
  clic(muta);
  assert.equal(P.gestoPerFilo(muta), false);
  t.mock.timers.tick(200);
  clic(muta);
  assert.equal(P.gestoPerFilo(muta), true, 'passata l\'attesa a schermo c\'è lei');

  // #3423.1 giro 1 — il clic dato alla pagina vuota resta in fila mentre il sito lavora: consegnato ad attesa finita non è
  // suo lo stesso. Quello dato ad attesa finita sì, anche se la pagina è ancora vuota.
  const inFila = schedaFinta(P);
  arriva(inFila);
  ora += 3500; t.mock.timers.tick(3500);
  clic(inFila);
  ora += 1500; t.mock.timers.tick(1500);
  assert.equal(P.gestoDellaPagina(inFila, inFila.mainFrame, null, null, 1500), false, 'consegnato ad attesa finita');
  P.aperturaScelta(inFila, 'https://scelta.example/');
  inFila.emetti('context-menu', {}, { frame: inFila.mainFrame });
  assert.equal(P.gestoPerFilo(inFila), false);
  assert.equal(P.perUnaFinestra(inFila, 'https://scelta.example/', 'https://subito.example/'), false);
  clic(inFila);
  assert.equal(P.gestoDellaPagina(inFila, inFila.mainFrame, null, null, 5), true, 'dato ad attesa finita');
  assert.equal(P.gestoPerFilo(inFila), true);
  t.mock.timers.reset();

  // Il clic rifiutato non torna a contare con la ricevuta del clic dopo.
  const poi = schedaFinta(P);
  arriva(poi);
  ora += 600;
  clic(poi);
  ora += 200;
  await mostra(poi);
  ora += 100;
  assert.equal(P.gestoDellaPagina(poi, poi.mainFrame, null, null, 300), false);
  P.gestoDellaPagina(poi, poi.mainFrame);
  assert.equal(P.gestoPerFilo(poi), false, 'il clic sulla pagina vuota');
});

// #3423.1 giro 4 — un documento vuoto e alto ha le barre di scorrimento, grigie: non è ancora la pagina.
test('la foto di una scheda vuota resta vuota anche con le barre di scorrimento e un fondo quasi bianco', () => {
  const { siVedeQualcosa } = require(join(ROOT, 'src', 'main', 'services', 'primoDisegno.js'));
  const con = (dipingi) => fotoFinta(200, 200, 0xfffcfcfc, dipingi);
  assert.equal(siVedeQualcosa(con(() => {})), false);
  assert.equal(siVedeQualcosa(con((punti) => { for (let i = 0; i < 200; i++) for (let k = 0; k < 15; k++) punti[i * 200 + 199 - k] = punti[(199 - k) * 200 + i] = 0xff8b8b8b; })), false, 'le barre');
  assert.equal(siVedeQualcosa(con((punti) => { for (let i = 0; i < 14; i++) punti[100 * 200 + 90 + i] = 0xff202020; })), true, 'una riga di testo');
});

function fotoFinta(w, h, fondo, dipingi = () => {}) {
  const punti = new Uint32Array(w * h).fill(fondo);
  dipingi(punti);
  return { isEmpty: () => false, getSize: () => ({ width: w, height: h }), toBitmap: () => Buffer.from(punti.buffer) };
}

function schedaFinta(P, { url = 'https://sito.example/' } = {}) {
  const ascolti = {};
  const wc = {
    isDestroyed: () => false, getURL: () => url, mainFrame: { frameTreeNodeId: 1, origin: 'https://sito.example' },
    on: (ev, fn) => { (ascolti[ev] ||= []).push(fn); }, once: (ev, fn) => { (ascolti[ev] ||= []).push(fn); },
    emetti: (ev, ...a) => { for (const fn of ascolti[ev] || []) fn(...a); },
    schermo: 0xffffffff, capturePage: async () => fotoFinta(100, 100, wc.schermo),
  };
  P.seguiGesti(wc);
  return wc;
}

test('a un sito le risposte con l\'elenco dei siti tornano ritagliate sulla sua voce', () => {
  const indirizzi = ['https://www.sito.example/pagina', 'https://sito.example/'];
  for (const t of [MSG.FILO_SPENTO_IMPOSTA, MSG.MENU_DEL_SITO_IMPOSTA]) {
    const r = W.rispostaPerUnSito(t, { ok: true, sito: 'sito.example', siti: ['banca.example', 'sito.example'] }, indirizzi);
    assert.deepEqual(r, { ok: true, sito: 'sito.example', siti: ['sito.example'] }, t);
  }
  const altra = { ok: true, siti: ['banca.example'] };
  assert.equal(W.rispostaPerUnSito(MSG.GET_SETTINGS, altra, indirizzi), altra);
});

// Una domanda che un content script fa ma che manca dalla lista si spegnerebbe in silenzio solo sui siti; una ammessa
// che nessuno fa è una porta aperta per niente.
test('sentinella: le domande ammesse sono esattamente quelle del codice di Filo dentro le pagine', () => {
  const registrati = tipiRegistrati();
  assert.ok(registrati.has(MSG.GET_SETTINGS) && registrati.has('_storage:get') && registrati.size > 200, 'la sentinella non vede più gli handler del main');
  const chieste = new Map();
  for (const { f, src } of scriptDeiSiti()) {
    for (const t of tipiNominati(src, registrati)) {
      if (!registrati.has(t) || NOMINATI_MA_NON_CHIESTI.has(t)) continue;
      if (!chieste.has(t)) chieste.set(t, f);
    }
  }
  for (const t of ['cookies_config', 'close_other_menus', 'tab_activity', 'capture_visible_tab', '_storage:set', 'gettone_scheda', 'aiuto_apri_file']) {
    assert.ok(chieste.has(t), `la sentinella non vede più ${t}: la ricerca dei tipi si è rotta`);
  }
  const mancanti = [...chieste].filter(([t]) => !W.DOMANDE_WEB.has(t)).map(([t, f]) => `${t} (${f})`);
  assert.deepEqual(mancanti, [], 'domande fatte dal codice dentro le pagine ma non ammesse in impostazioniPerOrigine.js');
  const inutili = [...W.DOMANDE_WEB].filter((t) => !chieste.has(t));
  assert.deepEqual(inutili, [], 'domande ammesse dai siti che nessuno script delle pagine fa: vanno tolte');
});

// I canali di ipc.js, più le risposte d'avvio chieste una per una.
function canaliDiIpc() {
  const ipc = leggi('src/main/ipc.js');
  const canali = new Set([...ipc.matchAll(/^\s+ipcMain\.(?:handle|on)\('([\w:-]+)'/gm)].map((m) => m[1]));
  const avvio = ipc.slice(ipc.indexOf('const RISPOSTE_DI_AVVIO'), ipc.indexOf('function rispostaDiAvvio'));
  for (const m of avvio.matchAll(/^ {2}'?([\w-]+)'?: \(/gm)) if (W.CANALI_WEB.has(`filo:${m[1]}`)) canali.add(`filo:${m[1]}`);
  return canali;
}

test('sentinella: i canali dei siti sono quelli che il preload delle pagine web usa', () => {
  const registrati = canaliDiIpc();
  const usati = new Set();
  for (const { src } of moduliDelPreload()) {
    for (const m of src.matchAll(/'([\w-]+:[\w-]+)'/g)) if (registrati.has(m[1])) usati.add(m[1]);
  }
  assert.ok(usati.has('filo:message') && usati.has('filo:fp-config') && usati.has('filo:avvio-pagina'), 'la sentinella non vede più i canali del preload');
  assert.deepEqual([...usati].filter((c) => !W.CANALI_WEB.has(c)), [], 'canali usati dal preload delle pagine web ma non ammessi');
  assert.deepEqual([...W.CANALI_WEB].filter((c) => !usati.has(c)), [], 'canali ammessi che il preload non usa');
});

// Fuori da ipc.js restano canali che riconoscono da sé chi parla.
const CANALI_CHE_CONTROLLANO_CHI_PARLA = new Map([
  ['src/main/services/microfonoDiFilo.js', 'il microfono si apre solo dopo un gesto nella scheda in vista, e risponde solo alla cornice o alla scheda che l\'ha aperto'],
  ['src/main/services/riquadriOspitati.js', 'vuole il gettone del riquadro, e riemette sui canali di ipc.js, che passano dai loro cancelli'],
  ['src/main/services/domandaAllaPagina.js', 'l\'eco vale solo dal frame principale della scheda a cui si è chiesto'],
  ['src/main/tabs/lettoriDellaPagina.js', 'l\'esito vale solo dal riquadro a cui si è chiesto, per una domanda ancora aperta'],
]);
test('sentinella (#1527): ogni canale di ipc.js passa dal suo cancello, e i tooltip e il disegno sono della barra', () => {
  const ipc = leggi('src/main/ipc.js');
  // In ipc.js `ipcMain` è il cancello: quello di Electron si tocca solo lì dentro, e lo ricevono i moduli qui sopra.
  assert.doesNotMatch(ipc, /\{[^}]*\bipcMain\b[^}]*\}\s*=\s*require\('electron'\)/, 'ipc.js non prende ipcMain da Electron');
  assert.match(ipc, /^const ipcMain = \{\n {2}handle: \(canale, fn\) => elettrone\.ipcMain\.handle\(canale, \(event, \.\.\.args\) => \(passaDa\(canale, event\)/m);
  assert.match(ipc, /^ {2}on: \(canale, fn\) => elettrone\.ipcMain\.on\(canale, \(event, \.\.\.args\) => \{\n {4}if \(passaDa\(canale, event\)\)/m);
  const usi = [...ipc.matchAll(/elettrone\.ipcMain\b/g)].length;
  assert.equal(usi, 3, 'l\'ipcMain di Electron in ipc.js: il cancello (handle, on) e il microfono');
  assert.ok(canaliDiIpc().size > 80, 'la sentinella non vede più i canali di ipc.js');
  const barra = ipc.slice(ipc.indexOf('CANALI_DELLA_BARRA = '), ipc.indexOf(']));', ipc.indexOf('CANALI_DELLA_BARRA = ')));
  for (const c of ['shell:tooltip-show', 'shell:feedback-draw-state', 'tabs:open', 'window:close', 'shell:popup-menu']) {
    assert.ok(barra.includes(`'${c}'`), `${c} solo dalla barra`);
  }
  assert.doesNotMatch(ipc, /getAllWindows\(\)\[0\]/, 'nessun canale agisce sulla prima finestra per ripiego');
  const fuori = [];
  for (const f of fileJs('src/main')) {
    if (f === 'src/main/ipc.js' || CANALI_CHE_CONTROLLANO_CHI_PARLA.has(f)) continue;
    leggi(f).split('\n').forEach((r, i) => {
      if (/\bipcMain\.(?:handle|handleOnce|on|once|addListener)\(/.test(r)) fuori.push(`${f}:${i + 1}: ${r.trim()}`);
    });
  }
  assert.deepEqual(fuori, [], 'canali registrati fuori da ipc.js senza dire come riconoscono chi parla');
});
