// #1376 — la corsia veloce della chat: un classificatore a domande chiuse (finto qui) legge il messaggio in parallelo al
// modello. Con confidenza alta un comando parte senza aspettare il modello; con confidenza bassa il turno è quello di
// sempre; con «solo pesi aperti» il classificatore non viene chiamato. Il catalogo è src/shared/corsiaVeloce.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { pezzoDelTurno, sorgenteDelTurno } from '../helpers/sorgenteTurno.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/actionLevels.js');
require('../../src/shared/actionTools.js');
require('../../src/shared/manageSearch.js');
require('../../src/shared/stessoSito.js');
require('../../src/shared/urlNav.js');
require('../../src/shared/corsiaVeloce.js');
require('../../src/shared/domandeTurno.js');
const Corsia = require('../../src/main/services/corsiaVeloce.js');

const C = globalThis.SN_CORSIA_VELOCE;
const K = globalThis.SN_CONST;
const T = globalThis.SN_ACTION_TOOLS;
const L = globalThis.SN_ACTION_LEVELS;
const AZIONE = K.ACTIONS.FILO_CHAT_CORSIA;

// Le risposte di un classificatore che è sicuro di `id` (e del pezzo `pezzo`, 1 = il primo candidato).
function sicuro(req, id, { p = 0.97, pezzo = null, nessuna = 0.02 } = {}) {
  const a = {};
  for (const nome of Object.keys(req.questions)) {
    let v = 0.03;
    if (nome === 'i_nessuna') v = nessuna;
    else if (nome === `i_${id}`) v = p;
    else if (pezzo != null && nome === `p_${id}_${pezzo}`) v = 0.95;
    a[nome] = { type: 'noul', noul: v };
  }
  return a;
}
const azioneDi = (esito) => T.toolCallsToActions([esito.chiamata])[0];

