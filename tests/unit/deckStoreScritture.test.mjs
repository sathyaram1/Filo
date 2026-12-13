// Scritture dei mazzi che si accavallano (#1859.2): src/main/services/deckStore.js e DECKS_UPDATE con `base`.
// chrome.storage.local finto in memoria con la scrittura lenta, dove due salvataggi insieme si mangiano a vicenda.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'messages.js'));
require(join(ROOT, 'src', 'shared', 'decks.js'));
const { MSG } = globalThis.SN_MSG;
const Decks = globalThis.SN_DECKS;

let disco = {};
globalThis.chrome = {
  storage: {
    local: {
      async get(key) { return { [key]: disco[key] === undefined ? undefined : JSON.parse(JSON.stringify(disco[key])) }; },
      async set(obj) {
        await new Promise((r) => setTimeout(r, 5));
        Object.assign(disco, JSON.parse(JSON.stringify(obj)));
      },
    },
  },
};

require(join(ROOT, 'src', 'main', 'services', 'deckStore.js'));
const Store = globalThis.SN_DECK_STORE;
const handlers = new Map();
require(join(ROOT, 'src', 'main', 'services', 'handlers', 'decks.js'))(
  (type, fn) => handlers.set(type, fn),
  { MSG, handleAIRequest: async () => ({ text: '{}' }), broadcastToFiloPages: () => {} },
);
const update = (msg) => handlers.get(MSG.DECKS_UPDATE)({ type: MSG.DECKS_UPDATE, ...msg }, {}, 'filo://decks/decks.html');

beforeEach(() => { disco = {}; });

test('due mazzi salvati insieme restano tutti e due', async () => {
  const a = await Store.create({ nome: 'A' });
  const b = await Store.create({ nome: 'B' });
  await Promise.all([
    Store.put(Decks.addCard(a, 'bolt-1').deck),
    Store.put(Decks.addCard(b, 'crasher-1').deck),
  ]);
  const [ra, rb] = [await Store.get(a.id), await Store.get(b.id)];
  assert.deepEqual(ra.carte.map((c) => c.scryfall_id), ['bolt-1']);
  assert.deepEqual(rb.carte.map((c) => c.scryfall_id), ['crasher-1']);
});

test('creati insieme, i mazzi ci sono tutti', async () => {
  await Promise.all([Store.create({ nome: 'A' }), Store.create({ nome: 'B' }), Store.create({ nome: 'C' })]);
  assert.deepEqual((await Store.list()).map((d) => d.nome).sort(), ['A', 'B', 'C']);
});

test('una modifica partita da una versione superata non cancella quella salvata prima', async () => {
  const d = await Store.create({ nome: 'M' });
  const prima = await update({ deck: Decks.addCard(d, 'bolt-1').deck, base: d.versione });
  assert.equal(prima.ok, true);
  const tardi = await update({ deck: Decks.addCard(d, 'crasher-1').deck, base: d.versione });
  assert.equal(tardi.ok, false);
  assert.equal(tardi.error, 'conflict');
  assert.deepEqual(tardi.deck.carte.map((c) => c.scryfall_id), ['bolt-1'], 'torna il mazzo salvato, su cui rifarla');
  assert.deepEqual((await Store.get(d.id)).carte.map((c) => c.scryfall_id), ['bolt-1']);

  const rifatta = await update({ deck: Decks.addCard(tardi.deck, 'crasher-1').deck, base: tardi.deck.versione });
  assert.equal(rifatta.ok, true);
  assert.deepEqual((await Store.get(d.id)).carte.map((c) => c.scryfall_id), ['bolt-1', 'crasher-1']);
});

// La fila della pagina (src/pages/decks/salvataggio.js) sul canale vero: il mazzo aperto è una variabile come in decks.js.
require(join(ROOT, 'src', 'pages', 'decks', 'salvataggio.js'));
function pagina(deck) {
  const p = { current: deck };
  const send = async (msg) => handlers.get(msg.type)(msg, {}, 'filo://decks/decks.html');
  p.salva = globalThis.SN_DECK_SALVA.crea({ mazzo: () => p.current, imposta: (d) => { p.current = d; }, send, MSG });
  return p;
}

