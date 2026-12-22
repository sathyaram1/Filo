// La sentinella dei tubi nei workflow, fatta girare com'è su una cartella con un workflow solo: deve essere rossa per ogni
// forma normale di un tubo verso un comando che smette presto, e verde per i comandi che leggono tutto.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');

function esito(comando) {
  const dir = cartellaTemporanea('filo-sentinella-');
  try {
    mkdirSync(join(dir, 'tests', 'unit'), { recursive: true });
    mkdirSync(join(dir, '.github', 'workflows'), { recursive: true });
    cpSync(join(ROOT, 'tests', 'helpers'), join(dir, 'tests', 'helpers'), { recursive: true });
    cpSync(join(ROOT, 'tests', 'unit', 'tuboCheSmettePresto.test.mjs'), join(dir, 'tests', 'unit', 'tuboCheSmettePresto.test.mjs'));
    const righe = comando.split('\n').map((r) => `          ${r}`).join('\n');
    writeFileSync(join(dir, '.github', 'workflows', 'prova.yml'),
      `jobs:\n  a:\n    steps:\n      - name: Passo\n        shell: bash\n        run: |\n${righe}\n          echo fatto\n`);
    // Senza NODE_TEST_CONTEXT, o node crede di essere un figlio di un'altra corsa.
    const { NODE_TEST_CONTEXT, NODE_OPTIONS, ...env } = process.env;
    const r = spawnSync(process.execPath, ['--test', join(dir, 'tests', 'unit', 'tuboCheSmettePresto.test.mjs')], { encoding: 'utf8', cwd: dir, env });
    return r.status === 0 ? 'verde' : 'rossa';
  } finally {
    togliCartella(dir);
  }
}

const VIETATI = {
  'un tubo su una riga (controllo)': 'cat f | head -5',
  'a capo dopo il tubo con la barra rovesciata': 'cat f | \\\n  head -5',
  'in un if': 'if cat f | { grep -q x; }; then echo y; fi',
  'in un gruppo': 'cat f | { head -5; }',
  'ciclo che esce al primo': 'cat f | while read -r x; do echo "$x"; break; done',
  'awk su più righe': "cat f | awk '\n  NR > 40 { exit }\n  { print }'",
};
for (const [nome, comando] of Object.entries(VIETATI)) {
  test(`r1 la sentinella è rossa: ${nome}`, () => { expect(esito(comando)).toBe('rossa'); });
}

const LECITI = {
  'awk che legge tutto, poi un exit della shell': "cat f | awk '{ print $1 }' || exit 1",
  'grep che conta, poi una ricerca su file': 'cat f | grep -c a; grep -q b g',
};
for (const [nome, comando] of Object.entries(LECITI)) {
  test(`r1 la sentinella resta verde: ${nome}`, () => { expect(esito(comando)).toBe('verde'); });
}