test('il catalogo: ogni comando è un\'azione vera della chat, e una di quelle che parlano da sé (#1130)', () => {
  for (const it of C.INTENZIONI) {
    if (it.soloTesto) continue;
    assert.ok(T.TOOLS[it.tipo], `${it.id}: ${it.tipo} non è un'azione della chat`);
    assert.ok(Object.prototype.hasOwnProperty.call(L.TERMINALI, it.tipo), `${it.id}: ${it.tipo} non chiude il turno da sé`);
    assert.ok(it.domanda.trim().endsWith('?'), `${it.id}: la domanda è una domanda chiusa`);
  }
  const ids = C.INTENZIONI.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('«metti il tema scuro», confidenza alta: la chiamata è quella che farebbe il modello', () => {
  const req = C.richiesta('metti il tema scuro');
  assert.equal(req.questions.i_tema_scuro.type, 'noul');
  assert.ok(req.questions.i_nessuna, '«nessuna» c\'è sempre');
  assert.ok(!req.questions.i_timer, 'senza una durata nel messaggio il timer non si chiede');
  const esito = C.leggi(req, sicuro(req, 'tema_scuro'));
  assert.equal(esito.intenzione, 'tema_scuro');
  const a = azioneDi(esito);
  assert.equal(a.type, 'IMPOSTA_PREFERENZA');
  assert.equal(a.chiave, 'tema');
  assert.equal(a.valore, 'scuro');
  assert.ok(!a._argsError);
});

// #3178 — un classificatore che risponde a ogni domanda per conto suo leggeva «diverso da tutte queste cose» al contrario.
test('la domanda «nessuna» sta in piedi da sola e nomina ogni famiglia del catalogo', () => {
  const famiglie = new Set(C.INTENZIONI.map((it) => it.famiglia));
  assert.ok(!famiglie.has(undefined), 'ogni voce dice la sua famiglia');
  for (const f of ['tema', 'zoom', 'volume', 'timer', 'sveglia', 'sito', 'risposta breve']) assert.ok(famiglie.has(f), f);
  for (const f of famiglie) assert.ok(C.NESSUNA.domanda.toLowerCase().includes(f), `«nessuna» non nomina ${f}`);
  assert.doesNotMatch(C.NESSUNA.domanda, /queste cose/i, 'nessun rimando a un elenco che il classificatore non vede');
  assert.match(C.NESSUNA.criteri.true, /meteo/, 'gli esempi di «altro» stanno nei criteri');
  const req = C.richiesta('che tempo fa a Milano domani');
  assert.deepEqual(req.questions.i_nessuna.criteria, { ...C.NESSUNA.criteri });
});

test('i criteri dicono cosa non è «proprio questo»: negazione, altra scheda, promemoria, altro giorno, togliere', () => {
  const req = C.richiesta('metti il tema scuro');
  const no = req.questions.i_tema_scuro.criteria.false;
  for (const parola of ['nega', 'altra scheda', 'promemoria', 'oggi o domani', 'togliere o fermare']) assert.ok(no.includes(parola), parola);
});

test('domande vicine che si escludono, e la coppia che porta allo stesso risultato', () => {
  const q = Object.fromEntries(C.INTENZIONI.map((it) => [it.id, it.domanda]));
  assert.match(q.volume_giu, /senza toglierlo del tutto/);
  assert.match(q.zoom_meno, /senza chiedere di tornare alla grandezza normale/);
  assert.match(q.zoom_percentuale, /non il volume/);
  // «riporta la pagina al 100%»: zoom normale e zoom al 100% insieme non sono un dubbio.
  const cento = C.richiesta('riporta la pagina al 100%');
  const a = sicuro(cento, 'zoom_normale');
  a.i_zoom_percentuale = { type: 'noul', noul: 0.96 };
  const esito = C.leggi(cento, a);
  assert.equal(esito.intenzione, 'zoom_normale');
  assert.equal(azioneDi(esito).verso, 'reset');
  // Una coppia che non porta allo stesso risultato resta un dubbio: zoom al 150 contro zoom normale.
  const cento50 = C.richiesta('zoom al 150%');
  const b = sicuro(cento50, 'zoom_normale');
  b.i_zoom_percentuale = { type: 'noul', noul: 0.96 };
  assert.equal(C.leggi(cento50, b).intenzione, 'nessuna');
  // Muto e abbassa insieme: non si agisce.
  const muto = C.richiesta('muto');
  const c = sicuro(muto, 'volume_muto');
  c.i_volume_giu = { type: 'noul', noul: 0.7 };
  assert.equal(C.leggi(muto, c).intenzione, 'nessuna');
});

test('la soglia è un dato: con 0,95 una risposta a 0,93 non agisce, con 0,9 sì', () => {
  const req = C.richiesta('metti il tema scuro');
  const a = sicuro(req, 'tema_scuro', { p: 0.93 });
  assert.equal(C.leggi(req, a, { soglia: 0.95 }).intenzione, 'nessuna');
  assert.equal(C.leggi(req, a, { soglia: 0.9 }).intenzione, 'tema_scuro');
  assert.equal(C.leggi(req, a).intenzione, 'tema_scuro', 'senza soglia vale quella di partenza');
  // Anche il pezzo si sceglie con la stessa soglia.
  const due = C.richiesta('zoom al 150, non al 200');
  const b = sicuro(due, 'zoom_percentuale', { pezzo: 1, p: 0.99 });
  assert.equal(C.leggi(due, b, { soglia: 0.96 }).intenzione, 'nessuna', 'il pezzo a 0,95 non basta sopra 0,96');
  assert.equal(azioneDi(C.leggi(due, b, { soglia: 0.9 })).percentuale, 150);
});

test('chi decide la soglia: utente, poi owner, poi il valore di partenza del modello', () => {
  assert.equal(C.sogliaPer({}), C.SOGLIA);
  assert.equal(C.sogliaPer({ modello: 'perplexity/pplx-decider-v1.2' }), 0.95);
  assert.equal(C.sogliaPer({ modello: 'perplexity/pplx-decider-v1.2', owner: 0.92 }), 0.92);
  assert.equal(C.sogliaPer({ modello: 'perplexity/pplx-decider-v1.2', owner: 0.92, utente: 0.97 }), 0.97);
  assert.equal(C.sogliaPer({ utente: '', owner: null, modello: 'typesafe/jev-1.14' }), C.SOGLIA);
  // Detta come capita: in percento, con la virgola; fuori dai limiti non conta.
  assert.equal(C.sogliaIn('95'), 0.95);
  assert.equal(C.sogliaIn('0,93'), 0.93);
  assert.equal(C.sogliaIn('95%'), 0.95);
  for (const v of ['0,3', '-1', 'tanta', '', null, true, '150']) assert.equal(C.sogliaIn(v), null, String(v));
  assert.equal(C.sogliaDiPartenzaDelRef('pplx', { pplx: { provider: 'openrouter', model: 'perplexity/pplx-decider-v1.2' } }), 0.95);
});

test('la soglia si chiede anche a Filo, e il registro dei cambi la nomina', () => {
  require('../../src/shared/preferences.js');
  require('../../src/shared/cambi.js');
  const P = globalThis.SN_PREF;
  assert.deepEqual(P.buildPreferencePartial('soglia della corsia veloce', '95').partial, { corsiaVeloce: { soglia: 0.95 } });
  assert.deepEqual(P.buildPreferencePartial('corsiaveloce.soglia', 'predefinito').partial, { corsiaVeloce: { soglia: null } });
  assert.equal(P.buildPreferencePartial('soglia della corsia veloce', '20'), null, 'fuori dai limiti: rifiutato, non stretto di nascosto');
  assert.match(globalThis.SN_CAMBI.fraseCambio({ chiave: 'corsiaVeloce.soglia', prima: null, dopo: 0.95 }), /95%/);
  assert.deepEqual(K.DEFAULT_SETTINGS.corsiaVeloce, { soglia: null, bozza: true });
});

test('la preparazione mentre si scrive e i ricordi automatici si cambiano anche a parole (#3271)', () => {
  const P = globalThis.SN_PREF;
  const frase = (partial) => globalThis.SN_CAMBI.fraseCambio(partial);
  assert.deepEqual(P.buildPreferencePartial('corsiaVeloce.bozza', 'no').partial, { corsiaVeloce: { bozza: false } });
  assert.deepEqual(P.buildPreferencePartial('ricordi.soglia', '50').partial, { ricordi: { soglia: 0.5 } });
  assert.deepEqual(P.buildPreferencePartial('ricordi.soglia', 'predefinito').partial, { ricordi: { soglia: null } });
  assert.deepEqual(P.buildPreferencePartial('ricordi.massimo', '3').partial, { ricordi: { massimo: 3 } });
  assert.deepEqual(P.buildPreferencePartial('ricordi.massimo', '0').partial, { ricordi: { massimo: 0 } });
  assert.equal(P.buildPreferencePartial('ricordi.massimo', '50'), null);
  assert.equal(P.buildPreferencePartial('ricordi.soglia', '2'), null);
  assert.deepEqual(K.DEFAULT_SETTINGS.ricordi, { soglia: null, massimo: null });
  for (const c of [{ chiave: 'corsiaVeloce.bozza', prima: true, dopo: false }, { chiave: 'ricordi.soglia', prima: null, dopo: 0.5 }, { chiave: 'ricordi.massimo', prima: null, dopo: 3 }]) {
    assert.ok(frase(c) && !frase(c).includes(c.chiave), `${c.chiave}: una frase, non il nome interno`);
  }
});

test('durate e orari in inglese (#3178)', () => {
  const v = (l) => l.map((c) => c.valore);
  assert.deepEqual(v(C.candidati.durate('set a timer for 15 minutes')), [900]);
  assert.deepEqual(v(C.candidati.durate('timer 1 hour and 30 minutes')), [5400]);
  assert.deepEqual(v(C.candidati.durate('timer 45 seconds')), [45]);
  assert.deepEqual(v(C.candidati.durate('timer 2 hours')), [7200]);
  assert.deepEqual(v(C.candidati.durate('timer 1 minute')), [60]);
  assert.ok(C.richiesta('set a timer for 15 minutes').questions.i_timer, 'la domanda sul timer parte');
  const orari = {
    'wake me up at 7 am': ['07:00'], 'alarm at 7:30 pm': ['19:30'], 'alarm 7pm': ['19:00'], 'alarm at 12 am': ['00:00'],
    'alarm at 12 pm': ['12:00'], 'set an alarm at 6': ['06:00'], 'alarm at 6:45 a.m.': ['06:45'],
  };
  for (const [frase, atteso] of Object.entries(orari)) assert.deepEqual(v(C.candidati.orari(frase)), atteso, frase);
  // Le italiane restano com'erano.
  assert.deepEqual(v(C.candidati.orari('svegliami alle 7:30')), ['07:30']);
  assert.deepEqual(v(C.candidati.orari('sveglia alle 7 di sera')), ['19:00']);
});

// L'ora della riflessione detta in chat (#3450) si legge come quella di una sveglia.
test('un’ora detta da sola, a cifre o a parole; più ore, o altro, non sono un’ora', () => {
  for (const [v, a] of Object.entries({
    22: '22:00', '22:30': '22:30', 'alle 21:30': '21:30', 'le 10 di sera': '22:00', 'alle 9 e mezza di sera': '21:30',
    'alle dieci di sera': '22:00', 'dopo le 21': '21:00', mezzanotte: '00:00', '11 di notte': '23:00', 'le 2 di notte': '02:00', '12 di notte': '00:00',
  })) assert.equal(C.oraSola(v), a, v);
  for (const v of ['', null, '25', '22:75', 'tardi', '7 o 8', 'alle 22 il tema scuro']) assert.equal(C.oraSola(v), null, String(v));
  assert.deepEqual(C.candidati.orari('sveglia alle 9 e mezza di sera').map((x) => x.valore), ['21:30']);
  assert.deepEqual(globalThis.SN_PREF.buildPreferencePartial('ora_riflessione', 'alle dieci di sera').partial, { riflessione: { ora: '22:00' } });
});

test('i pezzi: un candidato solo si prende, più candidati li sceglie il classificatore', () => {
  const uno = C.richiesta('timer 1 ora e 30 minuti');
  assert.ok(!Object.keys(uno.questions).some((k) => k.startsWith('p_timer_')), 'un frammento solo: niente domanda sul pezzo');
  assert.equal(azioneDi(C.leggi(uno, sicuro(uno, 'timer'))).secondi, 5400);

  const due = C.richiesta('zoom al 150, non al 200');
  assert.ok(due.questions.p_zoom_percentuale_2.instructions.includes('«200»'), 'il classificatore legge il frammento com\'è scritto');
  assert.equal(azioneDi(C.leggi(due, sicuro(due, 'zoom_percentuale', { pezzo: 1 }))).percentuale, 150);
  // Nessun pezzo sopra la soglia: non si agisce.
  assert.equal(C.leggi(due, sicuro(due, 'zoom_percentuale')).chiamata, null);
});

test('candidati meccanici dal messaggio', () => {
  const v = (l) => l.map((c) => c.valore);
  assert.deepEqual(v(C.candidati.durate('metti un timer di 5 minuti')), [300]);
  assert.deepEqual(v(C.candidati.durate("fra mezz'ora")), [1800]);
  assert.deepEqual(v(C.candidati.durate("un quarto d'ora")), [900]);
  assert.deepEqual(v(C.candidati.orari('svegliami alle 7:30')), ['07:30']);
  assert.deepEqual(v(C.candidati.orari('sveglia alle 6')), ['06:00']);
  assert.deepEqual(v(C.candidati.domini('apri wikipedia.org per favore')), ['https://wikipedia.org']);
  assert.deepEqual(v(C.candidati.domini('apri 192.168.1.1')), [], 'un indirizzo di rete non è un sito scritto per nome');
  assert.deepEqual(v(C.candidati.numeri('volume al 30%')), [30]);
});

// Il giro 1 della verifica: la corsia prendeva solo il primo pezzo e lo eseguiva senza chiedere niente a nessuno.
test('orari e durate si leggono interi, con la seconda parte e la parte del giorno', () => {
  const v = (l) => l.map((c) => c.valore);
  const durate = {
    "timer di un'ora e mezza": [5400], 'timer di 2 minuti e 30': [150], 'timer 1 minuto e 30': [90],
    'timer di 1 minuto e mezzo': [90], 'timer di due ore e un quarto': [8100], 'timer 1,5 ore': [5400],
    "un timer di mezz'ora": [1800], "timer di tre quarti d'ora": [2700], 'timer di sette minuti': [420], 'timer 1h30': [5400],
    'timer di 10 minuti e chiudi la scheda 3': [600], 'timer di 5 minuti e uno di 10 minuti': [300, 600],
  };
  for (const [frase, atteso] of Object.entries(durate)) assert.deepEqual(v(C.candidati.durate(frase)), atteso, frase);
  const orari = {
    'metti una sveglia alle 7 di sera': ['19:00'], 'sveglia alle 9 stasera': ['21:00'], 'sveglia alle 3 del pomeriggio': ['15:00'],
    'svegliami alle 6 e mezza': ['06:30'], 'sveglia alle 6 e un quarto': ['06:15'], 'sveglia alle 8 meno un quarto': ['07:45'],
    'sveglia alle sette e trenta': ['07:30'], 'sveglia alle 7:30 di sera': ['19:30'], 'sveglia alle 3 di notte': ['03:00'],
    'sveglia alle 11 di notte': ['23:00'], 'sveglia alle 7 domani mattina': ['07:00'], 'sveglia alle 19': ['19:00'],
    'sveglia alle 7 e poi apri il sito': ['07:00'],
    // Sera e mattina insieme: l'orario non si legge, decide il modello.
    'sveglia stasera alle 7 o domattina': [],
  };
  for (const [frase, atteso] of Object.entries(orari)) assert.deepEqual(v(C.candidati.orari(frase)), atteso, frase);

  const sveglia = C.richiesta('metti una sveglia alle 7 di sera');
  assert.equal(azioneDi(C.leggi(sveglia, sicuro(sveglia, 'sveglia'))).orario, '19:00');
  const timer = C.richiesta("timer di un'ora e mezza");
  assert.equal(azioneDi(C.leggi(timer, sicuro(timer, 'timer'))).secondi, 5400);
});

test('un nome di file non è un sito: lo apre il modello, come file', () => {
  for (const frase of ['apri conto.pdf', 'apri note.txt']) {
    assert.deepEqual(C.candidati.domini(frase), [], frase);
    assert.ok(!C.richiesta(frase).voci.some((v) => v.id === 'apri_sito'), `${frase}: la domanda sul sito non parte`);
  }
});

test('al classificatore vanno solo le parole scritte dall\'utente, da sole', () => {
  const base = { turnoDellUtente: true, messaggioDaFuori: false, accoglienza: false, gettoni: [], citazione: { ref: null } };
  assert.equal(Corsia.parte(base), true);
  assert.equal(Corsia.parte({ ...base, turnoDellUtente: false }), false, 'un turno interno o un suggerimento del modello');
  assert.equal(Corsia.parte({ ...base, messaggioDaFuori: true }), false, 'testo incollato, trascinato o un\'immagine');
  assert.equal(Corsia.parte({ ...base, accoglienza: true }), false, 'l\'intervista di benvenuto');
  assert.equal(Corsia.parte({ ...base, gettoni: [{ url: 'https://a.it' }] }), false, 'una scheda lasciata nel campo');
  assert.equal(Corsia.parte({ ...base, citazione: { ref: 'm1' } }), false, 'una risposta a un messaggio citato');
  assert.equal(Corsia.parte({}), false, 'senza sapere, non parte');
  // Il turno della chat la chiede con i suoi dati veri, e non parte per altre strade.
  const turno = readFileSync(new URL('../../src/main/services/turnoChat.js', import.meta.url), 'utf8');
  assert.match(turno, /Corsia\.parte\(\{ turnoDellUtente, messaggioDaFuori, accoglienza: onbActive, gettoni, citazione \}\)/);
  assert.match(turno, /turno\.ctrl && soloParole && !ripresa\s*\? Bozza\.delTurno\(scheda, userMessage/);
  assert.equal((sorgenteDelTurno().match(/Corsia\.avvia\(|Bozza\.delTurno\(/g) || []).length, 1);
});

test('in Opzioni il campo vuoto della corsia dice che è spenta', () => {
  require('../../src/shared/i18n.js');
  require('../../src/shared/modelChainEditor.js');
  const chiave = globalThis.SN_MODEL_CHAIN.VUOTI[AZIONE];
  assert.ok(chiave, 'la corsia è fra i campi in cui il vuoto vuol dire qualcosa');
  assert.equal(globalThis.SN_I18N.t(chiave), 'spenta');
});

test('confidenza bassa, due intenzioni probabili o «nessuna» alta: il turno è quello di sempre', () => {
  const req = C.richiesta('metti il tema scuro');
  assert.equal(C.leggi(req, sicuro(req, 'tema_scuro', { p: 0.7 })).intenzione, 'nessuna');
  const due = sicuro(req, 'tema_scuro');
  due.i_tema_chiaro = { type: 'noul', noul: 0.6 };
  assert.equal(C.leggi(req, due).intenzione, 'nessuna');
  assert.equal(C.leggi(req, sicuro(req, 'tema_scuro', { nessuna: 0.6 })).intenzione, 'nessuna');
  // Una risposta mancante non si legge come un no.
  const manca = sicuro(req, 'tema_scuro');
  delete manca.i_zoom_piu;
  assert.equal(C.leggi(req, manca).intenzione, 'nessuna');
  assert.equal(C.leggi(req, {}).intenzione, 'nessuna');
});

test('un messaggio vuoto o troppo lungo per un comando non parte', () => {
  assert.equal(C.richiesta(''), null);
  assert.equal(C.richiesta('   '), null);
  assert.equal(C.richiesta('x'.repeat(C.MAX_MESSAGGIO + 1)), null);
  assert.ok(C.richiesta('<img src=x onerror=alert(1)> 😀 tema scuro'), 'HTML ed emoji sono testo come un altro');
});

test('risposta breve: niente azione, il modello scrive senza ragionamento', () => {
  const req = C.richiesta('grazie mille!');
  const esito = C.leggi(req, sicuro(req, 'risposta_breve'));
  assert.equal(esito.soloTesto, true);
  assert.equal(esito.chiamata, null);
});

// ── La corsia accanto al modello ────────────────────────────────────────────
function cancelloFinto(rispondi, { ritardoMs = 0 } = {}) {
  const viste = [];
  return {
    viste,
    decideAll: async ({ requests, onAnswer, attempts }) => {
      viste.push(requests);
      if (ritardoMs) await new Promise((ok) => setTimeout(ok, ritardoMs));
      const answers = rispondi(requests[0]);
      onAnswer(0, answers);
      return { provider: attempts[0].provider, model: attempts[0].model, servedBy: 'TypeSafe', costEur: 0.00001, answered: [0] };
    },
  };
}
const CATENA_JEV = [{ provider: 'openrouter', model: 'typesafe/jev-1.14', apiKey: 'k' }];
function corsiaCon(gate, impostazioni = { models: { [AZIONE]: 'jev' } }, storia = null) {
  return Corsia.crea({
    gate, storia,
    impostazioni: async () => impostazioni,
    modelloPer: (s, a) => (s.models && s.models[a]) || '',
    // Come buildAttemptChain: con «solo pesi aperti» un modello chiuso senza sostituto esce, e la catena non si fa.
    catena: (s, ref, a) => {
      const reg = { jev: { provider: 'openrouter', model: 'typesafe/jev-1.14' } };
      if (s.openWeightsOnly && !K.applyOpenWeightsPolicy([ref], reg, a).refs.length) {
        throw Object.assign(new Error('nessun modello a pesi aperti'), { code: 'NO_OPEN_WEIGHTS_MODEL' });
      }
      return CATENA_JEV.map((x) => ({ ...x }));
    },
  });
}
const conSicuro = (id) => (r) => sicuro({ questions: r.questions }, id);

test('confidenza alta: il comando parte senza aspettare il modello, che viene interrotto', async () => {
  const gate = cancelloFinto(conSicuro('tema_scuro'));
  const corsia = corsiaCon(gate).avvia('metti il tema scuro');
  let segnale = null;
  // Un modello che non risponde mai: se la corsia lo aspettasse, la prova resterebbe appesa.
  const giro = ({ signal }) => { segnale = signal; return new Promise((_ok, ko) => {
    signal.addEventListener('abort', () => ko(Object.assign(new Error('fermato'), { name: 'AbortError' })));
  }); };
  const avvisi = [];
  const r = await Corsia.gareggia(corsia, giro, { onToolCall: (c) => avvisi.push(c.name), onText: () => {} });
  assert.equal(segnale.aborted, true, 'il giro del modello si ferma: niente azione doppia');
  assert.equal(r.text, '');
  assert.equal(T.toolCallsToActions(r.toolCalls)[0].type, 'IMPOSTA_PREFERENZA');
  assert.deepEqual(avvisi, ['impostazioni'], 'la scheda dice subito che azione parte');
  assert.equal(gate.viste.length, 1);
});

test('la corsia già pronta quando il giro parte: il modello non parte proprio', async () => {
  const corsia = corsiaCon(cancelloFinto(conSicuro('volume_muto'))).avvia('togli l\'audio');
  await corsia;
  let chiamate = 0;
  const r = await Corsia.gareggia(corsia, async () => { chiamate++; return { text: 'no' }; });
  assert.equal(chiamate, 0);
  assert.equal(T.toolCallsToActions(r.toolCalls)[0].muto, true);
});

test('confidenza bassa: il turno è quello di oggi, col modello e il suo ragionamento', async () => {
  const gate = cancelloFinto((r) => sicuro({ questions: r.questions }, 'tema_scuro', { p: 0.6 }));
  const corsia = corsiaCon(gate).avvia('metti il tema scuro');
  const opzioni = [];
  const r = await Corsia.gareggia(corsia, async (o) => { opzioni.push(o); await new Promise((ok) => setTimeout(ok, 30)); return { text: 'dal modello' }; });
  assert.equal(r.text, 'dal modello');
  assert.equal(opzioni.length, 1);
  assert.ok(!opzioni[0].senzaRagionamento);
});

test('il modello ha già scritto: la corsia non gli toglie il giro', async () => {
  const gate = cancelloFinto(conSicuro('tema_scuro'), { ritardoMs: 40 });
  const corsia = corsiaCon(gate).avvia('metti il tema scuro');
  const giro = async ({ onText }) => {
    onText({ delta: 'Ecco' });
    await new Promise((ok) => setTimeout(ok, 120));
    return { text: 'Ecco fatto', toolCalls: [] };
  };
  const r = await Corsia.gareggia(corsia, giro, { onText: () => {} });
  assert.equal(r.text, 'Ecco fatto');
});

test('risposta breve: il giro del modello riparte senza ragionamento', async () => {
  const gate = cancelloFinto(conSicuro('risposta_breve'), { ritardoMs: 20 });
  const corsia = corsiaCon(gate).avvia('ciao Filo!');
  const opzioni = [];
  const giro = (o) => { opzioni.push(o); return o.signal ? new Promise((_ok, ko) => o.signal.addEventListener('abort', () => ko(new Error('fermato')))) : Promise.resolve({ text: 'Ciao!' }); };
  const r = await Corsia.gareggia(corsia, giro, { onReasoning: () => {}, onText: () => {} });
  assert.equal(r.text, 'Ciao!');
  assert.equal(opzioni.length, 2);
  assert.equal(opzioni[1].senzaRagionamento, true);
});

test('«solo pesi aperti»: il classificatore non viene chiamato e il turno è quello di sempre', async () => {
  const gate = cancelloFinto(conSicuro('tema_scuro'));
  const esito = await corsiaCon(gate, { models: { [AZIONE]: 'jev' }, openWeightsOnly: true }).avvia('metti il tema scuro');
  assert.equal(esito, null);
  assert.equal(gate.viste.length, 0);
});

// #3273: il classificatore in uso ha i pesi pubblici e la config lo dichiara, ma si compra da Perplexity.
test('«solo pesi aperti»: pplx-decider dichiarato aperto non viene chiamato lo stesso; a interruttore spento sì', async () => {
  const reg = { decisore: { provider: 'openrouter', model: 'perplexity/pplx-decider-v1.2', weights: 'open' } };
  const prova = async (openWeightsOnly) => {
    const gate = cancelloFinto(conSicuro('tema_scuro'));
    const esito = await Corsia.crea({
      gate, impostazioni: async () => ({ models: { [AZIONE]: 'decisore' }, openWeightsOnly }), modelloPer: (s, a) => s.models[a],
      catena: (s, ref, a) => {
        const refs = s.openWeightsOnly ? K.applyOpenWeightsPolicy([ref], reg, a).refs : [ref];
        return K.buildModelAttempts(refs, reg, ['openrouter'], { openrouter: 'k' });
      },
    }).avvia('metti il tema scuro');
    return { esito, chiamate: gate.viste.length };
  };
  assert.deepEqual(await prova(true), { esito: null, chiamate: 0 });
  const spento = await prova(false);
  assert.equal(spento.chiamate, 1);
  assert.equal(spento.esito.intenzione, 'tema_scuro');
});

test('la pagina sulla privacy nomina il classificatore in uso, e col modello cambiato il nome cambia (#3273)', () => {
  const doc = readFileSync(new URL('../../transparency/privacy-completa.md', import.meta.url), 'utf8');
  assert.equal(doc.split(C.NEL_DOCUMENTO).length - 1, 1, 'pagina e chat sostituiscono questa frase: nel documento c’è una volta');
  assert.doesNotMatch(doc, /\bJev\b|TypeSafe/, 'il classificatore di prima non riceve più i messaggi della chat');
  // La frase del documento è del modello per cui la corsia ha una soglia provata: cambiato quello, si riscrive.
  assert.ok(Object.keys(C.SOGLIE_PROVATE).some((m) => C.nomeNelDocumento(m) === C.NEL_DOCUMENTO), 'il documento nomina un modello provato sulla corsia');
  assert.equal(C.nomeNelDocumento(['perplexity/pplx-decider-v1.3']), C.NEL_DOCUMENTO, 'una versione nuova della stessa famiglia non lo rende falso');
  assert.equal(C.nomeNelDocumento('typesafe/jev-1.14'), 'il modello jev-1.14 di TypeSafe');
  assert.equal(C.nomeNelDocumento(['perplexity/pplx-decider-v1.2', 'typesafe/jev-1.14']), `${C.NEL_DOCUMENTO} o il modello jev-1.14 di TypeSafe`);
  assert.equal(C.nomeNelDocumento([]), C.NEL_DOCUMENTO, 'corsia spenta: resta il testo del documento');
});

test('la soglia cambiata in Modelli predefiniti vale dal turno dopo, e quella delle Preferenze vince', async () => {
  let owner = 0.95;
  const gate = cancelloFinto((r) => sicuro({ questions: r.questions }, 'tema_scuro', { p: 0.93 }));
  const fatta = (impostazioni) => Corsia.crea({
    gate, impostazioni: async () => impostazioni, modelloPer: (s, a) => s.models[a],
    catena: () => CATENA_JEV.map((x) => ({ ...x })), sogliaOwner: () => owner,
  });
  const corsia = fatta({ models: { [AZIONE]: 'jev' } });
  const primo = await corsia.avvia('metti il tema scuro');
  assert.equal(primo.chiamata, null, 'a 0,95 una risposta a 0,93 non agisce');
  assert.equal(primo.soglia, 0.95);
  owner = 0.9;
  const dopo = await corsia.avvia('metti il tema scuro');
  assert.equal(dopo.intenzione, 'tema_scuro', 'la soglia nuova vale dal turno dopo, senza riavviare');
  const utente = await fatta({ models: { [AZIONE]: 'jev' }, corsiaVeloce: { soglia: 0.97 } }).avvia('metti il tema scuro');
  assert.equal(utente.chiamata, null, 'la soglia scelta in Preferenze vince su quella dei predefiniti');
});

test('slot vuoto: la corsia è spenta e non chiama nessuno', async () => {
  const gate = cancelloFinto(conSicuro('tema_scuro'));
  assert.equal(await corsiaCon(gate, { models: {} }).avvia('metti il tema scuro'), null);
  assert.equal(gate.viste.length, 0);
});

test('il classificatore che cade non rompe il turno, e la Cronologia AI lo registra coi tempi', async () => {
  const voci = [];
  const gate = { decideAll: async () => { throw new Error('servizio giù'); } };
  const esito = await corsiaCon(gate, undefined, { append: async (v) => { voci.push(v); } }).avvia('metti il tema scuro');
  assert.equal(esito, null);
  assert.equal(voci.length, 1);
  assert.equal(voci[0].action, AZIONE);
  assert.match(voci[0].output, /servizio giù/);
  assert.equal(typeof voci[0].timing.totalMs, 'number');
});

test('il turno della chat usa la corsia, con le dipendenze vere', () => {
  const bozza = readFileSync(new URL('../../src/main/services/bozzaChat.js', import.meta.url), 'utf8');
  assert.match(bozza, /const corsia = b \? b\.esito : Corsia\.avvia\(testo/);
  assert.match(pezzoDelTurno('turnoGiro.js'), /Corsia\.gareggia\(corsia, conRipiego/);
  const main = readFileSync(new URL('../../src/main/services/corsiaVeloce.js', import.meta.url), 'utf8');
  assert.match(main, /catena: Eff\.buildAttemptChain/, 'la catena vera: è lei che toglie il classificatore coi soli pesi aperti');
  assert.match(main, /gate: Eff\.Gate/, 'passa dal cancello: spesa, segreti oscurati, chi ha servito');
});
