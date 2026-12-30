// Sentinella sulle regole Firestore per i livelli L3/L4 del feedback
// (contratto del 2026-09-13).
//
// Il server scrive `livelli.l3` (la segnalazione di chi ha lavorato) e
// `livelli.l4` (l'esito del controllo di sicurezza) sul documento del
// feedback. Le regole devono ammettere il campo nei due rami di triage (admin
// e routine) E vincolarne la forma: una mappa con al più `l3` e `l4`, ognuna
// con `esito`, `at`, opzionali `ruolo`/`by` e un `testo` cifrato col tetto.
//
// Come le altre sentinelle sulle regole (firestoreRulesPaths.test.mjs): si
// legge il file che si deploya, non si avvia l'emulatore. Senza il fix è rosso:
// `livelli` non compariva in nessun hasOnly e il vincolo non esisteva.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Fine riga normalizzata: in una cartella di lavoro git può estrarre il file
// con `\r\n`, e una sentinella che cerca `\n` diventava rossa senza motivo.
const RULES = readFileSync(join(__dirname, '..', '..', 'firestore.rules'), 'utf8').replace(/\r\n/g, '\n');

function bloccoUpdate(guardia) {
  const i = RULES.indexOf(`allow update: if\n        ${guardia}()`);
  assert.notEqual(i, -1, `manca il ramo di update con ${guardia}()`);
  // Fino alla regola dopo: un «;» dentro un commento chiuderebbe il blocco
  // troppo presto.
  const fine = RULES.indexOf('\n      allow ', i + 1);
  return RULES.slice(i, fine === -1 ? undefined : fine);
}

test('livelli: ammesso negli hasOnly del triage admin e della routine, con il vincolo di forma', () => {
  for (const guardia of ['isAdmin', 'isRoutine']) {
    const blocco = bloccoUpdate(guardia);
    assert.match(blocco, /'livelli'/, `${guardia}: 'livelli' deve stare nell'hasOnly`);
    assert.match(blocco, /formeToccateValide\(request\.resource\.data, resource\.data\)/, `${guardia}: il vincolo di forma va applicato`);
  }
});

// #3093: controllate su tutto il documento, le forme dei campi-mappa portavano un feedback con l3, l4 e parti oltre
// il tetto di 1.000 espressioni per richiesta, e ogni gesto dell'owner tornava 403. Si controlla ciò che si scrive.
test('negli update le forme dei campi-mappa valgono per i campi toccati, e solo in un posto', () => {
  const i = RULES.indexOf('function formeToccateValide(d, prima) {');
  assert.notEqual(i, -1, 'manca formeToccateValide');
  const corpo = RULES.slice(i, RULES.indexOf('\n    }', i)).replace(/\s+/g, ' ');
  assert.match(corpo, /let toccati = d\.diff\(prima\)\.affectedKeys\(\);/);
  for (const [campo, fn] of [['livelli', 'livelliValidi'], ['localOnly', 'localOnlyValido'], ['localMerges', 'localMergesValido'],
    ['localApproval', 'localApprovalValido'], ['waitsFor', 'waitsForValido']]) {
    assert.ok(corpo.includes(`(!('${campo}' in toccati) || ${fn}(d))`), `${campo}: la forma si controlla quando la scrittura lo tocca`);
  }
  const blocco = RULES.slice(RULES.indexOf('match /feedback/{'), RULES.indexOf('match /feedback-public/{')).replace(/\/\/[^\n]*/g, '');
  for (const m of blocco.matchAll(/allow\s+([a-z,\s]+?)\s*:\s*if\s+([\s\S]*?);/g)) {
    if (!m[1].includes('update')) continue;
    assert.doesNotMatch(m[2], /(livelliValidi|localOnlyValido|localMergesValido|localApprovalValido|waitsForValido)\(request\.resource\.data\)/,
      'un update che controlla le forme di tutto il documento riporta i feedback pieni oltre il tetto');
  }
});

test('livelli: la forma è una mappa con al più l3/l4, ognuna con esito/at e un testo col tetto', () => {
  const i = RULES.indexOf('function livelliValidi(');
  assert.notEqual(i, -1);
  const corpo = RULES.slice(i, RULES.indexOf('}', i));
  assert.match(corpo, /d\.livelli is map/);
  assert.match(corpo, /keys\(\)\.hasOnly\(\['l3', 'l4'\]\)/);
  assert.match(corpo, /livelloValido\(d\.livelli\.l3\)/);
  assert.match(corpo, /livelloValido\(d\.livelli\.l4\)/);

  const j = RULES.indexOf('function livelloValido(');
  assert.notEqual(j, -1);
  // Fino alla graffa che chiude la funzione: quella di `{40}` nell'espressione dello sha non conta.
  const voce = RULES.slice(j, RULES.indexOf('\n    }', j));
  assert.match(voce, /hasOnly\(\['esito', 'at', 'ruolo', 'by', 'testo', 'sha', 'fiducia', 'valeSu'\]\)/);
  // #3093: le due chiavi che il server scrive su l4 (#2338, #2627). Fuori dall'hasOnly, ogni gesto dell'owner su un
  // feedback controllato veniva rifiutato; dentro, con la loro forma e niente di più.
  assert.match(voce, /get\('fiducia', 'fidato'\) in \['fidato', 'non_fidato'\]/);
  assert.match(voce, /get\('valeSu', ''\)\.matches\('\^\[0-9a-f\]\{40\}\$'\)/);
  // Il commit del verdetto di sicurezza (#1502): vuoto o uno sha intero, mai testo libero.
  assert.match(voce, /get\('sha', ''\)\.matches\('\^\[0-9a-f\]\{40\}\$'\)/);
  assert.match(voce, /get\('esito', ''\)\.size\(\) > 0/, 'esito è obbligatorio');
  assert.match(voce, /get\('at', ''\) is string/);
  assert.match(voce, /get\('testo', ''\)\.size\(\) <= 20000/, 'il tetto del testo cifrato è 20.000 (CLAUDE.md § Limiti: ampio)');
});
