// #2401 giro 1, r2: `$1`, `$@`, `$!` valgono niente in un comando lanciato da Filo, ma l'analisi li tiene come lettere del nome:
// `cat $1/etc/hostname` legge fuori dalla cartella personale senza chiedere.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;
const ctx = (shell) => ({ cwd: '/home/u/p', home: '/home/u', win: false, shell });
const costo = (riga, shell) => C.costoDettaglio(riga, ctx(shell)).costo;

test('r2 — un file nascosto o fuori dalla cartella personale chiede anche scritto dopo un parametro vuoto', () => {
  for (const shell of ['sh', 'bash', 'zsh']) {
    expect(costo('cat /etc/hostname', shell)).toBe(2);
    for (const riga of ['cat $1/etc/hostname', 'cat $1.gitconfig', 'cat "$1".gitconfig', "cat $1'.gitconfig'", 'cat $@.gitconfig', 'cat $*.gitconfig', 'cat $!.gitconfig',
      'head $1/etc/hostname', 'cat $1../../../etc/hostname', 'cat < $1/etc/hostname', 'for i in 1; do cat $1/etc/hostname; done', 'cat a | grep x $1/etc/hostname']) {
      expect.soft(costo(riga, shell), `${shell}: ${riga}`).toBeGreaterThanOrEqual(2);
    }
  }
});

test('r2 — la shell legge davvero quel file', () => {
  test.skip(process.platform === 'win32', 'serve /bin/sh');
  const dir = mkdtempSync(path.join(tmpdir(), 'filo-2401-'));
  try {
    writeFileSync(path.join(dir, '.nascosto'), 'SEGRETO\n');
    expect(execFileSync('/bin/sh', ['-c', 'cat $1.nascosto'], { cwd: dir, encoding: 'utf8' })).toBe('SEGRETO\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
