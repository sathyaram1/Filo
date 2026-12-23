// Verifica #2684, giro 1, rilievo 1: un file di prova che non si carica (import rotto, uscita di colpo) è un rosso col
// nome del file, che node scrive con le barre del sistema. Rosso su Linux e su Windows, non va firmato [Windows].
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { rossiDa } from '../../../scripts/lib/unit-sulla-fusione.mjs';
import { unisciParti } from '../../../scripts/unit-fusione-azione.mjs';

const ROOT = resolve(process.cwd());
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);

test('r1 un file che non si carica né su Linux né su Windows esce una volta sola, senza firma', () => {
  const dir = cartellaTemporanea('filo-2684-');
  try {
    mkdirSync(join(dir, 'tests', 'unit'), { recursive: true });
    writeFileSync(join(dir, 'tests', 'unit', 'rotto.test.mjs'), "import { nonCePiu } from 'node:fs';\nnonCePiu();\n", 'utf8');
    const p = spawnSync(process.execPath, ['--test', `--test-reporter=${join(ROOT, 'scripts', 'lib', 'riepilogo-unit.mjs')}`, 'tests/unit/rotto.test.mjs'], {
      cwd: dir, encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT')),
    });
    const righe = p.stdout.split('\n').filter((r) => r.startsWith('{')).map((r) => JSON.parse(r));
    expect(righe).toHaveLength(1);
    // La stessa riga come la scrive node su Windows: `join` di quel sistema mette le barre rovesciate anche nel nome.
    const comeWindows = righe.map((r) => ({ ...r, nome: 'tests\\unit\\rotto.test.mjs', file: 'D:\\a\\_temp\\filo-fusione-abc123\\fusione\\tests\\unit\\rotto.test.mjs' }));
    const parte = (nome, rossi) => ({ nome, risultato: 'success', campo: JSON.stringify({ ramo: A, main: B, mainSha: B, esito: 'rosso_sulla_fusione', rossi, ...(nome === 'linux' ? { rossiQui: rossi } : {}) }) });
    const esito = unisciParti({ ramo: A, main: B, parti: [parte('linux', rossiDa(righe, dir)), parte('windows', rossiDa(comeWindows, 'D:\\a\\_temp\\filo-fusione-abc123\\fusione'))] });
    expect(esito.rossi.filter((r) => r.includes('[Windows]')), esito.rossi.join('\n')).toEqual([]);
    expect(esito.rossi).toHaveLength(1);
  } finally {
    togliCartella(dir);
  }
});
