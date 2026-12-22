// Gli ambiti dei biglietti (#1153, SPEC-DOMANDE.md §5): l'elenco chiuso, la triade su ogni ambito iniziale e su ogni
// proposta, le vietate che nessun ambito può avere, le operazioni fuori ambito o non ancora attive rifiutate.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'ambiti.js'));
const A = globalThis.SN_AMBITI;

test('nessun ambito iniziale mette insieme testo non fidato, dati privati e azioni verso l’esterno', () => {
  for (const [nome, a] of Object.entries(A.INIZIALI)) {
    assert.equal(A.rompeTriade(a.puo, a.soloPuliti), false, nome);
    for (const op of a.puo) assert.ok(A.OPERAZIONI[op], `${nome}: ${op} non è nell’elenco chiuso`);
  }
});

test('le operazioni vietate non esistono nell’elenco, e nessun ambito né proposta le può avere', () => {
  for (const v of Object.keys(A.VIETATE)) {
    assert.equal(A.OPERAZIONI[v], undefined, v);
    assert.equal(A.consente(Object.keys(A.INIZIALI), v).errore, 'operazione_vietata');
    assert.equal(A.validaProposta({ nome: 'prova_vietata', operazioni: ['feedback.metadati', v], nonPuo: 'altro' }).errore, 'operazione_vietata');
  }
});

test('chi riceve testo riservato gira nell’ambiente dei riservati; lavoro, server e unione no', () => {
  const riservati = A.elenco().filter((a) => a.riservato).map((a) => a.nome).sort();
  assert.deepEqual(riservati, ['audit', 'coda', 'domande', 'gestione_lavoro', 'giro_lettura', 'posta', 'rami']);
});

test('chi pubblica testo a tutti gli utenti non legge testo riservato: nessun ambito mette insieme le due cose (#2184)', () => {
  for (const [nome, a] of Object.entries(A.INIZIALI)) assert.equal(A.riservatoDi(a.puo) && A.pubblicoDi(a.puo), false, nome);
  assert.equal(A.pubblicoDi(A.INIZIALI.novita.puo), true);
  assert.deepEqual(A.consente(['novita'], 'novita.consegna'), { ok: true });
  assert.equal(A.consente(['gestione_lavoro'], 'novita.consegna').errore, 'fuori_ambito');
  assert.equal(A.validaProposta({ nome: 'annunci', operazioni: ['registri.leggi', 'novita.consegna'], nonPuo: 'x' }).errore, 'triade');
  // Dati privati senza testo non fidato: la triade non basta, e a fermarlo è l'ambiente.
  assert.deepEqual(A.validaProposta({ nome: 'annunci', operazioni: ['feedback.metadati', 'novita.consegna'], nonPuo: 'x' }).ok, true);
  assert.deepEqual(A.attivi().includes('novita'), true);
});

test('il giro di lettura legge e consegna l’esito, ma non cambia priorità né archivia (#3042)', () => {
  assert.equal(A.consente(['giro_lettura'], 'giro.consegna').ok, true);
  assert.equal(A.consente(['giro_lettura'], 'feedback.leggi').ok, true);
  for (const op of ['coda.priorita', 'coda.archivia', 'feedback.apri', 'ramo.spingi']) assert.equal(A.consente(['giro_lettura'], op).ok, false, op);
});

test('fuori ambito, sconosciuta e non ancora attiva sono rifiuti diversi; le universali valgono per tutti', () => {
  assert.deepEqual(A.consente(['coda'], 'coda.leggi'), { ok: true });
  assert.equal(A.consente(['coda'], 'feedback.leggi').errore, 'fuori_ambito');
  assert.equal(A.consente(['coda'], 'unisci.scrivi').errore, 'fuori_ambito');
  assert.equal(A.consente(['coda'], 'coda.scrivi').errore, 'operazione_sconosciuta');
  assert.equal(A.consente(['coda'], 'taccuino.scrivi').errore, 'operazione_non_attiva');
  assert.equal(A.consente(['posta'], 'posta.leggi').errore, 'fuori_ambito', 'un ambito non ancora attivo non dà niente');
  assert.deepEqual(A.consente(['domande'], 'domande.principio'), { ok: true }, 'la revisione risponde coi principi (#2003)');
  assert.equal(A.consente(['coda'], 'domande.principio').errore, 'fuori_ambito');
  for (const op of ['fusioni.elenco', 'feedback.leggi', 'domande.chiudi']) {
    assert.deepEqual(A.consente(['domande'], op), { ok: true }, `la revisione chiude le domande attuate dalle fusioni (#2006): ${op}`);
  }
  assert.equal(A.consente(['coda'], 'domande.chiudi').errore, 'fuori_ambito');
  assert.equal(A.consente(['gestione_lavoro'], 'fusioni.elenco').errore, 'fuori_ambito');
  assert.deepEqual(A.consente([], 'segnala'), { ok: true });
  assert.deepEqual(A.consente(['lavoro'], 'rapporto'), { ok: true });
});

