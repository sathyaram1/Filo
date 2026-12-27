// #2407 — da quanto un programma non è davanti, dall'ordine delle finestre letto a distanza di minuti.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { crea } = require(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services', 'usoProgrammi.js'));

const MIN = 60_000;
const T = 1_760_000_000_000;
const minuti = (u, chiave, quando) => { const ms = u.fermoDa(chiave, quando); return ms === null ? null : ms / MIN; };

function conTre() {
  const u = crea();
  u.segna(['teams', 'editor', 'posta'], T);
  for (const x of ['teams', 'editor', 'posta']) u.lega(x, [x], T - 300 * MIN);
  return u;
}

test('chi resta dietro è fermo dalla prima lettura, chi sta davanti no', () => {
  const u = conTre();
  for (let m = 10; m <= 180; m += 10) u.segna(['editor', 'teams', 'posta'], T + m * MIN);
  assert.equal(minuti(u, 'editor', T + 180 * MIN), 0);
  assert.equal(minuti(u, 'posta', T + 180 * MIN), 180);
  // Superato dall'editor fra la prima e la seconda lettura: fermo da allora.
  assert.equal(minuti(u, 'teams', T + 180 * MIN), 170);
});

test('un programma usato fra due letture si vede dal posto che ha preso, anche se adesso non è davanti', () => {
  const u = conTre();
  u.segna(['teams', 'editor', 'posta'], T + 60 * MIN);
  u.segna(['teams', 'posta', 'editor'], T + 70 * MIN);
  assert.equal(minuti(u, 'posta', T + 70 * MIN), 0);
  assert.equal(minuti(u, 'editor', T + 70 * MIN), 70);
});

test('ridotto a icona o nascosto accanto all\'orologio: conta da quando è sparito', () => {
  const u = conTre();
  u.segna(['teams', 'editor', 'posta'], T + 60 * MIN);
  u.segna(['teams', 'editor'], T + 70 * MIN);
  u.lega('posta', [], T - 300 * MIN);
  u.segna(['teams', 'editor'], T + 130 * MIN);
  assert.equal(minuti(u, 'posta', T + 130 * MIN), 60);
});

test('con più finestre conta la più usata, anche se poi l\'ha chiusa', () => {
  const u = crea();
  u.segna(['a', 'uno', 'due'], T);
  u.lega('word', ['uno', 'due'], 0);
  u.segna(['due', 'a', 'uno'], T + 50 * MIN);
  assert.equal(minuti(u, 'word', T + 60 * MIN), 10);
  u.segna(['a', 'uno'], T + 60 * MIN);
  u.lega('word', ['uno'], 0);
  assert.equal(minuti(u, 'word', T + 90 * MIN), 30);
});

test('di un programma mai visto con una finestra, o senza letture, non si sa', () => {
  const u = crea();
  u.lega('teams', ['teams'], 0);
  assert.equal(minuti(u, 'teams', T), null);
  u.segna(['editor'], T);
  u.lega('teams', [], 0);
  assert.equal(minuti(u, 'teams', T + 60 * MIN), null);
  u.segna(null, T + 60 * MIN);
  u.lega('gioco', ['gioco'], T + 55 * MIN);
  assert.equal(minuti(u, 'gioco', T + 60 * MIN), 5, 'una finestra mai contata non è ferma da prima che il programma nascesse');
});

test('l\'orologio tornato indietro riparte da capo', () => {
  const u = conTre();
  u.segna(['teams', 'editor', 'posta'], T - 600 * MIN);
  assert.equal(minuti(u, 'posta', T), null);
});
