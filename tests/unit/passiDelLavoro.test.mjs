// Una condizione o un valore che legge `steps.<id>` deve trovare quel passo nel suo stesso lavoro: su GitHub un passo
// che non c'è vale vuoto, e il passo che lo chiede viene saltato senza errore (#1139.1, quattro passi della
// pubblicazione spenti spostando un controllo in un altro lavoro). Vale per le automazioni attive e per quelle in attesa.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ATTIVI, IN_ATTESA, nomiYaml } from '../helpers/workflowInVigore.mjs';

/** `[{ lavoro, passo, manca }]` per ogni `steps.<id>` che nel suo lavoro non ha un passo con quell'id. */
export function passiOrfani(testo) {
  const righe = testo.replace(/\r\n/g, '\n').split('\n');
  const da = righe.findIndex((r) => /^jobs:\s*$/.test(r));
  if (da < 0) return [];
  const lavori = [];
  for (const r of righe.slice(da + 1)) {
    const m = r.match(/^ {2}([A-Za-z_][\w-]*):\s*$/);
    if (m) lavori.push({ nome: m[1], righe: [] });
    else if (/^\S/.test(r)) break;
    else if (lavori.length) lavori.at(-1).righe.push(r);
  }
  const orfani = [];
  for (const { nome, righe: corpo } of lavori) {
    const pezzi = corpo.filter((r) => !/^\s*#/.test(r)).join('\n').split(/\n(?= {6}- )/);
    const ids = new Set(pezzi.map((p) => p.match(/^ {6}- id:\s*(\S+)|^ {8}id:\s*(\S+)/m)).filter(Boolean).map((m) => m[1] || m[2]));
    for (const p of pezzi) {
      const passo = (p.match(/^ {6}- name:\s*(.+)$|^ {8}name:\s*(.+)$/m) || []).slice(1).find(Boolean) || '(intestazione del lavoro)';
      for (const m of p.matchAll(/\bsteps\.([A-Za-z_][\w-]*)/g)) {
        if (!ids.has(m[1])) orfani.push({ lavoro: nome, passo: passo.trim(), manca: m[1] });
      }
    }
  }
  return orfani;
}

const COPIE = [...nomiYaml(ATTIVI).map((n) => join(ATTIVI, n)), ...nomiYaml(IN_ATTESA).map((n) => join(IN_ATTESA, n))];

for (const percorso of COPIE) {
  test(`${percorso.split(/[\\/]/).slice(-3).join('/')}: ogni passo legge solo esiti di passi del suo lavoro`, () => {
    const orfani = passiOrfani(readFileSync(percorso, 'utf8')).map((o) => `${o.lavoro} · «${o.passo}» legge steps.${o.manca}`);
    assert.deepEqual(orfani, [], 'questi passi verrebbero saltati a ogni corsa, senza errore');
  });
}

test('la regola vede il passo rimasto legato a un controllo spostato in un altro lavoro', () => {
  const wf = [
    'on: workflow_dispatch', 'jobs:',
    '  prove:', '    runs-on: ubuntu-latest', '    outputs:', '      nuovo: ${{ steps.check.outputs.nuovo }}', '    steps:',
    '      - name: Nuovo?', '        id: check', '        run: echo nuovo=true >> "$GITHUB_OUTPUT"',
    '  pubblica:', '    needs: prove', '    runs-on: ubuntu-latest', '    steps:',
    '      - id: bump', '        run: echo',
    '      - name: Controlla', "        if: steps.check.outputs.nuovo == 'true'", '        run: echo',
    '      - name: Usa il numero', '        env:', '          V: ${{ steps.bump.outputs.v }}', '        run: echo',
    '',
  ].join('\n');
  assert.deepEqual(passiOrfani(wf), [{ lavoro: 'pubblica', passo: 'Controlla', manca: 'check' }]);
});
