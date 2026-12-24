// Chi dice in chat che una funzione di Filo non gli va, e quale (src/shared/lamentele.js, passando da analyzeReply come
// fa l'app). Il manifesto è quello vero. Le regole di #1830.1 stanno in autoFeedbackUncommandable.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/capabilities.js');
require('../../src/shared/autoFeedback.js');
const AF = globalThis.SN_AUTO_FEEDBACK;
const CAPS = globalThis.SN_CAPABILITIES.all();

const RIMEDI = 'Prova a ricaricare la pagina e controlla la connessione. Se non basta vai in Impostazioni di Windows, premi '
  + 'Risoluzione dei problemi e poi riprova.';
const ZOOM = 'Per ingrandire la pagina premi Ctrl e + sulla tastiera, oppure tieni premuto Ctrl e usa la rotella del mouse.';

// La voce proposta: il suo id, '?' se la proposta porta solo la frase dell'utente, null se non nasce.
function voce(frase, risposta = RIMEDI) {
  const a = AF.analyzeReply(risposta, [], frase, CAPS);
  return a.kind === 'complaint' && a.dallUtente ? a.capabilityId || '?' : a.kind;
}
const tutte = (frasi, attesa, risposta) => assert.deepEqual(
  Object.fromEntries(frasi.map((f) => [f, voce(f, risposta)])), Object.fromEntries(frasi.map((f) => [f, attesa])));

test('una cosa di altri che non funziona non fa nascere la proposta, anche se comincia come una funzione di Filo', () => {
  tutte([
    'la ricerca su amazon non funziona', 'la carta di credito non funziona', 'il calendario di google non funziona',
    'la chat di whatsapp non funziona', 'la memoria del telefono non funziona', 'il timer del forno non funziona',
    // Il complemento detto prima o dopo il verbo, o senza preposizione.
    'su amazon la ricerca non funziona', 'la ricerca non funziona su amazon', 'sul telefono la memoria non funziona', 'la chat whatsapp non funziona',
    'non va la chat di whatsapp', 'non va la ricerca su amazon', 'ho provato la ricerca di amazon, non funziona', 'il timer non funziona nel forno',
    'la cronologia di youtube non funziona', 'la chat di questo sito non funziona', 'la ricerca del sito non funziona',
    'lo zoom della fotocamera non funziona', 'la sveglia del telefono non suona', 'la home di netflix non si apre',
    'la scheda video non funziona', 'la scheda di memoria non funziona', 'la modalità aereo non funziona', 'la videocamera non funziona',
  ], null);
});

test('una parola comune da sola non nomina una funzione di Filo', () => {
  tutte([
    'lo schermo è rotto', 'la finestra è rotta', 'ctrl + non funziona', 'lo schermo del computer è rotto', 'la tastiera non funziona',
    'il bluetooth non funziona', 'le cuffie non funzionano', 'google non funziona', 'youtube non va', 'il mouse non va',
    'la pagina non si carica', 'il sito non si apre', 'il video non parte', 'la batteria è rotta', 'non va la stampante', 'il wifi non va più',
    'non va bene', 'questo colore non va bene', 'mio marito non risponde', 'non va la pena di provarci',
  ], null);
  // Col resto del nome accanto lo è.
  for (const [u, id] of [['lo schermo intero non funziona', 'fullscreen'], ['la finestra in incognito non si apre', 'incognito'],
    ['la tastiera su schermo non si apre', 'on-screen-keyboard'], ['il qr code non funziona', 'qr-code']]) assert.equal(voce(u), id, u);
});

