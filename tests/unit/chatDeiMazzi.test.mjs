// La chat dei Mazzi sul motore a strumenti (#976, #1372), lato main: il giro chiama gli strumenti in fila e rimanda
// gli esiti al modello, si ferma al tetto dei giri con una risposta, scrive il mazzo una volta a turno finito; e ogni
// strumento ha il suo nome nel filo dell'attesa (titolo del nodo, riga in corso, verbo del riassunto).

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { mazziSuDisco } from '../helpers/mazziSuDisco.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants', 'contenutoEsterno', 'messages', 'decks', 'chatErrors', 'scryfallQuery', 'deckChat', 'deckOpinions', 'actionTools']) {
  require(join(ROOT, 'src', 'shared', `${f}.js`));
}
require(join(ROOT, 'src', 'main', 'services', 'deckChats.js'));
const S = require(join(ROOT, 'src', 'main', 'services', 'chatDeiMazziStrumenti.js'));

const { MSG } = globalThis.SN_MSG;
const Decks = globalThis.SN_DECKS;
const carta = (id, name, cmc, ci = ['R']) => ({ id, name, cmc, colorIdentity: ci });
const CARTE = [carta('c3', 'Fireblast', 3), carta('c1', 'Lightning Bolt', 1), carta('c2', 'Shock', 2), carta('g1', 'Llanowar Elves', 1, ['G'])];
const BY_ID = Object.fromEntries(CARTE.map((c) => [c.id, c]));
globalThis.SN_SCRYFALL = {
  named: async (n) => CARTE.find((c) => c.name.toLowerCase() === String(n).toLowerCase()) || null,
  cards: async (ids) => Object.fromEntries((ids || []).filter((id) => BY_ID[id]).map((id) => [id, BY_ID[id]])),
  search: async () => ({ cards: CARTE, total: CARTE.length, query: 'o:haste', broken: false }),
  remember: async () => {},
  isTimeout: () => false,
};
// `scarta`: gli id che il giudice finto toglie; `criteri`: le richieste con cui è stato chiamato.
let scarta = [];
const criteri = [];
globalThis.SN_DECK_OPINIONS_SVC = {
  filterStream: ({ criterion }) => {
    criteri.push(criterion);
    const ids = [];
    return {
      add: (l) => ids.push(...l.map((c) => c.id)),
      end: async () => {
        const tutte = [...new Set(ids)];
        return { keepIds: tutte.filter((id) => !scarta.includes(id)), unverifiedIds: [], discardedIds: tutte.filter((id) => scarta.includes(id)), error: null };
      },
    };
  },
};

const disco = mazziSuDisco();
const { db, scritture } = disco;

