// Unit test per src/shared/scryfallQuery.js — logica pura del client Scryfall:
// vincolo automatico di color identity sulle query (§4), parsing dei costi di
// mana, semplificazione delle carte (incluse le due facce), TTL cache.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
require(join(__dirname, '..', '..', 'src', 'shared', 'chatErrors.js'));
require(join(__dirname, '..', '..', 'src', 'shared', 'scryfallQuery.js'));

const Q = globalThis.SN_SCRYFALL_Q;

// ── identityCode / buildSearchQuery ──────────────────────────────────────────

test('identityCode: ordina in WUBRG, scarta ignoti, incolore → C', () => {
  assert.equal(Q.identityCode(['R', 'U']), 'UR');
  assert.equal(Q.identityCode(['G', 'W', 'B']), 'WBG');
  assert.equal(Q.identityCode([]), 'C');
  assert.equal(Q.identityCode(['X', 'u']), 'U');
});

test('isPureSyntax: solo un messaggio tutto in sintassi Scryfall salta il giudice dei risultati (#382)', () => {
  for (const q of ['t:dragon cmc<=3', 'o:haste', '(o:"gains haste" or o:"have haste") -t:creature', 'is:commander id:UR', 'kw:flying and pow>=4']) {
    assert.equal(Q.isPureSyntax(q), true, q);
  }
  for (const q of ['carte che danno haste', 'o:haste a 2 mana', 'draghi', 'Lightning Bolt', '', '   ', 'or and', '(( ))']) {
    assert.equal(Q.isPureSyntax(q), false, q);
  }
});

// #1269: decide la ricerca che parte, non il messaggio scritto.
const haste = [
  { role: 'user', content: 'carte che danno haste' },
  { role: 'assistant', content: 'Eccola.', query: '(o:"gains haste" or o:"have haste") id<=R', cardIds: ['h'] },
];

test('judgePlan: una ricerca uguale a quella scritta salta il giudice, anche se il modello scrive un criterio', () => {
  for (const [testo, query] of [
    ['t:dragon cmc<=3', 't:dragon cmc<=3'],
    ['T:Dragon  cmc<=3', 'cmc<=3 t:dragon'],
    ['o:haste', 'o:haste order:cmc'],
    ['kw:flying and pow>=4', 'kw:flying pow>=4'],
    ['(t:elf or t:goblin) cmc<=2', '( t:elf or t:goblin ) cmc<=2'],
  ]) {
    assert.equal(Q.judgePlan({ testo, query, criterio: 'sono veloci', storico: haste }).criterio, '', `${testo} → ${query}`);
  }
});

test('judgePlan: una ricerca diversa da quella scritta si controlla con la richiesta a parole di prima', () => {
  for (const testo of ['cmc<=3', 't:creature', 'pow>=3']) {
    const p = Q.judgePlan({ testo, query: `(o:"gains haste" or o:"have haste") ${testo}`, criterio: 'costa poco', storico: haste });
    assert.equal(p.criterio, `carte che danno haste, e in più: ${testo}`);
    assert.equal(p.conPrecedenti, true);
  }
  // Una query tutta in sintassi che il modello allarga da sé: senza una richiesta di prima vale quella scritta.
  assert.equal(Q.judgePlan({ testo: 'o:haste', query: 'o:haste or o:"first strike"' }).criterio, 'o:haste');
});

test('judgePlan: dopo due restringimenti in sintassi la richiesta resta quella a parole, coi vincoli in fila', () => {
  const storico = [...haste,
    { role: 'user', content: 'cmc<=3' },
    { role: 'assistant', content: 'Ecco.', query: '(o:"gains haste" or o:"have haste") cmc<=3 id<=R' },
    { role: 'user', content: 'grazie' }, { role: 'assistant', content: 'Prego.' }];
  assert.equal(Q.judgePlan({ testo: 't:creature', query: 'o:haste cmc<=3 t:creature', storico }).criterio,
    'carte che danno haste, e in più: cmc<=3 t:creature');
  // Una ricerca di prima partita com'era scritta regge da sola: non si risale oltre.
  const sola = [...haste, { role: 'user', content: 't:dragon' }, { role: 'assistant', content: 'Ecco.', query: 't:dragon id<=R' }];
  assert.equal(Q.judgePlan({ testo: 'cmc<=3', query: 't:dragon cmc<=3', storico: sola }).criterio, 't:dragon, e in più: cmc<=3');
});

test('judgePlan: una richiesta a parole passa sempre dal giudice, col criterio del modello se c\'è', () => {
  assert.deepEqual(Q.judgePlan({ testo: 'draghi', query: 't:dragon', criterio: 'sono draghi' }), { criterio: 'sono draghi', conPrecedenti: false });
  assert.deepEqual(Q.judgePlan({ testo: 'draghi', query: 't:dragon' }), { criterio: 'draghi', conPrecedenti: true });
});

