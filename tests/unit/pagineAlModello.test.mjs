// #1299 — l'interruttore «Manda al modello le pagine visitate»: la regola (acceso di serie, incognito mai) e la strada
// a parole, che scrive la stessa voce della casella in Preferenze. Il costruttore del contesto: richiestaChat.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'i18n.js'));
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'preferences.js'));
require(join(ROOT, 'src', 'shared', 'cambi.js'));
require(join(ROOT, 'src', 'shared', 'vociImpostazioni.js'));
require(join(ROOT, 'src', 'shared', 'filoContesto.js'));
const C = globalThis.SN_CONST;
const P = globalThis.SN_PREF;
const FC = globalThis.SN_FILO_CONTESTO;

test('la regola: acceso di serie e con ogni valore che non sia un no esplicito, mai dall\'incognito', () => {
  assert.equal(C.DEFAULT_SETTINGS.pagineAlModello.enabled, true);
  assert.equal(FC.pagineAlModello(null), true);
  assert.equal(FC.pagineAlModello({}), true);
  assert.equal(FC.pagineAlModello(C.DEFAULT_SETTINGS), true);
  assert.equal(FC.pagineAlModello({ pagineAlModello: { enabled: false } }), false);
  assert.equal(FC.pagineAlModello({ pagineAlModello: { enabled: true } }, { incognito: true }), false);
  assert.equal(FC.pagineAlModello(null, { incognito: true }), false);
});

test('a parole si spegne e si riaccende, sulla stessa voce della casella', () => {
  for (const chiave of ['manda al modello le pagine visitate', 'pagine visitate nel contesto', 'pagine_al_modello']) {
    assert.deepEqual(P.buildPreferencePartial(chiave, 'no').partial, { pagineAlModello: { enabled: false } }, chiave);
    assert.deepEqual(P.buildPreferencePartial(chiave, 'sì').partial, { pagineAlModello: { enabled: true } }, chiave);
  }
  assert.equal(globalThis.SN_VOCI_IMPOSTAZIONI.PAGINE.preferences.campi.pagineAlModello, 'pagineAlModello.enabled');
});