test('una proposta d’ambito: nome nuovo, operazioni dell’elenco, «non può» scritto, triade rispettata', () => {
  const buona = A.validaProposta({ nome: 'lettore_code', operazioni: ['feedback.metadati', 'feedback.leggi', 'feedback.metadati'], nonPuo: 'scrivere' });
  assert.equal(buona.errore, 'operazione_doppia');
  const ok = A.validaProposta({ nome: 'lettore_code', operazioni: ['feedback.metadati', 'feedback.leggi'], nonPuo: 'scrivere' });
  assert.deepEqual(ok, { ok: true, ambito: { nome: 'lettore_code', operazioni: ['feedback.metadati', 'feedback.leggi'], nonPuo: 'scrivere', riservato: true } });
  assert.equal(A.validaProposta({ nome: 'coda', operazioni: ['feedback.metadati'], nonPuo: 'x' }).errore, 'nome_esistente');
  assert.equal(A.validaProposta({ nome: 'Coda!', operazioni: ['feedback.metadati'], nonPuo: 'x' }).errore, 'nome_non_valido');
  assert.equal(A.validaProposta({ nome: 'spia', operazioni: ['feedback.leggi', 'ramo.spingi'], nonPuo: 'x' }).errore, 'triade');
  assert.equal(A.validaProposta({ nome: 'muto', operazioni: ['feedback.metadati'], nonPuo: '  ' }).errore, 'nonpuo_mancante');
  assert.equal(A.validaProposta({ nome: 'muto', operazioni: ['segnala'], nonPuo: 'x' }).errore, 'operazione_universale');
});

test('un ambito approvato vale come gli iniziali; uno che il server rifiuterebbe non vale neppure se scritto', () => {
  const approvati = { lettore_code: { operazioni: ['feedback.metadati'], nonPuo: 'scrivere' }, spia: { operazioni: ['feedback.leggi', 'ramo.spingi'], nonPuo: '' } };
  assert.deepEqual(A.consente(['lettore_code'], 'feedback.metadati', approvati), { ok: true });
  assert.equal(A.ambitoDi('spia', approvati), null);
  assert.ok(A.attivi(approvati).includes('lettore_code'));
  assert.ok(!A.attivi(approvati).includes('spia'));
  assert.ok(!A.attivi().includes('posta'), 'la posta aspetta la casella');
});

test('la tabella degli ambiti di SPEC-DOMANDE § 5.2 e questi dati nominano gli stessi ambiti', async () => {
  const { readFileSync } = await import('node:fs');
  const spec = readFileSync(join(ROOT, 'SPEC-DOMANDE.md'), 'utf8');
  const sezione = spec.slice(spec.indexOf('### 5.2'), spec.indexOf('### 5.3'));
  const nomi = sezione.split('\n').map((r) => /^\| `([a-z_]+)` \|/.exec(r)).filter(Boolean).map((m) => m[1]).sort();
  assert.deepEqual(nomi, Object.keys(A.INIZIALI).sort());
});

test('feedback.metadati dice a chi la chiama come si chiede la pagina dopo (#2549)', () => {
  const p = A.OPERAZIONI['feedback.metadati'].parametri;
  for (const parola of ['tutti', 'limite', 'troncato', 'dopo', 'seguente', 'ids', 'mancanti', 'illeggibili']) assert.ok(p.includes(parola), parola);
  assert.equal(A.OPERAZIONI['feedback.apri'].parametri, '', 'chi non ne ha non ne inventa');
});
