// Il compito di verify-local start sta anche in un file del repo, da dare a chi verifica (#3293): letto con Read non
// sporca il biglietto della sessione, come invece gli appunti della sessione fuori dal repo.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { avviaConfigRoutinesFinto } from '../helpers/server-finto.mjs';
import * as L from '../../scripts/lib/letture-esterne.mjs';

const VERIFY = resolve(fileURLToPath(import.meta.url), '..', '..', '..', 'scripts', 'verify-local.mjs');
const FINTO = await avviaConfigRoutinesFinto({ FINTO_CAPS: JSON.stringify({ cap3: 5, cap2: 5, cap1: 2 }) });
process.on('exit', () => FINTO.kill());

const g = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function repoDiProva() {
  const base = cartellaTemporanea('filo-verify-compito-');
  const work = resolve(base, 'Filo');
  mkdirSync(work);
  g(work, ['init', '-q', '--initial-branch=main']);
  g(work, ['config', 'user.email', 't@t']);
  g(work, ['config', 'user.name', 't']);
  writeFileSync(resolve(work, '.gitignore'), '.claude/\n', 'utf8');
  writeFileSync(resolve(work, 'base.txt'), 'base\n', 'utf8');
  g(work, ['add', '-A']);
  g(work, ['commit', '-q', '-m', 'base']);
  g(work, ['checkout', '-q', '-b', 'claude/prova']);
  return { base, work };
}

const start = (work, ...args) => spawnSync(process.execPath, [VERIFY, 'start', ...args], {
  env: { ...process.env, FILO_REPO_ROOT: work, FILO_ROUTINE_CONFIG_URL: FINTO.url, FILO_ADMIN_ID_TOKEN: 'finto-id-token' },
  encoding: 'utf8',
});

test('start scrive il compito che stampa in un file del repo, ne dice il percorso, e leggerlo non sporca', () => {
  const { base, work } = repoDiProva();
  try {
    const r = start(work, 'la richiesta vera dell’owner');
    assert.equal(r.status, 0, r.stderr);
    const file = resolve(work, '.claude', 'verify-local-compito.md');
    assert.ok(existsSync(file), r.stderr);
    const scritto = readFileSync(file, 'utf8');
    // Prima del compito start può stampare l'esito del riallineamento: quello non va a chi verifica.
    assert.ok(String(r.stdout).trim().endsWith(scritto.trim()), 'il file è il compito stampato, intero');
    assert.match(scritto, /^Sei la VERIFICA/);
    assert.match(scritto, /la richiesta vera dell’owner/);
    assert.ok(String(r.stderr).includes(file), 'start dice dove sta il file');
    // Il verificatore che lo legge con Read resta pulito, dalla cartella del repo.
    const ctx = L.contestoLettura({ cwd: work, env: {} });
    assert.equal(L.motivoLettura({ tool_name: 'Read', tool_input: { file_path: file } }, ctx), '');
    // Il file non finisce nel ramo.
    assert.equal(g(work, ['status', '--porcelain']), '');
  } finally { togliCartella(base); }
});

test('un nuovo start riscrive il compito: chi verifica dopo non legge quello del giro prima', () => {
  const { base, work } = repoDiProva();
  try {
    const file = resolve(work, '.claude', 'verify-local-compito.md');
    mkdirSync(resolve(work, '.claude'), { recursive: true });
    writeFileSync(file, 'compito di un giro vecchio\n', 'utf8');
    const r = start(work, 'richiesta del giro nuovo');
    assert.equal(r.status, 0, r.stderr);
    const scritto = readFileSync(file, 'utf8');
    assert.doesNotMatch(scritto, /giro vecchio/);
    assert.match(scritto, /richiesta del giro nuovo/);
  } finally { togliCartella(base); }
});
