// Sentinella su statusPublic (#1516): un feedback nasce aperto, e chiuderlo resta all'owner e al server.
// Uno nato 'closed' faceva partire subito la redazione del server, una chiamata al modello senza tetto.
// Sentinella sul testo e non sulle regole vere: vedi firestoreRulesPaths.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const RULES = readFileSync(join(ROOT, 'firestore.rules'), 'utf8');
const senzaCommenti = (s) => s.replace(/\/\/[^\n]*/g, '');

function bloccoFeedback() {
  const inizio = RULES.indexOf('match /feedback/{doc}');
  assert.ok(inizio >= 0, 'manca il match di /feedback');
  return senzaCommenti(RULES.slice(inizio, RULES.indexOf('match /', inizio + 1)));
}

function regola(tipo, filtro) {
  const pezzi = bloccoFeedback().split(`allow ${tipo}:`).slice(1).map((c) => c.slice(0, c.indexOf(';')));
  const trovata = pezzi.find(filtro);
  assert.ok(trovata, `manca la regola ${tipo} cercata in /feedback`);
  return trovata;
}

// Che i non admin non creino proprio lo tiene firestoreRulesFeedbackAnonimo.test.mjs (#1400).
test('feedback: l\'app non fa nascere niente di chiuso', () => {
  const app = readFileSync(join(ROOT, 'src', 'shared', 'feedback.js'), 'utf8');
  assert.match(app, /statusPublic:\s*toFsValue\('open'\)/, 'l\'app crea il feedback con statusPublic aperto');
  assert.doesNotMatch(app, /statusPublic:\s*toFsValue\('(closed|pending-approval)'\)/, 'nessuna nascita chiusa dall\'app');
});

test('feedback: l\'admin continua a chiudere', () => {
  const update = regola('update', (c) => /^\s*if\s+isAdmin\(\)/.test(c) && c.includes("'statusPublic'"));
  assert.match(update, /get\('statusPublic',\s*'open'\)\s*in\s*\['open',\s*'closed',\s*'pending-approval'\]/,
    'il triage admin scrive ancora chiuso e in attesa di approvazione');
});
