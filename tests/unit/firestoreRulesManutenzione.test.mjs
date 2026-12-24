// #2825: a interruttore della sola lettura acceso nessun client scrive. Una regola di scrittura nuova senza aperto() è
// rossa qui. Le stesse regole col motore vero: manutenzioneRegole.motore-vero.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RULES = readFileSync(join(ROOT, 'firestore.rules'), 'utf8').replace(/\/\/[^\n]*/g, '');

/** Ogni `allow` col percorso del suo blocco. */
function regole(testo) {
  const pila = [];
  const out = [];
  const segni = /match\s+(\/(?:[^\s{]|\{[^}]*\})+)\s*\{|allow\s+([a-z,\s]+?)\s*:\s*if\s+([\s\S]*?);|[{}]/g;
  for (const m of testo.matchAll(segni)) {
    if (m[1]) pila.push(m[1]);
    else if (m[2]) out.push({ dove: pila.filter(Boolean).slice(1).join(''), verbi: m[2].split(',').map((v) => v.trim()), cond: m[3].replace(/\s+/g, ' ').trim() });
    else if (m[0] === '{') pila.push('');
    else pila.pop();
  }
  return out;
}

const SCRIVE = new Set(['write', 'create', 'update', 'delete']);
// Le due che devono scrivere a interruttore acceso: l'interruttore stesso e il documento di prova di db:controlla.
const LIBERE = ['/config/manutenzione', '/prove-servizio/{id}'];

const scritture = regole(RULES).filter((r) => r.verbi.some((v) => SCRIVE.has(v)) && r.cond !== 'false');

test('ogni regola di scrittura chiede aperto(), in congiunzione', () => {
  assert.ok(scritture.length >= 35, `regole di scrittura lette: ${scritture.length}`);
  for (const r of scritture.filter((x) => !LIBERE.includes(x.dove))) {
    // Tolte le parentesi, `&& aperto()` deve restare in cima: dentro un ramo di un `||` non chiuderebbe niente.
    let piatto = r.cond;
    for (let prima = ''; prima !== piatto;) { prima = piatto; piatto = piatto.replace(/\([^()]*\)/g, '§'); }
    assert.ok(piatto.split('&&').some((p) => p.trim() === 'aperto§'), `${r.dove} (${r.verbi.join(', ')}) non chiede aperto()`);
    assert.ok(!piatto.includes('||'), `${r.dove} (${r.verbi.join(', ')}): un || in cima scavalca aperto()`);
  }
});

test('le scritture libere restano dell’owner e solo quelle due', () => {
  const libere = scritture.filter((r) => LIBERE.includes(r.dove));
  assert.deepEqual([...new Set(libere.map((r) => r.dove))].sort(), LIBERE);
  for (const r of libere) assert.match(r.cond, /^isAdmin\(\)/, r.dove);
});

test('una lettura non dipende dall’interruttore', () => {
  for (const r of regole(RULES).filter((x) => !x.verbi.some((v) => SCRIVE.has(v)))) assert.ok(!r.cond.includes('aperto()'), r.dove);
});
