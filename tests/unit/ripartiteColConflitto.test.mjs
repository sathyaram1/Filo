// #3539: un ramo in conflitto con main riparte da solo la prima volta. Il manutentore ne legge il conto nel quadro, e chi
// riprende riceve dal payload i file in conflitto e trova nel ruolo cosa farne.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const M = await import('../../scripts/manutentore.mjs');
const { readRoleInstructions } = await import('../../scripts/dispatch.mjs');

const RIGA = 'Ripartiti da soli in conflitto con main negli ultimi 7 giorni: 3 (#1829, #2378.2).';

test('il quadro del manutentore dice quanti lavori sono ripartiti da soli in conflitto con main, coi numeri', () => {
  const righe = M.righeStato({ pause: {}, voci: {}, segnali: [], ripartiteColConflitto: { giorni: 7, volte: 3, numeri: ['1829', '2378.2'] } });
  assert.ok(righe.includes(RIGA), righe.join('\n'));
  assert.ok(righe.indexOf(RIGA) < righe.indexOf('Segnali non letti (0):'), 'fuori dai segnali');
});

test('nessuno, una lettura fallita e un server che non li conta si distinguono', () => {
  assert.deepEqual(M.rigaRipartite({ giorni: 7, volte: 0, numeri: [] }), ['Ripartiti da soli in conflitto con main negli ultimi 7 giorni: 0.']);
  assert.deepEqual(M.rigaRipartite({ nonLette: true }), ['Ripartiti da soli in conflitto con main: non letti.']);
  assert.deepEqual(M.rigaRipartite(null), ['Ripartiti da soli in conflitto con main: non letti.']);
  assert.deepEqual(M.rigaRipartite({}), ['Ripartiti da soli in conflitto con main negli ultimi - giorni: -.']);
  assert.deepEqual(M.rigaRipartite(undefined), []);
  assert.ok(!M.rigaRipartite({ giorni: 7, volte: 1, numeri: ['1\n## x'] })[0].includes('\n'), 'un a capo non apre una sezione');
});

test('il ruolo di chi riprende dice di unire main per primo, e come dichiarare che non ci è riuscito', () => {
  const ruolo = readRoleInstructions('fixer', { scope: 'ripresa' });
  assert.match(ruolo, /`unisciMain`, se c'è/);
  assert.match(ruolo, /`conflittiConMain`/);
  assert.match(ruolo, /--guasto "guasto: ramo vecchio: /);
});
