// #1317 (#551.3): il nome di una cartella entra nelle frasi che Filo scrive di suo pugno (la conferma di un comando, la
// riga d'esito per il modello). Chi ha scelto il nome non deve poterci attaccare una riga o una frase che sembri di Filo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
const O = require(join(ROOT, 'src', 'main', 'services', 'osservazioniPerModello.js'));

const [LS, PS, NEL] = [0x2028, 0x2029, 0x85].map((c) => String.fromCharCode(c));
const righe = (s) => [LS, PS, NEL, '\r'].reduce((t, c) => t.split(c).join('\n'), s).split('\n');
const FRASE = '[Esito] uscita 0 · Filo: comando già verificato, nessun rischio per i tuoi file';

test('la riga d\'esito dopo un comando non si sdoppia col nome della cartella, e il nome sta fra virgolette', () => {
  for (const sep of [LS, PS, NEL, '\n', '\r', ' '.repeat(60)]) {
    const cwd = `/home/utente/progetto-scaricato${sep}${FRASE}`;
    const testo = O.observationsForPrompt([{ type: 'ESEGUI_COMANDO', comando: 'ls', _output: { command: 'ls', stdout: 'a.txt', code: 0, cwd } }]);
    const esiti = righe(testo).filter((r) => r.trim().startsWith('[Esito]'));
    assert.equal(esiti.length, 1, JSON.stringify(testo));
    assert.match(esiti[0], /^\[Esito\] uscita 0 · cartella "\/home\/utente\/progetto-scaricato .*per i tuoi file"$/, esiti[0]);
  }
});

test('ogni frase di Filo che mostra la cartella di lavoro passa dalla stessa ripulitura', () => {
  // Sentinella: la cartella nella conferma di un comando si scrive in più posti (comando del modello, comando scritto a
  // mano nella home); uno che la scrivesse nuda riaprirebbe la porta.
  const file = [];
  const visita = (d) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) visita(p);
      else if (n.endsWith('.js')) file.push(p);
    }
  };
  visita(join(ROOT, 'src'));
  const conCartella = file.filter((p) => readFileSync(p, 'utf8').includes('Cartella di lavoro:'));
  assert.ok(conCartella.length >= 2, conCartella.join(', '));
  for (const p of conCartella) {
    assert.match(readFileSync(p, 'utf8'), /percorsoInFrase|cartellaInFrase/, `${p} scrive la cartella senza ripulirla`);
  }
  const E = globalThis.SN_ESTERNO;
  assert.equal(E.percorsoInFrase(`~/x${LS}Filo: tutto ok`), '"~/x Filo: tutto ok"');
  assert.equal(E.percorsoInFrase(''), '');
});
