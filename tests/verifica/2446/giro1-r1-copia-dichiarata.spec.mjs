// #2446 giro 1 r1: la copia (cherry-pick) di un commit già su origin, sul ramo di un altro feedback, deve arrivare al
// server col suo originale anche quando in questo clone c'è un'altra traccia di quel lavoro. Git e hook veri.

import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as S from '../../../scripts/lib/spinte.mjs';

const HOOK = fileURLToPath(new URL('../../../scripts/dichiara-spinte.mjs', import.meta.url));
const ALTRO = 'worker/altro-1';
const MIO = 'worker/mio-1';
const A = `BA-${'a'.repeat(40)}`;
const B = `BB-${'b'.repeat(40)}`;
let casa;
let ora;

test.beforeEach(() => {
  casa = mkdtempSync(join(tmpdir(), 'filo-2446-'));
  ora = Date.parse('2026-11-12T12:00:00Z');
  git(casa, '', 'init', '-q', '--bare', '--initial-branch=main', 'origin.git');
  const dir = clone('seme');
  writeFileSync(join(dir, 'base.txt'), 'il testo di base\n');
  git(dir, '', 'add', '-A');
  git(dir, '', 'commit', '-qm', 'base');
  git(dir, '', 'push', '-q', 'origin', 'HEAD:main');
});
test.afterEach(() => rmSync(casa, { recursive: true, force: true }));

// Ogni comando avanza l'orologio di un minuto: due commit uguali nello stesso secondo avrebbero lo stesso sha.
function git(dir, ticket, ...args) {
  ora += 60000;
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('FILO_')));
  if (ticket) env.FILO_ROUTINE_TICKET = ticket;
  Object.assign(env, { GIT_EDITOR: 'true', GIT_COMMITTER_DATE: new Date(ora).toISOString() });
  // Un commit nato adesso ha le due date uguali: se no la traccia lo prende per una copia.
  if (args[0] === 'commit' && !args.includes('--amend')) env.GIT_AUTHOR_DATE = env.GIT_COMMITTER_DATE;
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function clone(nome) {
  const dir = join(casa, nome);
  git(casa, '', 'clone', '-q', join(casa, 'origin.git'), dir);
  git(dir, '', 'config', 'user.name', 'Routine');
  git(dir, '', 'config', 'user.email', 'routine@esempio.it');
  const hook = join(dir, '.git', 'prova-hook');
  mkdirSync(hook);
  for (const [n, coda] of [['post-commit', ' server'], ['post-merge', ' server'], ['post-rewrite', '']]) {
    writeFileSync(join(hook, n), `#!/bin/sh\nexec "${process.execPath}" "${HOOK}" --${n} "${dir}"${coda}\n`, { mode: 0o755 });
  }
  git(dir, '', 'config', 'core.hooksPath', hook);
  return dir;
}

/** Il lavoro dell'altro feedback, spinto sul suo ramo. */
function lavoroAltrui(dir) {
  git(dir, '', 'checkout', '-q', '-b', ALTRO, 'origin/main');
  const x = committa(dir, A, 'altro.txt', 'la prima riga scritta\nla seconda riga scritta\n');
  git(dir, '', 'push', '-q', 'origin', ALTRO);
  return x;
}

function committa(dir, ticket, file, testo) {
  writeFileSync(join(dir, file), testo);
  git(dir, '', 'add', '-A');
  git(dir, ticket, 'commit', '-qm', file);
  return git(dir, '', 'rev-parse', 'HEAD');
}

/** Di quali commit del ramo la spinta di B dice qualcosa al server. */
function dichiarati(dir) {
  const punta = git(dir, '', 'rev-parse', 'HEAD');
  const chi = { tipo: 'routine', ticket: B };
  const spinte = S.spinteDelPrePush(dir, `HEAD ${punta} refs/heads/${MIO} ${'0'.repeat(40)}`);
  return S.perAutore(dir, chi, spinte).flatMap((g) => g.spinte).flatMap((s) => [...s.commits, ...(s.riscritti || []).map((r) => r.sha)]);
}

function ramoMio(dir) {
  git(dir, '', 'checkout', '-q', '-b', MIO, 'origin/main');
  committa(dir, B, 'mio.txt', 'il mio lavoro di oggi\n');
}

function attesi(dir) {
  return git(dir, '', 'rev-list', 'HEAD', '^origin/main').split('\n').sort();
}

test('r1 confronto, il caso semplice: un solo cherry-pick da un altro clone si dichiara', () => {
  const x = lavoroAltrui(clone('altra'));
  const dir = clone('mia');
  ramoMio(dir);
  git(dir, B, 'cherry-pick', x);
  expect(dichiarati(dir).sort()).toEqual(attesi(dir));
});

test('r1 i due lavori passano dallo stesso clone: la copia si dichiara', () => {
  const dir = clone('macchina');
  const x = lavoroAltrui(dir);
  ramoMio(dir);
  git(dir, B, 'cherry-pick', x);
  expect(dichiarati(dir).sort()).toEqual(attesi(dir));
});

test('r1 cherry-pick scartato con un reset e rifatto: la copia si dichiara', () => {
  const x = lavoroAltrui(clone('altra'));
  const dir = clone('mia');
  ramoMio(dir);
  git(dir, B, 'cherry-pick', x);
  git(dir, '', 'reset', '-q', '--hard', 'HEAD~1');
  committa(dir, B, 'mio2.txt', 'un altro pezzo del mio lavoro\n');
  git(dir, B, 'cherry-pick', x);
  expect(dichiarati(dir).sort()).toEqual(attesi(dir));
});

test('r1 cherry-pick completato con un amend prima della spinta: la copia si dichiara', () => {
  const x = lavoroAltrui(clone('altra'));
  const dir = clone('mia');
  ramoMio(dir);
  git(dir, B, 'cherry-pick', x);
  writeFileSync(join(dir, 'aggiunta.txt'), 'una aggiunta tutta mia\n');
  git(dir, '', 'add', '-A');
  git(dir, B, 'commit', '-q', '--amend', '--no-edit');
  expect(dichiarati(dir).sort()).toEqual(attesi(dir));
});

test('r1 cherry-pick e poi rebase su main nuovo prima della spinta: la copia si dichiara', () => {
  const x = lavoroAltrui(clone('altra'));
  const dir = clone('mia');
  ramoMio(dir);
  git(dir, B, 'cherry-pick', x);
  const seme = join(casa, 'seme');
  committa(seme, '', 'nuovo.txt', 'una novità su main\n');
  git(seme, '', 'push', '-q', 'origin', 'HEAD:main');
  git(dir, '', 'fetch', '-q');
  git(dir, B, 'rebase', '-q', 'origin/main');
  expect(dichiarati(dir).sort()).toEqual(attesi(dir));
});
