// Due sentinelle che leggevano tutto manage.js devono fermare la stessa rottura in QUALUNQUE pezzo nato dalla divisione.
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test, expect } from '@playwright/test';

const ROOT = resolve('.');
const PEZZO = 'src/pages/manage/manageMittente.js';

function esito(prova, rottura) {
  const dir = mkdtempSync(join(tmpdir(), 'filo-3522-'));
  try {
    for (const d of ['src', 'scripts', 'tests/unit', 'package.json']) cpSync(join(ROOT, d), join(dir, d), { recursive: true });
    mkdirSync(join(dir, 'tests'), { recursive: true });
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'junction');
    if (rottura) appendFileSync(join(dir, PEZZO), `\n${rottura}\n`);
    return spawnSync('node', ['--test', `tests/unit/${prova}.test.mjs`], { cwd: dir, encoding: 'utf8' }).status;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

for (const [prova, rottura] of [
  ['strumentiOwner', "const finta = (fb) => { fb.fiduciaDa = { by: 'owner', at: 1 }; };"],
  ['confermaSulPosto', "const finta = (btn) => { btn.textContent = 'Confermi?'; };"],
]) {
  test(`r1: ${prova} diventa rossa se la regola si rompe in un pezzo di Gestione`, () => {
    expect(esito(prova, ''), 'senza rottura è verde').toBe(0);
    expect(esito(prova, rottura), 'con la rottura è rossa').not.toBe(0);
  });
}
