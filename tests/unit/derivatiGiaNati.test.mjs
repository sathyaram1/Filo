// #2814: una critica ritentata dopo una risposta persa ritrova i figli che il primo tentativo aveva aperto; chi la
// registra lo legge nella stampa, invece di credere a una serie nuova.

import test from 'node:test';
import assert from 'node:assert/strict';

const { derivatiAperti, verifierReplyText } = await import('../../scripts/dispatch.mjs');

const r = (level, sede, text, extra = {}) => ({ level, sede, text, decision: false, ...extra });

test('i figli già nati da un tentativo precedente si dicono tali, quelli nuovi no', () => {
  const derived = [
    r(1, 'i', 'Il conteggio salta le sessioni nuove.', { priority: 1, num: '#2775.3', tipo: 'rimasti', giaNato: true }),
    r(null, 'e', 'La pagina non dice quando è aggiornata.', { priority: null, num: '#2775.4', giaNato: true }),
    r(null, 'e', 'Un altro esterno.', { priority: null, num: '#2775.5' }),
  ];
  const voci = derivatiAperti(derived);
  assert.deepEqual(voci.map((v) => [v.num, v.giaNato]), [['#2775.3', true], ['#2775.4', true], ['#2775.5', false]]);
  const testo = verifierReplyText({ outcome: 'pass', derived });
  const righe = testo.split('\n');
  const di = (num) => righe.find((l) => l.includes(`feedback ${num}`)) || '';
  assert.match(di('#2775.3'), /già aperto da un tentativo precedente/);
  assert.match(di('#2775.4'), /già aperto da un tentativo precedente/);
  assert.doesNotMatch(di('#2775.5'), /già aperto/);
});

test('un feedback con un rilievo già nato e uno entrato adesso non si dice già nato', () => {
  const voci = derivatiAperti([
    r(1, 'i', 'Vecchio.', { priority: 1, num: '#9.1', tipo: 'rimasti', giaNato: true }),
    r(1, 'i', 'Riformulato.', { priority: 1, num: '#9.1', tipo: 'rimasti' }),
  ]);
  assert.equal(voci.length, 1);
  assert.equal(voci[0].giaNato, false);
});
