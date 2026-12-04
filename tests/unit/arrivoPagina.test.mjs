// #826.1 — da quando c'è la pagina in vista: un cambio d'indirizzo nella stessa pagina non è un arrivo, e tornando
// indietro o avanti si riprende l'ora di quella voce (o si dice che non si sa), mai «appena arrivata».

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

test('pushState e ancore non spostano l\'ora d\'arrivo della pagina', () => {
  let s = Arrivo.nuovo('https://mappa.example/');
  s = Arrivo.naviga(s, { url: 'https://mappa.example/@45,9,12z', adesso: T0 + 2 * ORA, inPagina: true });
  s = Arrivo.naviga(s, { url: 'https://mappa.example/@45,9,13z#strato', adesso: T0 + 2 * ORA, inPagina: true });
  assert.equal(s.dal, null, 'la pagina è ancora quella arrivata con la scheda');
  // Dopo un collegamento vero la pagina nuova ha la sua ora, e i suoi cambi d'indirizzo la tengono.
  s = Arrivo.naviga(s, { url: 'https://mappa.example/percorso', adesso: T0 + 3 * ORA });
  s = Arrivo.naviga(s, { url: 'https://mappa.example/percorso?filtro=bici', adesso: T0 + 5 * ORA, inPagina: true });
  assert.equal(s.dal, iso(T0 + 3 * ORA));
});

test('A → B → Indietro: A riprende la sua ora; Avanti: B la sua', () => {
  let s = Arrivo.nuovo('https://giornale.example/a');
  s = Arrivo.naviga(s, { url: 'https://giornale.example/a2', adesso: T0 + 1 * ORA });
  s = Arrivo.naviga(s, { url: 'https://giornale.example/b', adesso: T0 + 2 * ORA });
  assert.equal(s.dal, iso(T0 + 2 * ORA));
  s = Arrivo.naviga(s, { url: 'https://giornale.example/a2', adesso: T0 + 4 * ORA, storico: true });
  assert.equal(s.dal, iso(T0 + 1 * ORA));
  assert.equal(s.ignota, false);
  s = Arrivo.naviga(s, { url: 'https://giornale.example/a', adesso: T0 + 4 * ORA, storico: true });
  assert.equal(s.dal, null, 'la prima pagina è arrivata con la scheda');
  s = Arrivo.naviga(s, { url: 'https://giornale.example/b', adesso: T0 + 5 * ORA, storico: true });
  assert.equal(s.dal, iso(T0 + 2 * ORA));
});

test('una voce della cronologia di cui non si sa l\'ora non diventa «appena arrivata»', () => {
  let s = Arrivo.nuovo('https://giornale.example/b', { dal: iso(T0) });
  s = Arrivo.naviga(s, { url: 'https://giornale.example/mai-vista', adesso: T0 + ORA, storico: true });
  assert.equal(s.ignota, true);
  assert.equal(s.dal, null);
  const riga = PROMPTS.aperturaScheda({ apertaIl: iso(T0 - ORA), paginaDal: s.dal, paginaIgnota: s.ignota, adesso: T0 + ORA });
  assert.match(riga, /tornata dalla cronologia/);
  assert.doesNotMatch(riga, /meno di un minuto/);
  // I cambi d'indirizzo di quella pagina restano senza ora, e ritornarci dice ancora che non si sa.
  s = Arrivo.naviga(s, { url: 'https://giornale.example/mai-vista?p=2', adesso: T0 + ORA, inPagina: true });
  s = Arrivo.naviga(s, { url: 'https://giornale.example/c', adesso: T0 + 2 * ORA });
  s = Arrivo.naviga(s, { url: 'https://giornale.example/mai-vista?p=2', adesso: T0 + 3 * ORA, storico: true });
  assert.equal(s.ignota, true);
  // Riaperta dopo un riavvio, resta senza ora.
  assert.equal(Arrivo.nuovo('https://giornale.example/x', { ignota: true }).ignota, true);
});

test('ricaricare la stessa pagina non è un arrivo; ricaricare dopo una pagina d\'errore sì', () => {
  let s = Arrivo.nuovo('https://sito.example/a');
  s = Arrivo.naviga(s, { url: 'https://sito.example/b', adesso: T0 });
  s = Arrivo.naviga(s, { url: 'https://sito.example/b', adesso: T0 + ORA });
  assert.equal(s.dal, iso(T0));
  s = Arrivo.naviga(s, { url: 'filo://errore/rete.html?u=https%3A%2F%2Fsito.example%2Fb', adesso: T0 + 2 * ORA });
  s = Arrivo.naviga(s, { url: 'https://sito.example/b', adesso: T0 + 3 * ORA });
  assert.equal(s.dal, iso(T0 + 3 * ORA), 'la pagina richiesta arriva davvero adesso');
});

test('le voci ricordate hanno un tetto, e oltre si scordano le più vecchie', () => {
  let s = Arrivo.nuovo('https://mappa.example/');
  for (let i = 0; i < Arrivo.MAX_VOCI + 50; i++) s = Arrivo.naviga(s, { url: `https://mappa.example/@${i}`, adesso: T0, inPagina: true });
  assert.equal(s.voci.size, Arrivo.MAX_VOCI);
  assert.equal(Arrivo.naviga(s, { url: 'https://mappa.example/', storico: true }).ignota, true);
  assert.equal(Arrivo.naviga(s, { url: `https://mappa.example/@${Arrivo.MAX_VOCI + 49}`, storico: true }).ignota, false);
});
