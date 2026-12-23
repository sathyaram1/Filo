// Verifica #3577, giro 2, rilievo 1: PowerShell si mangia i due trattini, npm si prende `--da` e al comando arriva il solo
// file. La chiave che si voleva rimettere non torna su GitHub. Si lancia npm come arriva da lì; GitHub e gh sono finti.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { creaFirma, leggiFirma } from '../../../scripts/lib/android-firma.mjs';

const ROOT = resolve(process.cwd());

test.skip(process.platform === 'win32', 'il gh finto è uno script di shell');

for (const [nome, argomenti] of [
  ['coi due trattini, come arriva da bash', ['--', '--da']],
  ['senza, come arriva da PowerShell', ['--da']],
]) {
  test(`r1 rimettere la chiave da una copia: ${nome}`, () => {
    const casa = cartellaTemporanea('filo-3577-da-');
    try {
      const chiave = creaFirma({ bit: 2048 });
      const copia = join(casa, 'filo-android-chiave.pem');
      writeFileSync(copia, chiave);
      const bin = join(casa, 'bin');
      mkdirSync(bin);
      const segreto = join(casa, 'segreto.txt');
      writeFileSync(join(bin, 'gh'), `#!/bin/sh\ncase "$1 $2" in\n  "secret list") echo '[]';;\n  "secret set") cat > "${segreto}";;\nesac\n`);
      chmodSync(join(bin, 'gh'), 0o755);
      const scheda = JSON.stringify({ versione: 5, file: 'Filo-5.apk', sha256: 'c'.repeat(64), firma: leggiFirma(chiave).impronta });
      const release = JSON.stringify({ id: 1, assets: [{ id: 1, name: 'filo-android.json', state: 'uploaded', url: 'https://api.github.com/a/1' }] });
      const finto = join(casa, 'github.mjs');
      writeFileSync(finto, `globalThis.fetch = async (u) => new Response(String(u).endsWith('/a/1') ? ${JSON.stringify(scheda)} : ${JSON.stringify(release)});\n`);
      const r = spawnSync('npm', ['run', 'android:chiave', ...argomenti, copia], {
        cwd: ROOT, encoding: 'utf8', env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, NODE_OPTIONS: `--import ${pathToFileURL(finto)}` },
      });
      // Un confronto secco: un testo diverso stamperebbe la chiave nel registro.
      expect(existsSync(segreto) && readFileSync(segreto, 'utf8') === chiave, `la chiave non è tornata su GitHub:\n${r.stdout}${r.stderr}`).toBe(true);
    } finally { rmSync(casa, { recursive: true, force: true }); }
  });
}