test('tre aggiunte partite insieme dalla pagina entrano tutte, nell\'ordine dei clic', async () => {
  const d = await Store.create({ nome: 'M' });
  const p = pagina(d);
  const esiti = await Promise.all(['bolt-1', 'shock-1', 'crasher-1']
    .map((id) => p.salva.salva((m) => Decks.addCard(m, id).deck)));
  assert.deepEqual(esiti.map((e) => e.esito), ['salvato', 'salvato', 'salvato']);
  assert.deepEqual((await Store.get(d.id)).carte.map((c) => c.scryfall_id), ['bolt-1', 'shock-1', 'crasher-1']);
  assert.equal(p.current.versione, (await Store.get(d.id)).versione);
});

test('la pagina rimasta indietro rifà la modifica sul mazzo salvato altrove', async () => {
  const d = await Store.create({ nome: 'M' });
  const p = pagina(d);
  await update({ deck: Decks.addCard(d, 'shock-1').deck, base: d.versione }); // un'altra scheda
  const r = await p.salva.salva((m) => Decks.addCard(m, 'bolt-1').deck);
  assert.deepEqual(r, { esito: 'salvato', riletto: true, aperto: true });
  assert.deepEqual((await Store.get(d.id)).carte.map((c) => c.scryfall_id).sort(), ['bolt-1', 'shock-1']);
  assert.deepEqual(p.current.carte.map((c) => c.scryfall_id).sort(), ['bolt-1', 'shock-1']);
});

test('una modifica già fatta altrove non si salva due volte, e la pagina mostra il salvato', async () => {
  const d = await Store.create({ nome: 'M' });
  const p = pagina(d);
  await update({ deck: Decks.addCard(d, 'bolt-1').deck, base: d.versione });
  const r = await p.salva.salva((m) => Decks.addCard(m, 'bolt-1').deck);
  assert.deepEqual(r, { esito: 'invariato', riletto: true, aperto: true });
  assert.deepEqual(p.current.carte.map((c) => c.scryfall_id), ['bolt-1']);
});

test('aperto un altro mazzo, le modifiche ancora in fila finiscono nel primo e non toccano il nuovo', async () => {
  const a = await Store.create({ nome: 'A' });
  const b = await Store.create({ nome: 'B' });
  const p = pagina(a);
  const prima = p.salva.salva((m) => Decks.addCard(m, 'bolt-1').deck);
  const seconda = p.salva.salva((m) => Decks.addCard(m, 'shock-1').deck);
  p.current = b;
  assert.deepEqual(await prima, { esito: 'salvato', riletto: false, aperto: false });
  assert.deepEqual(await seconda, { esito: 'salvato', riletto: false, aperto: false });
  assert.deepEqual((await Store.get(a.id)).carte.map((c) => c.scryfall_id), ['bolt-1', 'shock-1']);
  assert.deepEqual((await Store.get(b.id)).carte, []);
  assert.equal(p.current, b, 'la pagina resta sul mazzo aperto');
});

test('una modifica del main (edit) partita insieme a un salvataggio della pagina li tiene tutti e due', async () => {
  const d = await Store.create({ nome: 'M' });
  await Promise.all([
    update({ deck: Decks.addCard(d, 'bolt-1').deck, base: d.versione }),
    Store.edit(d.id, (m) => Decks.setBudget(m, 50)),
  ]);
  const salvato = await Store.get(d.id);
  assert.deepEqual(salvato.carte.map((c) => c.scryfall_id), ['bolt-1']);
  assert.equal(salvato.budget, 50);
  assert.equal(await Store.edit('manca', (m) => m), null);
});

test('senza base il salvataggio resta quello di sempre', async () => {
  const d = await Store.create({ nome: 'M' });
  await update({ deck: Decks.addCard(d, 'bolt-1').deck });
  const r = await update({ deck: Decks.renameDeck(d, 'Altro') });
  assert.equal(r.ok, true);
  assert.equal((await Store.get(d.id)).nome, 'Altro');
  assert.equal((await update({ deck: { ...d, id: 'manca' }, base: 1 })).error, 'not_found');
});
