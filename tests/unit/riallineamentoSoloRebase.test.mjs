// Il riallineamento rifà solo la base, e parte solo da un conflitto (#4058): gli unit li giudica la verifica come rilievi
// (#1204). Una logica cambiata per far passare un test non deve arrivare su main senza giudizio.

import test from 'node:test';
import assert from 'node:assert/strict';

const { readRoleInstructions } = await import('../../scripts/dispatch.mjs');
const { perimetroNote } = await import('../../scripts/lib/verifier-scope.mjs');

test('chi riallinea è chiamato solo da un conflitto, ed elenca i rossi senza correggerli', () => {
  const testo = readRoleInstructions('fixer', { caso: 'riallineamento' });
  assert.match(testo, /la fusione si è fermata su\s+un conflitto con `main`/);
  assert.doesNotMatch(testo, /sulla fusione|risultato della fusione|prove rosse|\[Windows\]/);
  assert.match(testo, /ogni altro rosso resta com'è e va nel report/);
  assert.match(testo, /l'elenco degli unit rossi dopo il rebase/);
});

test('chi verifica il riallineamento fa di ogni unit rosso un rilievo interno', () => {
  const testo = readRoleInstructions('verifier', { scope: 'riallineamento' });
  assert.match(testo, /\*\*gli unit sono verdi\*\*/);
  assert.match(testo, /ogni test rosso\s+che su `main` da solo passa è un rilievo \*\*interno\*\*/);
  assert.match(testo, /livello è quello di ogni altro rosso dei controlli automatici/);
  // La regola del livello sta in un posto solo: il testo comune dei controlli automatici.
  assert.match(testo, /Un rosso \*\*fuori dai rossi noti\*\* che ha rotto il ramo[^.]*?è un rilievo interno di livello 2/);
});

test('il perimetro del riallineamento chiede a chi verifica di leggere anche gli unit rimasti rossi', () => {
  const note = perimetroNote('riallineamento', { shaVerificato: 'abc1234', reportRebase: 'nessun conflitto\nrossi: tests/unit/somma.test.mjs' });
  assert.match(note, /quali unit erano rossi dopo il rebase/);
  assert.match(note, /> rossi: tests\/unit\/somma\.test\.mjs/);
});
