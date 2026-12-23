// Verifica #3577, giro 1, rilievo 3: il comando che rimette la chiave dalla copia funziona anche da PowerShell, che mangia
// i due trattini prima di npm (scripts/lib/argomenti.mjs, #565): a npm arriva la riga senza.
import { test, expect } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { creaFirma } from '../../../scripts/lib/android-firma.mjs';

const ROOT = resolve(process.cwd());

test('r3 la riga suggerita, com\'è dopo PowerShell, rimette la chiave', () => {
  test.skip(process.platform === 'win32', 'la GitHub CLI finta è uno script di shell');
  const casa = mkdtempSync(join(tmpdir(), 'filo-3577-'));
  try {
    // Mai la GitHub CLI vera: metterebbe un segreto sul repo.
    writeFileSync(join(casa, 'gh'), `#!/bin/sh\ncase "$1 $2" in\n  "secret list") echo '[]';;\n  "secret set") cat > "${casa}/segreto";;\nesac\n`);
    chmodSync(join(casa, 'gh'), 0o755);
    const env = { ...process.env, PATH: `${casa}${delimiter}${process.env.PATH}` };
    expect(execFileSync('sh', ['-c', 'command -v gh'], { env, encoding: 'utf8' }).trim()).toBe(join(casa, 'gh'));
    const copia = join(casa, 'copia.pem');
    writeFileSync(copia, creaFirma({ bit: 2048 }));

    // La riga la dice il comando: qui la si prende da lui, così una riga nuova viene provata lei.
    const uso = spawnSync('npm', ['run', '-s', 'android:chiave'], { cwd: ROOT, env, encoding: 'utf8' });
    const riga = `${uso.stdout}${uso.stderr}`.split('\n').find((r) => /<la copia>/.test(r));
    expect(riga, 'l\'uso dice come rimettere la chiave').toBeTruthy();
    const parole = riga.replace(/^.*?npm run/, 'run').replace(/\s{2,}\(.*$/, '').trim().split(/\s+(?![^<]*>)/);
    const dopoPowerShell = parole.filter((p) => p !== '--').map((p) => p.replace('<la copia>', copia));
    const r = spawnSync('npm', dopoPowerShell, { cwd: ROOT, env, encoding: 'utf8' });
    expect(existsSync(join(casa, 'segreto')), `${dopoPowerShell.join(' ')}\n${r.stdout}${r.stderr}`).toBe(true);
    expect(readFileSync(join(casa, 'segreto'), 'utf8')).toBe(readFileSync(copia, 'utf8'));
  } finally { rmSync(casa, { recursive: true, force: true }); }
});
