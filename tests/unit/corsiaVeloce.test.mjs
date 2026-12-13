// #1376 — la corsia veloce della chat: un classificatore a domande chiuse (finto qui) legge il messaggio in parallelo al
// modello. Con confidenza alta un comando parte senza aspettare il modello; con confidenza bassa il turno è quello di
// sempre; con «solo pesi aperti» il classificatore non viene chiamato. Il catalogo è src/shared/corsiaVeloce.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/actionLevels.js');
require('../../src/shared/actionTools.js');
require('../../src/shared/manageSearch.js');
require('../../src/shared/corsiaVeloce.js');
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
  let finito = false;
  // Un modello lento: risponde solo se nessuno lo ferma, dopo dieci secondi.
  const giro = ({ signal }) => { segnale = signal; return new Promise((ok, ko) => {
    const t = setTimeout(() => { finito = true; ok({ text: 'tardi' }); }, 10_000);
    signal.addEventListener('abort', () => { clearTimeout(t); ko(Object.assign(new Error('fermato'), { name: 'AbortError' })); });
  }); };
  const avvisi = [];
  const t0 = Date.now();
  const r = await Corsia.gareggia(corsia, giro, { onToolCall: (c) => avvisi.push(c.name), onText: () => {} });
  assert.ok(Date.now() - t0 < 2000, 'non ha aspettato il modello');
  assert.equal(finito, false);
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
  const turno = readFileSync(new URL('../../src/main/services/turnoChat.js', import.meta.url), 'utf8');
  assert.match(turno, /Corsia\.avvia\(userMessage/);
  assert.match(turno, /Corsia\.gareggia\(corsia, conRipiego/);
  const main = readFileSync(new URL('../../src/main/services/corsiaVeloce.js', import.meta.url), 'utf8');
  assert.match(main, /catena: Eff\.buildAttemptChain/, 'la catena vera: è lei che toglie il classificatore coi soli pesi aperti');
  assert.match(main, /gate: Eff\.Gate/, 'passa dal cancello: spesa, segreti oscurati, chi ha servito');
});
