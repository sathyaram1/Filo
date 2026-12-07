// #892.3 — le frasi sulla modalità terminale dicono quello che succede: un comando che cancella senza cestino, anche
// battuto a mano, vuole la parola «conferma» (tests/terminale-a-mano.spec.mjs); un comando non riconosciuto, con
// Normale, un OK. Preferenze e domanda per accendere la modalità dicono la stessa cosa.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function paragrafoPreferenze() {
  const html = readFileSync(path.join(ROOT, 'src', 'pages', 'preferences', 'preferences.html'), 'utf8');
  const i = html.indexOf('<h2>Modalità terminale</h2>');
  return html.slice(i, html.indexOf('</p>', i)).replace(/<[^>]+>/g, '');
}

function rischioDellaModalita() {
  const s = readFileSync(path.join(ROOT, 'src', 'shared', 'preferences.js'), 'utf8');
  const i = s.indexOf("scrive: ['terminal.enabled']");
  return s.slice(i, s.indexOf('build(', i));
}

test('le Preferenze dicono che cancellare senza cestino vuole sempre la parola «conferma»', () => {
  assert.match(paragrafoPreferenze(), /cancella senza passare dal cestino vuole sempre la parola «conferma»/);
});

test('Preferenze e domanda per accendere la modalità non si contraddicono sul comando non riconosciuto', () => {
  assert.match(paragrafoPreferenze(), /comando che non riconosce ti chiede un OK/);
  assert.doesNotMatch(rischioDellaModalita(), /comando che non riconosce devi scrivere «conferma»/);
  assert.match(rischioDellaModalita(), /cancellare senza cestino devi scrivere «conferma»/);
});