// Il modello finto risponde giro per giro; `chiamate` tiene i messaggi e gli argomenti di ogni giro.
let giri = [];
const chiamate = [];
const handleAIRequest = async (args) => {
  chiamate.push({ messages: JSON.parse(JSON.stringify(args.payload.messages)), toolChoice: args.toolChoice, tools: args.tools });
  const g = giri[Math.min(chiamate.length - 1, giri.length - 1)];
  return typeof g === 'function' ? g(args) : g;
};
const handlers = new Map();
const aperte = [];
require(join(ROOT, 'src', 'main', 'services', 'handlers', 'scryfall.js'))(
  (type, fn) => handlers.set(type, fn),
  {
    MSG, handleAIRequest, getEffectiveSettings: async () => ({}), buildAttemptChain: () => [], modelForAction: () => '',
    winOf: () => ({ _filoTabs: { openTab: (url) => aperte.push(url) } }),
    apriDaFilo: async (_url, { apri }) => { apri(); return { aperto: true }; },
  },
);
const eventi = [];
const scheda = () => Object.assign(new EventEmitter(), { id: 1, send: (canale, d) => eventi.push({ canale, ...d }), isDestroyed: () => false });
const chat = (msg) => handlers.get(MSG.DECKS_CHAT)({ reasoningReqId: 'r', ...msg }, { wc: scheda() }, 'filo://decks/decks.html');
const chiama = (name, args, id = name) => ({ text: '', toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

function mazzo() {
  const d = Decks.setCommander(Decks.newDeck({ nome: 'Rosso' }), 'x', { name: 'Krenko', colors: ['R'] });
  db.set(d.id, d);
  return d;
}

// #4313: un vincolo detto all'inizio deve valere anche molto dopo.
test('il vincolo del primo messaggio arriva al modello al ventesimo, e oltre il peso cadono le risposte, non le richieste', async () => {
  const d = mazzo();
  const scambi = (n, risposta) => Array.from({ length: n }, (_, i) => [
    { role: 'user', content: i ? `richiesta ${i + 1}` : 'massimo 50 euro, niente carte che cercano nel mazzo' },
    { role: 'assistant', content: `risposta ${i + 1}. ${risposta}` },
  ]).flat();
  giri = [{ text: 'ok' }];
  await chat({ deckId: d.id, text: 'richiesta 20', history: scambi(19, 'Eccole.') });
  const corta = chiamate[0].messages;
  assert.equal(corta.length, 1 + 38 + 1, 'una chat normale arriva intera');
  assert.match(corta[1].content, /niente carte che cercano nel mazzo/);
  assert.doesNotMatch(corta[0].content, /LA CONVERSAZIONE È PIÙ LUNGA/);

  chiamate.length = 0;
  await chat({ deckId: d.id, text: 'richiesta 41', history: scambi(40, 'x'.repeat(10_000)) });
  const lunga = chiamate[0].messages;
  assert.match(lunga[1].content, /niente carte che cercano nel mazzo/);
  assert.equal(lunga.filter((m) => m.role === 'user').length, 41, 'le richieste ci sono tutte');
  const risposte = lunga.filter((m) => m.role === 'assistant').map((m) => Number(/risposta (\d+)/.exec(m.content)[1]));
  assert.ok(risposte.length >= 5 && risposte.length < 40);
  assert.deepEqual(risposte, risposte.map((_, i) => 41 - risposte.length + i), 'restano le più recenti, senza buchi');
  assert.match(lunga[0].content, new RegExp(`mancano, dall'inizio, ${40 - risposte.length} tue risposte\\.`));
});

beforeEach(() => { disco.azzera(); giri = []; chiamate.length = 0; eventi.length = 0; scarta = []; criteri.length = 0; aperte.length = 0; });

test('due strumenti in fila: l\'esito del primo torna al modello e il secondo lo usa; il mazzo si scrive una volta', async () => {
  const d = mazzo();
  giri = [
    chiama('cerca_carte', { query: 'o:haste', titolo: 'carte veloci' }),
    (args) => {
      const esito = args.payload.messages.at(-1);
      assert.equal(esito.role, 'tool');
      const id = /2\. Shock \[id: (\w+)\]/.exec(esito.content)[1];
      return chiama('aggiungi_carte', { carte: [{ id }] });
    },
    { text: 'Fatto.' },
  ];
  const r = await chat({ deckId: d.id, text: 'carte veloci, aggiungi la seconda' });
  assert.equal(r.ok, true);
  assert.equal(chiamate.length, 3);
  assert.deepEqual(db.get(d.id).carte.map((c) => c.scryfall_id), ['c2']);
  assert.equal(scritture(), 1);
  assert.deepEqual(r.cardIds, ['c2']);
  // Prima le parole del modello, poi le frasi di Filo nell'ordine degli strumenti.
  assert.equal(r.reply, 'Fatto.\nHo escluso 1 carta fuori dai colori del commander.\nAggiunta al mazzo: [[Shock]].');
  // La carta verde non è arrivata al modello né all'utente: fuori dai colori del commander.
  assert.doesNotMatch(chiamate[1].messages.at(-1).content, /Llanowar/);
  // Il lavoro giro per giro, per il filo dell'attesa: un nodo a giro con le sue azioni, e la coda senza azioni.
  assert.deepEqual(r.attivita.giri.map((g) => (g.voci || []).map((v) => v.tipo)), [['CERCA_CARTE'], ['AGGIUNGI_CARTE']]);
  assert.deepEqual(eventi.filter((e) => e.canale === 'filo:action').map((e) => e.kind),
    ['progress', 'carte', 'done', 'round', 'done', 'round', 'fine']);
});

test('le scartate si contano nella risposta e arrivano alla bolla con le loro carte', async () => {
  const d = mazzo();
  scarta = ['c1', 'c3', 'g1'];
  giri = [chiama('cerca_carte', { query: 'o:haste', titolo: 'carte veloci' }), { text: 'Eccola.' }];
  const r = await chat({ deckId: d.id, text: 'carte veloci' });
  assert.deepEqual(r.cardIds, ['c2']);
  // La carta verde è fuori dai colori del commander: non è una scartata da rivedere.
  assert.deepEqual([...r.discardedIds].sort(), ['c1', 'c3']);
  assert.deepEqual(Object.keys(r.discardedCards).sort(), ['c1', 'c3']);
  assert.match(r.reply, /Ho scartato 2 carte che non rispettano la richiesta\.$/);
});

// #1269: «cmc<=3» dopo una richiesta a parole. La ricerca che parte non è quella scritta: si controlla con la richiesta di prima.
test('un seguito in sintassi si controlla con la richiesta di prima; una ricerca uguale a quella scritta no', async () => {
  const d = mazzo();
  const history = [
    { role: 'user', content: 'carte che danno haste' },
    { role: 'assistant', content: 'Eccole.', cardIds: ['c2'], query: 'o:haste id<=R' },
  ];
  giri = [chiama('cerca_carte', { query: 'o:haste cmc<=3' }), { text: 'ok' }];
  await chat({ deckId: d.id, text: 'cmc<=3', history });
  assert.equal(criteri.length, 1);
  assert.match(criteri[0], /carte che danno haste.*cmc<=3/);
  criteri.length = 0; chiamate.length = 0;
  giri = [chiama('cerca_carte', { query: 'cmc<=3' }), { text: 'ok' }];
  await chat({ deckId: d.id, text: 'cmc<=3', history });
  assert.deepEqual(criteri, []);
});

test('la ricerca esatta di ogni lista arriva al modello, e apri_ricerca apre quella, non una scritta dal modello', async () => {
  const d = mazzo();
  const history = [
    { role: 'user', content: 'rosse' },
    { role: 'assistant', content: 'Eccole.', cardIds: ['c1'], query: 't:instant id<=R', sort: 'price' },
    { role: 'user', content: 'draghi' },
    { role: 'assistant', content: 'Nessuna.', query: 't:dragon id<=R' },
  ];
  giri = [chiama('apri_ricerca', { risposta: 1 }), chiama('apri_ricerca', {}), { text: 'Aperte.' }];
  await chat({ deckId: d.id, text: 'aprimele su Scryfall', history });
  const storico = chiamate[0].messages.filter((m) => m.role === 'assistant').map((m) => m.content);
  assert.match(storico[0], /ricerca esatta su Scryfall: t:instant id<=R/);
  assert.match(storico[1], /Ricerca esatta su Scryfall di questa risposta: t:dragon id<=R/);
  const url = globalThis.SN_SCRYFALL_Q.searchUrl;
  assert.deepEqual(aperte, [url('t:instant id<=R', 'price'), url('t:dragon id<=R')]);
  assert.match(aperte[0], /^https:\/\/scryfall\.com\/search\?q=t%3Ainstant%20id%3C%3DR&order=eur&dir=asc$/);
});

test('senza una ricerca da aprire il modello lo sa, e non si apre niente', async () => {
  const d = mazzo();
  giri = [chiama('apri_ricerca', {}), { text: 'Non ho ancora cercato.' }];
  await chat({ deckId: d.id, text: 'aprimela su Scryfall' });
  assert.match(chiamate[1].messages.at(-1).content, /non c'è ancora una ricerca/);
  assert.deepEqual(aperte, []);
});

test('al tetto dei giri il modello non può più chiamare strumenti e risponde con quello che ha', async () => {
  const d = mazzo();
  giri = [(args) => (args.toolChoice === 'none' ? { text: 'Mi fermo qui.' } : chiama('ordina_lista', { ordine: 'price' }))];
  const r = await chat({ deckId: d.id, text: 'gira' });
  assert.equal(chiamate.length, 8);
  assert.equal(chiamate.at(-1).toolChoice, 'none');
  assert.equal(r.reply.split('\n')[0], 'Mi fermo qui.');
});

test('uno strumento che non c\'è o argomenti illeggibili tornano al modello come esito, e il giro dopo li rifà giusti', async () => {
  const d = mazzo();
  giri = [
    { text: '', toolCalls: [{ id: 'a', name: 'cancella_tutto', arguments: '{}' }, { id: 'b', name: 'imposta_budget', arguments: '{rotto' }] },
    chiama('imposta_budget', { euro: 40 }),
    { text: 'Budget a posto.' },
  ];
  const r = await chat({ deckId: d.id, text: 'budget 40' });
  const esiti = chiamate[1].messages.filter((m) => m.role === 'tool').map((m) => m.content);
  assert.match(esiti[0], /non esiste/);
  assert.match(esiti[1], /JSON valido/);
  assert.equal(db.get(d.id).budget, 40);
  assert.match(r.reply, /Budget impostato a 40/);
});

test('le carte mostrate prima arrivano al modello nell\'ordine a schermo, e carte_mostrate le dà tutte', async () => {
  const d = mazzo();
  giri = [chiama('carte_mostrate', { risposta: 1 }), { text: 'ok' }];
  const history = [
    { role: 'user', content: 'rosse' },
    { role: 'assistant', content: 'Eccole.', cardIds: ['c3', 'c1', 'c2'], title: 'carte rosse' },
  ];
  await chat({ deckId: d.id, text: 'le prime tre di prima', history });
  const storico = chiamate[0].messages.find((m) => m.role === 'assistant').content;
  assert.match(storico, /\[Lista 1 mostrata con questa risposta, «3 carte rosse», nell'ordine in cui la vede l'utente:\n1\. Lightning Bolt \[id: c1\]\n2\. Shock \[id: c2\]\n3\. Fireblast \[id: c3\]\]$/);
  assert.match(chiamate[1].messages.at(-1).content, /^1\. Lightning Bolt \[id: c1\]\n2\. Shock/);
});

test('svuotare la chat chiede conferma e non tocca il mazzo, anche se nello stesso giro c\'era altro', async () => {
  const d = mazzo();
  giri = [{ text: '', toolCalls: [{ id: 'a', name: 'imposta_budget', arguments: '{"euro":5}' }, { id: 'b', name: 'svuota_chat', arguments: '{}' }] }];
  const r = await chat({ deckId: d.id, text: 'svuota la chat' });
  assert.equal(r.clearChat, true);
  assert.equal(chiamate.length, 1);
  assert.equal(scritture(), 0);
});

test('ogni strumento ha il suo nome nel filo dell\'attesa: titolo del nodo, riga in corso e verbo del riassunto', () => {
  const nomi = S.DEFINIZIONI.map((t) => t.function.name);
  assert.deepEqual(Object.keys(S.TIPI).sort(), [...nomi].sort());
  const filo = readFileSync(join(ROOT, 'src', 'pages', 'dashboard', 'filo-attesa.js'), 'utf8');
  const mazzi = readFileSync(join(ROOT, 'src', 'pages', 'decks', 'decks-attesa.js'), 'utf8');
  for (const tipo of Object.values(S.TIPI)) {
    assert.match(filo, new RegExp(`\\n\\s+${tipo}: \\[`), `${tipo} senza titolo in filo-attesa.js`);
    assert.match(mazzi.split('const ICONE')[0], new RegExp(`\\n\\s+${tipo}: '`), `${tipo} senza riga in corso`);
    assert.match(mazzi.split('const VERBI')[1].split('};')[0], new RegExp(`\\n\\s+${tipo}: \\(`), `${tipo} senza verbo`);
  }
});
