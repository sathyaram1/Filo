// La scala delle priorità nei testi dell'app (SPEC-MANUTENTORE § 2): la 2 la mette solo il manutentore, quindi nessun
// testo fa nascere a 2 i difetti rimasti di una verifica.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (p) => readFileSync(join(REPO, p), 'utf8').replace(/\s+/g, ' ');

test('i difetti rimasti di una verifica non nascono a priorità 2 in Gestione e nel modulo dei giri', () => {
  assert.doesNotMatch(leggi('src/pages/manage/manage.html'), /figli del lavoro, a priorità 2/);
  assert.doesNotMatch(leggi('src/shared/verifierRound.js'), /con priorità uguale al livello\./);
});

test('il ruolo del manutentore non chiede una routine sua', () => {
  assert.match(leggi('routines/roles/manutentore.md'), /Una routine tua su claude\.ai non c'è e non serve/);
});
