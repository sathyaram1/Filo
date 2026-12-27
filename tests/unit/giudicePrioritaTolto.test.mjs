// Il giudice di priorità non c'è più (#3431): la 3 di un'emergenza la dice `judgeDesign`. Un nome rimasto qui sarebbe uno
// slot che il server non chiama. La gemella del server è functions/test/giudice-priorita-tolto-3431.test.js.
// Le prove dei giri (tests/verifica/) restano fuori: lo nominano per controllare che non compaia (#3982).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const VIETATO = /judge[-_]?Priority|priority[-_]?Judge|giudice (di|della) priorità/i;
const QUI = 'tests/unit/giudicePrioritaTolto.test.mjs';
const TESTO = /\.(js|mjs|cjs|html|css|json|md|txt|rules|yml|yaml)$/;

test('nessun file dell’app nomina il giudice di priorità', () => {
  const file = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\0').filter((f) => TESTO.test(f) && f !== QUI && !f.startsWith('tests/verifica/'));
  assert.ok(file.length > 500, 'l’elenco dei file non è arrivato: la sentinella non guarderebbe niente');
  const trovati = file.filter((f) => { try { return VIETATO.test(readFileSync(join(ROOT, f), 'utf8')); } catch (_) { return false; } });
  assert.deepEqual(trovati, [], 'lo slot e il giudice sono tolti: qui va judgeDesign, o niente');
});