test('searchUrl: la pagina di Scryfall con la ricerca esatta e lo stesso ordine della lista', () => {
  assert.equal(Q.searchUrl('t:dragon id<=UR', 'price'), 'https://scryfall.com/search?q=t%3Adragon%20id%3C%3DUR&order=eur&dir=asc');
  assert.equal(Q.searchUrl('a&b', ''), 'https://scryfall.com/search?q=a%26b&order=cmc&dir=asc');
});

test('buildSearchQuery: aggiunge id<= con l\'identity del commander (§4)', () => {
  assert.equal(Q.buildSearchQuery('haste', ['U', 'R']), 'haste id<=UR');
  assert.equal(Q.buildSearchQuery('t:artifact cmc<3', []), 't:artifact cmc<3 id<=C');
});

test('buildSearchQuery: un vincolo id esplicito dell\'utente passa invariato', () => {
  assert.equal(Q.buildSearchQuery('t:goblin id:R', ['U', 'R']), 't:goblin id:R');
  assert.equal(Q.buildSearchQuery('ramp id<=G', ['W']), 'ramp id<=G');
  assert.equal(Q.buildSearchQuery('draw identity<=UB', ['W']), 'draw identity<=UB');
});

test('buildSearchQuery: senza identity (nessun commander) la query resta libera', () => {
  assert.equal(Q.buildSearchQuery('sol ring', null), 'sol ring');
  assert.equal(Q.buildSearchQuery('sol ring', undefined), 'sol ring');
});

// ── withinIdentity (filtro DURO sui dati carta, §4/§8.4) ─────────────────────

test('withinIdentity: dentro se colorIdentity ⊆ colori commander', () => {
  // Commander Izzet (U/R): mono-R e mono-U dentro, B fuori, UR dentro.
  assert.equal(Q.withinIdentity(['R'], ['U', 'R']), true);
  assert.equal(Q.withinIdentity(['U'], ['U', 'R']), true);
  assert.equal(Q.withinIdentity(['U', 'R'], ['U', 'R']), true);
  assert.equal(Q.withinIdentity(['B'], ['U', 'R']), false);
  assert.equal(Q.withinIdentity(['U', 'B'], ['U', 'R']), false, 'un solo colore fuori basta a escludere');
});

test('withinIdentity: incolori sempre ammesse; case-insensitive', () => {
  assert.equal(Q.withinIdentity([], ['U', 'R']), true, 'artefatti incolori sempre dentro');
  assert.equal(Q.withinIdentity([], []), true, 'commander incolore accetta le incolori');
  assert.equal(Q.withinIdentity(['R'], []), false, 'commander incolore esclude le colorate');
  assert.equal(Q.withinIdentity(['r'], ['U', 'R']), true, 'confronto senza distinzione di maiuscole');
});

test('withinIdentity: senza commander (null/non-array) nessun vincolo', () => {
  assert.equal(Q.withinIdentity(['B'], null), true);
  assert.equal(Q.withinIdentity(['B'], undefined), true);
  assert.equal(Q.withinIdentity(null, ['U']), true, 'colorIdentity mancante trattata come incolore');
});

// ── parseManaCost ────────────────────────────────────────────────────────────

test('parseManaCost: {2}{U}{R} → [2, U, R]; ibridi e X inclusi', () => {
  assert.deepEqual(Q.parseManaCost('{2}{U}{R}'), ['2', 'U', 'R']);
  assert.deepEqual(Q.parseManaCost('{X}{G/W}{G/W}'), ['X', 'G/W', 'G/W']);
  assert.deepEqual(Q.parseManaCost(''), []);
  assert.deepEqual(Q.parseManaCost(null), []);
});

// ── simplifyCard ─────────────────────────────────────────────────────────────

const API_CARD = {
  id: 'abc-123',
  name: 'Niv-Mizzet, Parun',
  mana_cost: '{U}{U}{U}{R}{R}{R}',
  cmc: 6,
  type_line: 'Legendary Creature — Dragon Wizard',
  colors: ['U', 'R'],
  color_identity: ['U', 'R'],
  image_uris: { normal: 'https://cards/normal.jpg', art_crop: 'https://cards/art.jpg' },
  prices: { eur: '3.21' },
  legalities: { commander: 'legal' },
  scryfall_uri: 'https://scryfall.com/card/x',
};

