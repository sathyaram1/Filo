// #3093: un 403 dell'amministratore con le note lette e lontane dal tetto non dà la colpa alle note; il tetto che il
// messaggio cita è quello delle regole del triage.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const { permissionDeniedHelp, TETTO_NOTE_REGOLE } = require(join(ROOT, 'src', 'main', 'services', 'feedbackError.js'));

const RAW = 'firestore update fallito (403): { "error": { "code": 403, "status": "PERMISSION_DENIED" } }';
const OWNER = { email: 'owner@example.com', email_verified: true };

test('il tetto citato è quello di `notes` nelle regole del triage admin', () => {
  const regole = readFileSync(join(ROOT, 'firestore.rules'), 'utf8');
  const tetti = [...regole.matchAll(/get\('notes', ''\)\.size\(\) <= (\d+)/g)].map((m) => Number(m[1]));
  assert.ok(tetti.length > 0, 'nelle regole manca il tetto di notes');
  assert.ok(tetti.includes(TETTO_NOTE_REGOLE), `tetti nelle regole: ${tetti.join(', ')}`);
});

test('note corte: niente consiglio di accorciarle, la causa è un altro campo', () => {
  const msg = permissionDeniedHelp(RAW, OWNER, { serverAdmin: true, lunghezzaNote: 17000 });
  assert.doesNotMatch(msg, /accorcia le note|conversazione/i);
  assert.match(msg, /le note non c'entrano/);
  assert.match(msg, /17\.000/);
  assert.match(msg, /un altro campo del feedback/);
});

test('note vicine al tetto, o non lette: resta il messaggio sulle note', () => {
  for (const lunghezzaNote of [TETTO_NOTE_REGOLE - 100, null, undefined]) {
    const msg = permissionDeniedHelp(RAW, OWNER, { serverAdmin: true, lunghezzaNote });
    assert.match(msg, /Accorcia le note/, String(lunghezzaNote));
  }
});

test('non amministratore: la lunghezza delle note non cambia la risposta', () => {
  const msg = permissionDeniedHelp(RAW, OWNER, { serverAdmin: false, lunghezzaNote: 10 });
  assert.match(msg, /non risulta amministratore/);
});
