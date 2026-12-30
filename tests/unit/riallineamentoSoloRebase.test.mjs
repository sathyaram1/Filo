// Il riallineamento rifà solo la base, e parte solo da un conflitto (#4058): gli unit li giudica la verifica come rilievi
// (#1204). Una logica cambiata per far passare un test non deve arrivare su main senza giudizio.

import test from 'node:test';
import assert from 'node:assert/strict';

const { perimetroNote } = await import('../../scripts/lib/verifier-scope.mjs');

test('il perimetro del riallineamento chiede a chi verifica di leggere anche gli unit rimasti rossi', () => {
  const note = perimetroNote('riallineamento', { shaVerificato: 'abc1234', reportRebase: 'nessun conflitto\nrossi: tests/unit/somma.test.mjs' });
  assert.match(note, /quali unit erano rossi dopo il rebase/);
  assert.match(note, /> rossi: tests\/unit\/somma\.test\.mjs/);
});
