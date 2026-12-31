// #3248: una prova che uccide per nome o per gruppo fuori dal suo albero può fermare finish:check o la sessione che la
// lancia, e la morte resta senza causa. Nessuna prova degli unit o degli spec, né chi le lancia, lo fa.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { uccisioniFuoriAlbero } from '../../scripts/lib/uccisioni-fuori-albero.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
// Chi lancia le prove e ciò che apre per loro: girano nello stesso albero di finish:check.
const LANCIATORI = ['scripts/run-unit-tests.mjs', 'scripts/lib/schermo-virtuale.mjs', 'scripts/lancia-electron.mjs', 'scripts/finish-local.mjs'];
const QUESTO = 'tests/unit/proveNonUccidonoFuori.test.mjs';
// File in cui i comandi sono dati da giudicare, mai eseguiti: col motivo.
const SOLO_DATI = new Map([['tests/unit/cmdClassify.test.mjs', 'classifica righe di comando come testo, non le lancia']]);

function fileDelleProve() {
  const tracciati = execFileSync('git', ['ls-files', '-z', 'tests'], { cwd: REPO, encoding: 'utf8' }).split('\0').filter(Boolean);
  // Le prove di un giro si cancellano a verdetto dato (CLAUDE.md § Verifica): non le guarda la suite.
  return [...tracciati.filter((f) => /\.(mjs|cjs|js|sh|ps1|cmd|bat)$/.test(f) && !f.startsWith('tests/verifica/') && f !== QUESTO && !SOLO_DATI.has(f)), ...LANCIATORI];
}

test('nessuna prova né chi le lancia uccide per nome, il proprio gruppo, tutti, il genitore o un gruppo non suo', () => {
  const trovate = [];
  for (const f of fileDelleProve()) {
    let testo = '';
    try { testo = readFileSync(join(REPO, f), 'utf8'); } catch (_) { continue; }
    for (const u of uccisioniFuoriAlbero(testo)) trovate.push(`${f}:${u.riga}: ${u.perche}`);
  }
  assert.deepEqual(trovate, [], `Uccisioni fuori dall'albero della prova: ferma i processi che hai lanciato tu, per pid o per il gruppo di un figlio lanciato con detached.\n${trovate.join('\n')}`);
});

test('la regola riconosce ogni forma, e lascia passare le uccisioni dentro il proprio albero', () => {
  const vietate = [
    "execSync('pkill -f electron')",
    "spawnSync('killall', ['node'])",
    "spawnSync('taskkill', ['/IM', 'electron.exe', '/F'])",
    'Stop-Process -Name electron -Force',
    'pgrep -f playwright | xargs kill -9',
    'kill -9 $(pgrep Xvfb)',
    'process.kill(0, "SIGTERM")',
    'process.kill(-1, "SIGKILL")',
    'process.kill(-process.pid)',
    'process.kill(process.ppid, "SIGINT")',
    "execSync('kill -- -1')",
    "execSync('kill -TERM 0')",
    'process.kill(-figlio.pid, "SIGKILL")',
    "execSync('kill -9 -4321')",
    'execSync(`kill -9 -${figlio.pid}`)',
    "execSync('kill -9 -' + figlio.pid)",
    'kill -s KILL -4321',
    'kill -- -"$PID"',
    'kill -TERM "-$PID"',
    "spawnSync('kill', ['-9', '-1'])",
    "spawnSync('kill', ['-TERM', '0'])",
    "spawnSync('/bin/kill', ['-9', `-${figlio.pid}`])",
    "spawnSync('kill', ['-9', '--', '-' + figlio.pid])",
    "spawnSync('kill', ['-s', 'KILL', String(-figlio.pid)])",
    'kill -9 -$$',
    'kill -9 $PPID',
    "spawnSync('kill', ['-9', String(process.ppid)])",
  ];
  for (const v of vietate) assert.equal(uccisioniFuoriAlbero(v).length, 1, v);

  const permesse = [
    "const f = spawn(cmd, [], { detached: true });\nprocess.kill(-f.pid, 'SIGKILL');",
    "const pid = app.process().pid;\nprocess.kill(-pid, 'SIGKILL');",
    "process.kill(figlio.pid, 'SIGKILL'); figlio.kill('SIGTERM');",
    "spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'])",
    "for (const cmd of ['kill 1234', 'taskkill /pid 1']) {}",
    "'#!/bin/sh\\nkill -9 \"$2\" 2>/dev/null\\nexit 0\\n'",
    'process.kill(pid, 0)',
    "const f = spawn(cmd, [], { detached: true });\nexecSync(`kill -9 -${f.pid}`);",
    "const f = spawn(cmd, [], { detached: true });\nspawnSync('kill', ['-9', `-${f.pid}`]);",
    "spawnSync('kill', ['-9', String(figlio.pid)])",
    "spawnSync('kill', ['-0', '4321'])",
    'kill -15 4321',
    'kill -s TERM 4321',
    'kill -9 "$PID"',
  ];
  for (const p of permesse) assert.deepEqual(uccisioniFuoriAlbero(p), [], p);
});
