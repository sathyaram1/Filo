// #3272: i compiti pronti che il pacemaker non accende compaiono in `stato` col perché della loro voce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../scripts/manutentore.mjs';
import { righeCompitiAttese } from '../../scripts/lib/stato-attese.mjs';

const atMs = Date.parse('2026-12-16T12:45:00Z');

test('ogni compito che aspetta ha la sua riga col perché, e chi ha una sessione in arrivo lo dice', () => {
  const a = {
    atMs, oltre: 0, voci: [
      { id: 'C-11726', urgenza: 45, ambito: 'giro_lettura', voce: 'riservati', perche: '', arriva: true },
      { id: 'C-11709', urgenza: 45, ambito: 'giro_lettura', voce: 'riservati', perche: 'posti_alla_sequenza' },
    ],
  };
  assert.deepEqual(righeCompitiAttese(a), [
    'Compiti che non partono (dal giro delle 2026-12-16T12:45:00.000Z):',
    '- C-11726 urgenza 45 (giro_lettura): una sessione della voce riservati è in arrivo',
    '- C-11709 urgenza 45 (giro_lettura): voce riservati, posti_alla_sequenza',
  ]);
});

test('i compiti oltre il tetto si contano, un server vecchio e uno stato vuoto si distinguono', () => {
  const voce = { id: 'C-1', urgenza: 30, voce: 'normale', perche: 'parallelismo_pieno' };
  assert.equal(righeCompitiAttese({ atMs, voci: [voce], oltre: 7 }).at(-1), '- e altri 7 compiti, oltre i primi 1');
  assert.match(righeCompitiAttese(undefined)[0], /il server non lo dice ancora/);
  assert.match(righeCompitiAttese(null)[0], /il pacemaker non l'ha ancora scritto/);
  assert.match(righeCompitiAttese({ atMs, voci: [], oltre: 0 })[0], /nessuno, ogni compito pronto è al lavoro/);
  assert.equal(righeCompitiAttese({ atMs, voci: [{ id: 'C-2\n## x', voce: 'riservati' }] })[1], '- C-2 ## x: voce riservati, perché non scritto');
});

// #2705: il segnale di un compito fermo arriva una volta sola; il quadro lo ripete finché non è sbloccato.
test('il quadro di stato porta ogni compito fermo col motivo, da quando e il comando per sbloccarlo', () => {
  const fermi = [
    { id: 'C-12', tipo: 'ricorrente', nome: 'Audit settimanale', atMs, spesaUsd: 9.2, gruppo: 'guasto: npm', motivo: 'guasto: npm:\nil registro non risponde' },
    { id: 'C-13', tipo: 'manuale', nome: '', atMs, spesaUsd: null, gruppo: '' },
  ];
  const righe = M.righeStato({ compitiFermi: fermi });
  assert.ok(righe.includes('- C-12 Audit settimanale, dal 2026-12-16T12:45:00.000Z, spesi 9,20 $: guasto: npm: il registro non risponde. Quando la causa è passata: sblocca C-12'), righe.join('\n'));
  assert.ok(righe.includes('- C-13 scritto a mano, dal 2026-12-16T12:45:00.000Z, spesi —: motivo non mostrato: non è scritto da un fidato. Quando la causa è passata: sblocca C-13'), righe.join('\n'));
  assert.doesNotMatch(M.righeStato({ compitiFermi: [] }).join('\n'), /Compiti fermi/);
  assert.match(M.righeStato({ compitiFermi: { errore: 'indice assente' } }).join('\n'), /non letti \(indice assente\)/);
});

test('il quadro di stato porta i compiti che aspettano anche senza ordine', () => {
  const righe = M.righeStato({ ordine: [], compitiAttese: { atMs, voci: [{ id: 'C-11709', urgenza: 45, voce: 'riservati', perche: 'posti_alla_sequenza' }], oltre: 0 } });
  assert.ok(righe.includes('- C-11709 urgenza 45: voce riservati, posti_alla_sequenza'), righe.join('\n'));
});