test('i modi comuni di dire che una funzione non va fanno nascere la proposta, col suo nome', () => {
  tutte([
    'non va lo zoom', 'lo zoom di questa pagina non funziona', 'lo zoom ha smesso di funzionare', 'ho provato lo zoom, non funziona',
    'lo zoom non funziona, puoi sistemarlo?', 'dopo l\'aggiornamento lo zoom non funziona', 'dopo l’aggiornamento lo zoom non funziona',
    'lo zoom dopo l\'aggiornamento non funziona', 'da ieri lo zoom non va', 'lo zoom non va su questa pagina', 'lo zoom non funziona sui pdf',
    'lo zoom su amazon non funziona', 'sul mio computer lo zoom non funziona', 'da ieri non funziona lo zoom', 'a me non va lo zoom',
    'ho provato a usare lo zoom ma non funziona', 'ho provato lo zoom. Non funziona', 'non riesco a ingrandire, lo zoom non funziona',
    'voglio ingrandire la pagina ma lo zoom non funziona', 'puoi sistemare lo zoom? non funziona', 'sistema lo zoom, non funziona più',
    'lo zoom si è rotto', 'si è rotto lo zoom', 'lo zoom non ha mai funzionato', 'lo zoom non sta funzionando',
    'lo zoom non funziona se uso la rotella', 'lo zoom non funziona con il mouse', 'Filo, lo zoom non funziona!', 'NON VA LO ZOOM',
  ], 'page-zoom', ZOOM);
  tutte(['il timer non suona', 'il timer non parte', 'non funziona il timer'], 'filo-timers');
  assert.equal(voce('il blocco pubblicità su youtube non funziona'), 'ad-block');
  tutte(['i download non partono', 'la home non si apre', 'filo non risponde', 'filo non funziona su mac', 'uffa filo non va','non si apre la home', 'la pagina dei download non si apre',
    'la traduzione della pagina non funziona', 'la traduzione su questo sito non funziona', 'la ricerca non funziona', 'la chat di filo non funziona',
    'il tasto destro su facebook non funziona', 'la barra delle schede non funziona', 'le notifiche non funzionano', 'le impostazioni non si aprono'], '?');
});

test('una funzione di Filo detta col suo nome comune, che non è quello del suo titolo, fa nascere la proposta', () => {
  tutte(['il correttore ortografico', 'la correzione automatica'].map((c) => `${c} non funziona`), 'spellcheck');
  for (const [cosa, id] of [['la barra degli indirizzi', 'address-bar'], ['la lettura ad alta voce', 'read-aloud'], ['la modalità scura', 'theme'],
    ['la chat vocale', 'voice-chat'], ['il controllo del volume', 'system-control'], ['il salvataggio per dopo', 'save-for-later'],
    ['l\'importazione dei dati', 'data-export-import'], ['la memoria', 'filo-memory'], ['l\'adblock', 'ad-block']]) {
    assert.equal(voce(`${cosa} non funziona`), id, cosa);
  }
  assert.equal(voce('i crediti non si aggiornano, non vanno'), 'credits');
  tutte(['la pagina delle impostazioni', 'la pagina iniziale', 'la dettatura vocale', 'la traduzione automatica', 'il tasto spiega', 'il tasto traduci',
    'il tasto indietro', 'il tasto ricarica', 'la ricerca nella pagina', 'la ricerca dei file', 'la ricerca delle immagini',
    'lo zoom delle immagini', 'la condivisione dei link'].map((c) => `${c} non funziona`), '?');
  // Il padrone detto accanto vale anche qui.
  tutte(['la barra degli indirizzi di chrome', 'la modalità scura di whatsapp', 'la chat vocale di discord', 'il controllo del volume delle cuffie',
    'la correzione automatica del telefono', 'la pagina delle impostazioni di facebook', 'il tasto invio', 'la memoria ram',
    'la home su netflix'].map((c) => `${c} non funziona`), null);
});

test('una parola che somiglia a una funzione, o che sta solo nella sua descrizione, non la nomina', () => {
  tutte(['il cancello non si apre', 'l\'assistenza non risponde', 'la cartella condivisa non si apre', 'la cartella non si apre',
    'il conto non si apre', 'il contatto non risponde', 'il contratto non si apre', 'il passaporto non si apre', 'la lettura del contatore non funziona',
    'la chat della banca non funziona', 'la home del router non si apre', 'la sveglia del lavoro non suona', 'il fornitore non ha risposto',
    'il modem non funziona', 'l\'appuntamento non si apre', 'il colore non va', 'marco non ha risposto', 'il treno non è partito'], null);
});

test('il guasto detto al passato, con «nn» o con una precisazione resta una lamentela', () => {
  tutte(['il timer non ha suonato', 'il timer nn suona', 'il timer non è partito', 'il timer che ho messo non suona', 'il timer non mi ha suonato',
    'il timer che avevo impostato ieri non ha suonato', 'ho messo il timer ma non ha suonato'], 'filo-timers');
  tutte(['lo zoom nn funziona', 'nn va lo zoom', 'lo zoom non mi ha mai funzionato'], 'page-zoom', ZOOM);
  tutte(['il download non è partito', 'la home non si è aperta', 'filo non ha risposto'], '?');
  tutte(['il timer che ho comprato non suona', 'le schede non si sono aperte da sole'], null);
});

