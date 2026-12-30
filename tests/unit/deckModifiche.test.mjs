// Annulla e Rifai sui mazzi (#977): una modifica annullata tardi rimette ciò che aveva tolto senza perdere niente di
// quello che l'utente ha fatto dopo. Logica pura: src/shared/deckModifiche.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const shared = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
require(join(shared, 'constants.js'));
require(join(shared, 'decks.js'));
require(join(shared, 'deckModifiche.js'));
const D = globalThis.SN_DECKS;
const Mod = globalThis.SN_DECK_MODIFICHE;

const mazzo = (...ids) => ids.reduce((d, id) => D.addCard(d, id).deck, D.newDeck({ nome: 'A' }));
const voci = (d) => d.carte.map((c) => [c.scryfall_id, c.qty, [...c.tags]]);

test('una carta tolta torna al suo posto coi suoi tag, e ciò che è venuto dopo resta', () => {
  const prima = D.replaceCardTags(mazzo('a', 'b', 'c'), 'b', ['ramp']);
  const dopo = D.removeCopies(prima, 'b', 1).deck;
  const diff = Mod.differenza(prima, dopo);
  const poi = D.replaceCardTags(D.addCard(dopo, 'z').deck, 'a', ['draw']);
  const indietro = Mod.applica(poi, diff, 'annulla');
  assert.deepEqual(voci(indietro), [['a', 1, ['draw']], ['b', 1, ['ramp']], ['c', 1, []], ['z', 1, []]]);
  assert.ok(indietro.versione > poi.versione);
  assert.deepEqual(voci(Mod.applica(indietro, diff, 'rifai')), voci(poi));
});

test('le copie tornano per differenza', () => {
  let d = mazzo('foresta');
  d = { ...d, carte: [{ ...d.carte[0], qty: 10 }] };
  const tolte = D.removeCopies(d, 'foresta', 3).deck;
  const ancora = D.removeCopies(tolte, 'foresta', 1).deck;
  assert.equal(Mod.applica(ancora, Mod.differenza(d, tolte), 'annulla').carte[0].qty, 9);
});

test('un commander cambiato di nuovo non si tocca, e nessuna carta sparisce', () => {
  const base = mazzo('a', 'b', 'c');
  const uno = D.replaceCommander(base, 'a', { name: 'A', colors: [] }).deck;
  const due = D.replaceCommander(uno, 'b', { name: 'B', colors: [] }).deck;
  const r = Mod.applica(due, Mod.differenza(base, uno), 'annulla');
  assert.equal(r.commander, 'b');
  assert.equal(D.totale(r), 3);
});

test('annullare ciò che non c\'è più da annullare lascia il mazzo com\'è', () => {
  const base = mazzo('a');
  const senza = D.removeCopies(base, 'a', 1).deck;
  assert.equal(Mod.applica(base, Mod.differenza(base, senza), 'annulla'), base);
});
