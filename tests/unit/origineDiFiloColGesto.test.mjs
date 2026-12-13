// #814.12 — ogni porta con cui Filo apre una pagina dice se l'ha chiesta un clic o un tasto vero dell'utente: senza,
// la pagina di ringraziamento che fa partire il programma prende «Scaricamento partito da solo». La regola sta in
// _sbInizioNavigazione (src/main/tabs/tabSafebrowse.js); qui si controlla che nessuna porta la taccia.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main');

function sorgenti(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...sorgenti(p));
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

test('ogni origine «aperta da Filo» o «scritta a mano» dice il gesto', () => {
  const senza = [];
  let viste = 0;
  for (const f of sorgenti(RADICE)) {
    const righe = fs.readFileSync(f, 'utf8').split('\n');
    righe.forEach((riga, i) => {
      if (!/origine/i.test(riga) || /^\s*\/\//.test(riga)) return;
      for (const m of riga.matchAll(/\{\s*tipo:\s*'(filo|scritto)'[^{}]*\}/g)) {
        viste += 1;
        if (!/\bgesto\b/.test(m[0])) senza.push(`${path.relative(RADICE, f)}:${i + 1} ${m[0]}`);
      }
    });
  }
  assert.ok(viste >= 15, `porte trovate: ${viste}`);
  assert.deepEqual(senza, []);
});