test('simplifyCard: campi essenziali estratti e tipizzati', () => {
  const c = Q.simplifyCard(API_CARD);
  assert.equal(c.id, 'abc-123');
  assert.equal(c.manaCost, '{U}{U}{U}{R}{R}{R}');
  assert.equal(c.cmc, 6);
  assert.deepEqual(c.colorIdentity, ['U', 'R']);
  assert.equal(c.image, 'https://cards/normal.jpg');
  assert.equal(c.artCrop, 'https://cards/art.jpg');
  assert.equal(c.priceEur, 3.21);
  assert.equal(c.legalCommander, true);
});

test('simplifyCard: forza e costituzione per il giudice della ricerca, anche dalla faccia davanti (#382)', () => {
  const c = Q.simplifyCard({ ...API_CARD, power: '5', toughness: '5' });
  assert.equal(c.power, '5');
  assert.equal(c.toughness, '5');
  const dfc = Q.simplifyCard({ id: 'd-1', name: 'A // B', card_faces: [{ name: 'A', power: '*', toughness: '3' }, { name: 'B' }] });
  assert.equal(dfc.power, '*');
  assert.equal(dfc.toughness, '3');
  const spell = Q.simplifyCard({ id: 's-1', name: 'Shock', type_line: 'Instant' });
  assert.equal(spell.power, '');
  assert.equal(spell.toughness, '');
});

test('simplifyCard: carta a due facce — immagini e costo dalle card_faces', () => {
  const c = Q.simplifyCard({
    id: 'dfc-1',
    name: 'Delver of Secrets // Insectile Aberration',
    cmc: 1,
    color_identity: ['U'],
    card_faces: [
      { name: 'Delver of Secrets', mana_cost: '{U}', type_line: 'Creature — Human Wizard',
        colors: ['U'], image_uris: { normal: 'https://cards/front.jpg', art_crop: 'https://cards/front-art.jpg' } },
      { name: 'Insectile Aberration', mana_cost: '', type_line: 'Creature — Human Insect',
        image_uris: { normal: 'https://cards/back.jpg' } },
    ],
    prices: {},
    legalities: { commander: 'legal' },
  });
  assert.equal(c.manaCost, '{U}');
  assert.equal(c.typeLine, 'Creature — Human Wizard');
  assert.equal(c.image, 'https://cards/front.jpg');
  assert.equal(c.artCrop, 'https://cards/front-art.jpg');
  assert.equal(c.backImage, 'https://cards/back.jpg', 'il retro alimenta il tasto "gira"');
  assert.equal(c.backName, 'Insectile Aberration');
  assert.equal(c.priceEur, null, 'prezzo assente → null, non NaN');
});

test('simplifyCard: carta a faccia unica → nessun retro da girare', () => {
  const c = Q.simplifyCard(API_CARD);
  assert.equal(c.backImage, '', 'senza card_faces non c\'è retro');
  assert.equal(c.backName, '');
});

test('simplifyCard: split/adventure (immagine unica in radice) → nessun retro', () => {
  // Le carte split/adventure hanno DUE facce ma UNA sola immagine (image_uris
  // sulla radice): non si "girano", quindi backImage deve restare vuoto.
  const c = Q.simplifyCard({
    id: 'split-1',
    name: 'Fire // Ice',
    cmc: 2,
    image_uris: { normal: 'https://cards/fireice.jpg' },
    card_faces: [
      { name: 'Fire', mana_cost: '{1}{R}', type_line: 'Instant' },
      { name: 'Ice', mana_cost: '{1}{U}', type_line: 'Instant' },
    ],
    prices: {},
    legalities: { commander: 'legal' },
  });
  assert.equal(c.image, 'https://cards/fireice.jpg');
  assert.equal(c.backImage, '', 'immagine unica in radice → niente retro');
});

test('simplifyCard: banned/non legale → legalCommander false; input rotto → null', () => {
  const banned = Q.simplifyCard({ ...API_CARD, legalities: { commander: 'banned' } });
  assert.equal(banned.legalCommander, false);
  assert.equal(Q.simplifyCard(null), null);
  assert.equal(Q.simplifyCard({ name: 'senza id' }), null);
});

// ── isFresh (TTL cache) ──────────────────────────────────────────────────────

test('isFresh: dentro il TTL sì, oltre no, timestamp rotto no', () => {
  const now = Date.parse('2026-07-02T12:00:00.000Z');
  const ttl = 6 * 60 * 60 * 1000;
  assert.equal(Q.isFresh('2026-07-02T11:00:00.000Z', ttl, now), true);
  assert.equal(Q.isFresh('2026-07-02T05:00:00.000Z', ttl, now), false);
  assert.equal(Q.isFresh(now - 1000, ttl, now), true, 'accetta anche epoch ms');
  assert.equal(Q.isFresh('boh', ttl, now), false);
  assert.equal(Q.isFresh(null, ttl, now), false);
});

