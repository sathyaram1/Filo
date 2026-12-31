// Una condizione o un valore che legge `steps.<id>` deve trovare quel passo nel suo stesso lavoro: su GitHub un passo
// che non c'è vale vuoto, e chi lo chiede viene saltato senza errore. È successo a quattro controlli della
// pubblicazione, protezioni dell'eseguibile comprese, spostando un passo in un altro lavoro (#1139.1).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKFLOWS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '.github', 'workflows');

/** `lavoro · «passo» legge steps.<id>` per ogni `steps.<id>` che nel suo lavoro non ha un passo con quell'id. */
function passiOrfani(testo) {
  const righe = testo.split(/\r?\n/);
  const lavori = [];
  for (const r of righe.slice(righe.findIndex((x) => /^jobs:\s*$/.test(x)) + 1)) {
    const m = r.match(/^ {2}([A-Za-z_][\w-]*):\s*$/);
    if (m) lavori.push({ nome: m[1], righe: [] });
    else if (lavori.length && !/^\s*#/.test(r)) lavori.at(-1).righe.push(r);
  }
  const orfani = [];
  for (const { nome, righe: corpo } of lavori) {
    const pezzi = corpo.join('\n').split(/\n(?= {6}- )/);
    const ids = new Set(pezzi.map((p) => (p.match(/^(?: {6}- | {8})id:\s*(\S+)/m) || [])[1]));
    for (const p of pezzi) {
      const passo = (p.match(/^(?: {6}- | {8})name:\s*(.+)$/m) || [])[1] || '(intestazione del lavoro)';
      for (const m of p.matchAll(/\bsteps\.([A-Za-z_][\w-]*)/g)) {
        if (!ids.has(m[1])) orfani.push(`${nome} · «${passo.trim()}» legge steps.${m[1]}`);
      }
    }
  }
  return orfani;
}

for (const nome of readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f))) {
  test(`${nome}: ogni passo legge solo esiti di passi del suo lavoro`, () => {
    assert.deepEqual(passiOrfani(readFileSync(join(WORKFLOWS, nome), 'utf8')), [], 'questi passi verrebbero saltati a ogni corsa, senza errore');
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
  assert.deepEqual(passiOrfani(wf), ['pubblica · «Controlla» legge steps.check']);
});
