// #3843, #4059: le fusioni in testa allo stato del manutentore. Un numero che il server non sa è un trattino, mai uno zero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../helpers/senzaSessione.mjs';
import * as M from '../../scripts/manutentore.mjs';

const LENTE = { pronti: 80, fusi: { ultime6Ore: 3, ultime24Ore: 14 }, primo: { num: '#3700', server: true, minuti: 90 } };

test('le fusioni aprono lo stato: pronti, fusi nelle ultime ore, da quanto aspetta il primo; i fermi vengono dopo', () => {
  const righe = M.righeStato({ fusioni: LENTE, fermiOwner: { riga: 'Fermi sull’owner: 3.' } });
  assert.equal(righe[0], 'Fusioni: pronti 80; fusi nelle ultime 6 ore 3, nelle ultime 24 14; il primo aspetta: #3700 (con parte server) da 90 min.');
  assert.ok(righe.indexOf('Fermi sull’owner: 3.') > 0);
});

test('un numero che manca è un trattino, mai uno zero: server vecchio, pronti non letti, conto dei fusi fallito, nessun pronto', () => {
  const NIENTE = 'Fusioni: pronti –; fusi nelle ultime 6 ore –, nelle ultime 24 –; il primo aspetta: –. I lavori pronti non sono stati letti.';
  assert.equal(M.righeStato({})[0], NIENTE);
  assert.equal(M.righeStato({ fusioni: { nonLette: true, fusi: { ultime6Ore: null, ultime24Ore: null } } })[0], NIENTE);
  assert.match(M.righeStato({ fusioni: { ...LENTE, pronti: 0, primo: null } })[0], /pronti 0; .* il primo aspetta: nessuno\.$/);
});