// ── Gli argomenti degli strumenti della chat dei Mazzi (#976) ─────────────────

// #788 — il titolo della lista è una riga d'italiano: con dentro la sintassi della query vale il ripiego.
test('listTitle: frase leggibile tenuta, sintassi Scryfall scartata', () => {
  assert.equal(Q.listTitle('carte che danno rapidità'), 'carte che danno rapidità');
  assert.equal(Q.listTitle('  «carte\nche danno rapidità»  '), 'carte che danno rapidità');
  assert.equal(Q.listTitle('risultati per o:haste'), '');
  assert.equal(Q.listTitle('haste (id<=UR)'), '');
  assert.equal(Q.listTitle('rimozioni: istantanee'), 'rimozioni: istantanee');
  assert.equal(Q.listTitle(42), '');
  assert.equal(Q.listTitle('x'.repeat(500)).length, 200);
});

// #788 — l'ordine di una lista si chiede anche a parole: l'argomento del modello, o l'order: che ha scritto nella query.
test('listSort: dall\'argomento o dall\'order: della query, sconosciuto ignorato', () => {
  assert.equal(Q.listSort('price', ''), 'price');
  assert.equal(Q.listSort('Prezzo', 'o:haste'), 'price');
  assert.equal(Q.listSort('name', ''), 'name');
  assert.equal(Q.listSort('', 'o:haste order:eur'), 'price');
  assert.equal(Q.listSort(undefined, '(o:haste) order:name dir:desc'), 'name');
  assert.equal(Q.listSort('', 'o:haste order:rarity'), '');
  assert.equal(Q.listSort('', 'o:"border:black"'), '');
  assert.equal(Q.listSort('colore', ''), '');
});

test('normalizeProb: needs come oggetto o array, tag normalizzati, invalidi scartati', () => {
  const noCond = { game: '', mulligans: 0, keep: [], extraDraws: 0 };
  assert.deepEqual(Q.normalizeProb({ turn: 10, needs: { Ramp: 2, terre: 3 } }), { turn: 10, needs: [{ tag: 'ramp', n: 2 }, { tag: 'terre', n: 3 }], ...noCond });
  assert.deepEqual(Q.normalizeProb({ turn: '4', needs: [{ tag: 'Draw', n: '1' }] }), { turn: 4, needs: [{ tag: 'draw', n: 1 }], ...noCond });
  assert.equal(Q.normalizeProb({ turn: 0, needs: { a: 1 } }), null);
  assert.equal(Q.normalizeProb({ turn: 5, needs: { a: 0 } }), null);
  assert.equal(Q.normalizeProb('domani'), null);
});

// #791: «in 1 contro 1 andando per secondo, con un mulligan se ho meno di 2 terre» arriva intero al motore.
test('normalizeProb: partita, mulligan con mano da tenere e pescate extra', () => {
  const p = Q.normalizeProb({ turn: 3, needs: { terre: 3 }, game: ' Draw ', mulligans: '1', keep: { Terre: 2 }, extraDraws: 2 });
  assert.deepEqual(p, { turn: 3, needs: [{ tag: 'terre', n: 3 }], game: 'draw', mulligans: 1, keep: [{ tag: 'terre', n: 2 }], extraDraws: 2 });
  const bad = Q.normalizeProb({ turn: 3, needs: { terre: 3 }, game: 7, mulligans: -2, keep: 'due terre', extraDraws: 'tante' });
  assert.deepEqual(bad, { turn: 3, needs: [{ tag: 'terre', n: 3 }], game: '', mulligans: 0, keep: [], extraDraws: 0 });
});

// ── proseSegments ([[Nome Carta]] §3.5) ──────────────────────────────────────

test('proseSegments: spezza la prosa sui marcatori [[...]]', () => {
  assert.deepEqual(Q.proseSegments('Prova [[Sol Ring]] e [[Arcane Signet]].'), [
    { type: 'text', text: 'Prova ' },
    { type: 'card', name: 'Sol Ring' },
    { type: 'text', text: ' e ' },
    { type: 'card', name: 'Arcane Signet' },
    { type: 'text', text: '.' },
  ]);
});

test('proseSegments: testo senza marcatori / vuoto / marcatore vuoto', () => {
  assert.deepEqual(Q.proseSegments('solo testo'), [{ type: 'text', text: 'solo testo' }]);
  assert.deepEqual(Q.proseSegments(''), []);
  assert.deepEqual(Q.proseSegments('a [[ ]] b'), [
    { type: 'text', text: 'a ' },
    { type: 'text', text: '[[ ]]' },
    { type: 'text', text: ' b' },
  ]);
});
