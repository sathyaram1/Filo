// #826.1 — da quando c'è la pagina in vista: un cambio d'indirizzo nella stessa pagina non è un arrivo, e tornando
// indietro o avanti si riprende l'ora di quella voce (o si dice che non si sa), mai «appena arrivata».
// #1717.1 — la voce è il suo posto nella cronologia, non l'indirizzo: la stessa pagina visitata due volte ha due ore.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const Arrivo = require(join(ROOT, 'src', 'main', 'tabs', 'arrivoPagina.js'));
require(join(ROOT, 'src', 'shared', 'constants.js'));
const { PROMPTS } = globalThis.SN_CONST;

const ORA = 3600 * 1000;
const T0 = Date.parse('2026-12-01T08:00:00Z');
const iso = (t) => new Date(t).toISOString();

// Una scheda nuova: la prima pagina arriva con lei, al posto 0.
const apri = (url, opz) => Arrivo.naviga(Arrivo.nuovo(url, opz), { url, adesso: T0, pos: 0 });

test('pushState e ancore non spostano l\'ora d\'arrivo della pagina', () => {
  let s = apri('https://mappa.example/');
  s = Arrivo.naviga(s, { url: 'https://mappa.example/@45,9,12z', adesso: T0 + 2 * ORA, inPagina: true, pos: 1 });
  s = Arrivo.naviga(s, { url: 'https://mappa.example/@45,9,13z#strato', adesso: T0 + 2 * ORA, inPagina: true, pos: 2 });
  assert.equal(s.dal, null, 'la pagina è ancora quella arrivata con la scheda');
  // Dopo un collegamento vero la pagina nuova ha la sua ora, e i suoi cambi d'indirizzo la tengono.
  s = Arrivo.naviga(s, { url: 'https://mappa.example/percorso', adesso: T0 + 3 * ORA, pos: 3 });
  s = Arrivo.naviga(s, { url: 'https://mappa.example/percorso?filtro=bici', adesso: T0 + 5 * ORA, inPagina: true, pos: 4 });
  assert.equal(s.dal, iso(T0 + 3 * ORA));
});

test('A → B → Indietro: A riprende la sua ora; Avanti: B la sua', () => {
  let s = apri('https://giornale.example/a');
  s = Arrivo.naviga(s, { url: 'https://giornale.example/a2', adesso: T0 + 1 * ORA, pos: 1 });
  s = Arrivo.naviga(s, { url: 'https://giornale.example/b', adesso: T0 + 2 * ORA, pos: 2 });
  assert.equal(s.dal, iso(T0 + 2 * ORA));
  s = Arrivo.naviga(s, { url: 'https://giornale.example/a2', adesso: T0 + 4 * ORA, storico: true, pos: 1 });
  assert.equal(s.dal, iso(T0 + 1 * ORA));
  assert.equal(s.ignota, false);
  s = Arrivo.naviga(s, { url: 'https://giornale.example/a', adesso: T0 + 4 * ORA, storico: true, pos: 0 });
  assert.equal(s.dal, null, 'la prima pagina è arrivata con la scheda');
  s = Arrivo.naviga(s, { url: 'https://giornale.example/b', adesso: T0 + 5 * ORA, storico: true, pos: 2 });
  assert.equal(s.dal, iso(T0 + 2 * ORA));
});

test('#1717.1 home, articolo, di nuovo la home dal collegamento, due volte Indietro: la prima home ha la sua ora', () => {
  let s = apri('https://giornale.example/');
  s = Arrivo.naviga(s, { url: 'https://giornale.example/articolo', adesso: T0 + 1 * ORA, pos: 1 });
  s = Arrivo.naviga(s, { url: 'https://giornale.example/', adesso: T0 + 2 * ORA, pos: 2 });
  assert.equal(s.dal, iso(T0 + 2 * ORA));
  s = Arrivo.naviga(s, { url: 'https://giornale.example/articolo', adesso: T0 + 3 * ORA, storico: true, pos: 1 });
  s = Arrivo.naviga(s, { url: 'https://giornale.example/', adesso: T0 + 3 * ORA, storico: true, pos: 0 });
  assert.equal(s.dal, null, 'la prima visita è arrivata con la scheda, non con la seconda');
  assert.equal(s.ignota, false);
  // E Avanti fino in fondo riprende l'ora della seconda visita.
  s = Arrivo.naviga(s, { url: 'https://giornale.example/', adesso: T0 + 4 * ORA, storico: true, pos: 2 });
  assert.equal(s.dal, iso(T0 + 2 * ORA));
});

