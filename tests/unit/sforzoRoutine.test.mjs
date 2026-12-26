// Sforzo degli agenti delle routine (decisione dell'owner del 2026-10-02): il primo lavoro a xhigh, verifica,
// correzione, controllo di sicurezza e lettura del diff a high; il manutentore Opus a high, non Fable (decisione del
// 4 novembre: Fable consuma prima il limite settimanale).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const leggi = (...p) => readFileSync(resolve(ROOT, ...p), 'utf8');

const SFORZI = { 'routine-nuovo-lavoro': 'xhigh', 'routine-worker': 'high', 'routine-secaudit': 'high', 'routine-lettura': 'high', 'routine-manutentore': 'high' };

for (const [nome, sforzo] of Object.entries(SFORZI)) {
  test(`${nome}: effort ${sforzo} nell'intestazione, e la descrizione non dice altro`, () => {
    const testo = leggi('.claude', 'agents', `${nome}.md`);
    const testa = /^---\n([\s\S]*?)\n---\n/.exec(testo);
    assert.ok(testa, 'intestazione YAML presente');
    const righe = testa[1].split('\n');
    assert.deepEqual(righe.filter((r) => /^name:/.test(r)), [`name: ${nome}`]);
    assert.deepEqual(righe.filter((r) => /^effort:/.test(r)), [`effort: ${sforzo}`]);
    assert.deepEqual(righe.filter((r) => /^model:/.test(r)), ['model: opus']);
    const descrizione = righe.find((r) => /^description:/.test(r)) || '';
    const detti = [...descrizione.matchAll(/sforzo (low|medium|high|xhigh)\b/g)].map((m) => m[1]);
    assert.deepEqual(detti, [sforzo], 'la descrizione nomina solo lo sforzo vero');
  });
}

test('nessun testo del manutentore lo dà ancora su Fable', () => {
  for (const p of ['docs/SPEC-MANUTENTORE.md', 'routines/roles/manutentore.md', 'SPEC-RIDISEGNO-LAVORO.md']) {
    assert.doesNotMatch(leggi(p).replace(/\s+/g, ' '), /Modello:? (\*\*)?Fable|prima scelta Fable/i, p);
  }
});