test('una domanda accanto al guasto non lo mette in dubbio, e una risposta che spiega l\'uso non lo smentisce', () => {
  const COME = 'Lo zoom funziona con Ctrl e +: premi i due tasti insieme per ingrandire.';
  for (const r of [COME, 'Qui lo zoom funziona: premi Ctrl e + sulla tastiera.', 'Certo, premi Ctrl e + sulla tastiera.']) {
    tutte(['lo zoom non funziona, che faccio?', 'lo zoom non funziona, puoi sistemarlo?'], 'page-zoom', r);
    assert.equal(voce('il timer non suona, puoi sistemarlo?', r), 'filo-timers', r);
  }
  tutte(['lo zoom non funziona sui pdf?'], 'page-zoom', COME);
  tutte(['lo zoom non funziona sui pdf?'], 'page-zoom', 'Funziona solo sulle pagine web: lì premi Ctrl e + sulla tastiera.');
  tutte(['lo zoom non funziona sui pdf?', 'lo zoom non funziona sui pdf, giusto?'], null, 'No, funziona con Ctrl e + anche sui PDF: premi i due tasti insieme.');
});

test('la lamentela vale con ogni pronome', () => {
  tutte(['lo zoom non mi funziona', 'lo zoom non gli funziona', 'lo zoom non le funziona', 'lo zoom non ci funziona',
    'a mio padre lo zoom non gli funziona', 'a mia nonna non gli va lo zoom'], 'page-zoom', ZOOM);
  assert.equal(voce('il timer non gli suona'), 'filo-timers');
});

test('a chi chiede dove funziona una cosa, una risposta che dice «funziona» toglie il guasto', () => {
  const chieste = ['lo zoom non funziona sui pdf?', 'è possibile che lo zoom non funzioni sui pdf?'];
  for (const r of [
    'No, funziona anche lì: per ingrandire premi Ctrl e +, oppure tieni premuto Ctrl e usa la rotella.',
    '**No**: lo zoom funziona anche sui PDF, premi Ctrl e +.',
    'No, va anche sui PDF: premi Ctrl e + oppure usa la rotella.',
    'Certo che funziona: premi Ctrl e + sulla tastiera.',
    'Lo zoom funziona anche sui PDF: premi Ctrl e +.',
  ]) tutte(chieste, null, r);
  // Una risposta che non smentisce, una frase che non chiede, un «mai»: la lamentela resta.
  for (const r of [ZOOM, 'No, purtroppo lì non funziona: premi Ctrl e + sulle altre pagine.', 'Dovrebbe funzionare: premi Ctrl e + sulla tastiera.']) {
    tutte(chieste, 'page-zoom', r);
  }
  const funziona = 'No, funziona: per ingrandire premi Ctrl e +, oppure tieni premuto Ctrl e usa la rotella.';
  tutte(['lo zoom non funziona sui pdf', 'è possibile che lo zoom non funzioni mai?'], 'page-zoom', funziona);
});

test('il guasto citato dentro un comando, un\'ipotesi o una domanda non è una lamentela', () => {
  tutte([
    'scrivi a Marco: lo zoom non funziona', 'traduci in inglese: lo zoom non funziona', 'correggi il testo: lo zoom non funziona',
    'sistema questa frase: lo zoom non funziona', 'vorrei scrivere a Marco che lo zoom non funziona', 'controlla se lo zoom non funziona',
    'lo zoom non funziona, traducilo in inglese', 'puoi scrivere a Marco che lo zoom non funziona?',
    'se lo zoom non funziona cosa faccio?', 'perché lo zoom non funziona?', 'le schede non si aprono da sole',
    'ho comprato il timer, non funziona',
  ], null, ZOOM);
});

test('un messaggio enorme non blocca il riconoscimento', () => {
  const costo = costoInUnita(() => {
    voce('lo zoom non mi '.repeat(5000));
    voce('dopo lo zoom la pagina '.repeat(4000) + 'non funziona');
    voce('non funziona, '.repeat(5000));
    voce(' '.repeat(50000) + 'possibile che '.repeat(3000));
  }, { tetto: 100 });
  assert.ok(costo.entro, costo.come);
});
