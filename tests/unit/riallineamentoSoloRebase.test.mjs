// Il riallineamento rifà solo la base: gli unit rossi sulla fusione non li corregge chi riallinea, li giudica la
// verifica come rilievi (#1204). Una logica cambiata per far passare un test non deve arrivare su main senza giudizio.

import test from 'node:test';
import assert from 'node:assert/strict';

const { readRoleInstructions, buildPayload, serverCtx } = await import('../../scripts/dispatch.mjs');
const { perimetroNote } = await import('../../scripts/lib/verifier-scope.mjs');

const CRITICA = 'FAIL tecnico, non di qualità: gli unit test sono ROSSI sul risultato della fusione del ramo con main.\n'
  + '  - tests/unit/somma.test.mjs › somma due numeri';

test('chi riallinea per unit rossi riceve l\'elenco', () => {
  const bucket = { role: 'fixer', branch: 'worker/X', id: 'X', num: '#1204' };
  const payload = buildPayload(bucket, serverCtx(bucket, { payload: { feedback: { text: 't' }, critique: CRITICA } }));
  assert.equal(payload.case, 'riallineamento');
  assert.match(payload.critique, /somma\.test\.mjs › somma due numeri/);
});

test('il perimetro del riallineamento chiede a chi verifica di leggere anche gli unit rimasti rossi', () => {
  const note = perimetroNote('riallineamento', { shaVerificato: 'abc1234', reportRebase: 'nessun conflitto\nrossi: tests/unit/somma.test.mjs' });
  assert.match(note, /quali unit erano rossi dopo il rebase/);
  assert.match(note, /> rossi: tests\/unit\/somma\.test\.mjs/);
});
