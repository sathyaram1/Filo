// Le sessioni delle routine compattano a circa 400 mila token, sotto-agenti compresi, e dopo sanno rileggersi (#2792).
// Il manutentore divide prima di far partire un lavoro sopra il tetto. Rosso se una delle due metà sparisce.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AMBIENTE, SOGLIA_COMPATTAZIONE } from '../../scripts/lib/orchestratore-cieco.mjs';

const RADICE = resolve(import.meta.dirname, '..', '..');
const AGENTI = join(RADICE, '.claude', 'agents');
const leggi = (...p) => readFileSync(join(RADICE, ...p), 'utf8');
const piatto = (t) => t.replace(/\s+/g, ' ');

test('la soglia sta nell\'ambiente delle sessioni e nelle impostazioni del progetto, uguale', () => {
  assert.equal(SOGLIA_COMPATTAZIONE, 400000);
  assert.equal(AMBIENTE.CLAUDE_CODE_AUTO_COMPACT_WINDOW, String(SOGLIA_COMPATTAZIONE));
  const s = JSON.parse(leggi('.claude', 'settings.local.json'));
  assert.equal(s.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, String(SOGLIA_COMPATTAZIONE));
});

// L'intestazione vale per il sotto-agente anche dove la variabile non arriva; Claude Code vuole un intero da 100000 in su.
test('ogni agente delle routine porta la stessa soglia nell\'intestazione', () => {
  const routine = readdirSync(AGENTI).filter((f) => /^routine-.*\.md$/.test(f));
  assert.ok(routine.length >= 5, 'agenti delle routine trovati');
  for (const f of routine) {
    const testa = readFileSync(join(AGENTI, f), 'utf8').split(/^---$/m)[1] || '';
    assert.deepEqual(testa.split('\n').filter((r) => /^autoCompactWindow:/.test(r)), [`autoCompactWindow: ${SOGLIA_COMPATTAZIONE}`], f);
  }
});

test('chi riceve il ruolo da dispatch sa come rileggerlo dopo una compattazione', () => {
  for (const f of readdirSync(AGENTI).filter((n) => /^routine-.*\.md$/.test(n))) {
    const corpo = readFileSync(join(AGENTI, f), 'utf8').split(/^---$/m).slice(2).join('---');
    if (!corpo.includes('dispatch.mjs')) continue;
    assert.match(piatto(corpo), /Dopo una compattazione.*`fascicolo\.mjs`.*--ticket <biglietto>.*per intero/, f);
  }
  const contratto = piatto(leggi('routines', 'roles', '_contratto-worker.md'));
  assert.match(contratto, /## Dopo una compattazione .*400 mila token.*`node scripts\/fascicolo\.mjs --ticket <biglietto>`.*per intero.*piano/);
});

test('il manutentore divide prima di far partire, e lo scrive nel recap', () => {
  const ruolo = piatto(leggi('routines', 'roles', 'manutentore.md'));
  assert.match(ruolo, /### Un lavoro sopra il tetto si divide prima di partire.*1\.000 righe o 15 file.*non parte intero.*`feedback ".*attesa <pezzo dopo> <pezzo prima>.*archivia <N> <ultimo>/);
  assert.match(ruolo, /i lavori divisi, ognuno con in quanti pezzi/);
  assert.match(ruolo, /`maxContextTokens`.*450 mila/);
  const spec = piatto(leggi('docs', 'SPEC-MANUTENTORE.md'));
  assert.match(spec, /\*\*dividere\*\* prima che parta un lavoro fidato/);
  assert.match(spec, /i lavori divisi con in quanti pezzi/);
});