test('una voce della cronologia di cui non si sa l\'ora non diventa «appena arrivata»', () => {
  let s = apri('https://giornale.example/b', { dal: iso(T0) });
  s = Arrivo.naviga(s, { url: 'https://giornale.example/mai-vista', adesso: T0 + ORA, storico: true, pos: 1 });
  assert.equal(s.ignota, true);
  assert.equal(s.dal, null);
  const riga = PROMPTS.aperturaScheda({ apertaIl: iso(T0 - ORA), paginaDal: s.dal, paginaIgnota: s.ignota, adesso: T0 + ORA });
  assert.match(riga, /tornata dalla cronologia/);
  assert.doesNotMatch(riga, /meno di un minuto/);
  // I cambi d'indirizzo di quella pagina restano senza ora, e ritornarci dice ancora che non si sa.
  s = Arrivo.naviga(s, { url: 'https://giornale.example/mai-vista?p=2', adesso: T0 + ORA, inPagina: true, pos: 2 });
  s = Arrivo.naviga(s, { url: 'https://giornale.example/c', adesso: T0 + 2 * ORA, pos: 3 });
  s = Arrivo.naviga(s, { url: 'https://giornale.example/mai-vista?p=2', adesso: T0 + 3 * ORA, storico: true, pos: 2 });
  assert.equal(s.ignota, true);
  // Una voce senza posto (una pagina che non si riapre) dice che non si sa, mai un'ora presa da un'altra voce.
  assert.equal(Arrivo.naviga(s, { url: 'https://giornale.example/c', storico: true }).ignota, true);
  // Riaperta dopo un riavvio resta senza ora, anche quando la sua vista la ricarica.
  const riaperta = apri('https://giornale.example/x', { ignota: true });
  assert.equal(riaperta.ignota, true);
  assert.equal(riaperta.dal, null);
});

test('ricaricare la stessa pagina non è un arrivo; ricaricare dopo una pagina d\'errore sì', () => {
  let s = apri('https://sito.example/a');
  s = Arrivo.naviga(s, { url: 'https://sito.example/b', adesso: T0, pos: 1 });
  s = Arrivo.naviga(s, { url: 'https://sito.example/b', adesso: T0 + ORA, pos: 1 });
  assert.equal(s.dal, iso(T0));
  s = Arrivo.naviga(s, { url: 'filo://errore/rete.html?u=https%3A%2F%2Fsito.example%2Fb', adesso: T0 + 2 * ORA, pos: 1 });
  s = Arrivo.naviga(s, { url: 'https://sito.example/b', adesso: T0 + 3 * ORA, pos: 1 });
  assert.equal(s.dal, iso(T0 + 3 * ORA), 'la pagina richiesta arriva davvero adesso');
});

test('le voci ricordate hanno un tetto, e oltre si scordano le più vecchie', () => {
  let s = apri('https://mappa.example/');
  for (let i = 0; i < Arrivo.MAX_VOCI + 50; i++) s = Arrivo.naviga(s, { url: `https://mappa.example/@${i}`, adesso: T0, inPagina: true, pos: i + 1 });
  assert.equal(s.voci.size, Arrivo.MAX_VOCI);
  assert.equal(Arrivo.naviga(s, { url: 'https://mappa.example/', storico: true, pos: 0 }).ignota, true);
  assert.equal(Arrivo.naviga(s, { url: `https://mappa.example/@${Arrivo.MAX_VOCI + 49}`, storico: true, pos: Arrivo.MAX_VOCI + 50 }).ignota, false);
});

test('#1717.1 la voce scartata da Chromium si scorda, e le voci dopo ritrovano la loro ora un posto prima', () => {
  let s = apri('https://sito.example/0');
  s = Arrivo.naviga(s, { url: 'https://sito.example/1', adesso: T0 + 1 * ORA, pos: 1 });
  s = Arrivo.naviga(s, { url: 'https://sito.example/2', adesso: T0 + 2 * ORA, pos: 2 });
  // La vista comincia al posto 0: la voce 0 se ne va, e la pagina nuova arriva al posto 2.
  s = Arrivo.scala(s, 0);
  s = Arrivo.naviga(s, { url: 'https://sito.example/3', adesso: T0 + 3 * ORA, pos: 2 });
  let indietro = Arrivo.naviga(s, { url: 'https://sito.example/2', storico: true, pos: 1 });
  assert.equal(indietro.dal, iso(T0 + 2 * ORA));
  indietro = Arrivo.naviga(indietro, { url: 'https://sito.example/1', storico: true, pos: 0 });
  assert.equal(indietro.dal, iso(T0 + 1 * ORA));
  // Le voci prima della vista non si spostano.
  assert.equal(Arrivo.scala(s, 5).voci.get('1 https://sito.example/2'), iso(T0 + 2 * ORA));
});
