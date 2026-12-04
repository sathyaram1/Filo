// Chi giudica le schede chiuse da cancellare (e chi riordina la ricerca) vede quando ognuna è stata chiusa e che giorno
// è adesso (#825.5): «cancella le pagine di ieri» ha di che decidere. E «ieri» detto da solo diventa una finestra.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/contenutoEsterno.js');
require('../../src/shared/filoEventi.js');
const C = require('../../src/main/services/contestoArchivio.js');

const ORA = new Date(2026, 11, 4, 17, 40);
const IERI = new Date(2026, 11, 3, 10, 15).toISOString();
const OGGI = new Date(2026, 11, 4, 9, 5).toISOString();
const voci = [
  { id: 'a', title: 'Ricetta del pane', url: 'https://cucina.test/pane', snippet: 'farina e lievito', closedAt: OGGI },
  { id: 'b', title: 'Orari dei treni', url: 'https://treni.test/', snippet: 'partenze', closedAt: IERI },
  { id: 'c', title: 'Senza data', url: 'https://x.test/', snippet: '' },
];

test('ogni scheda porta la sua data di chiusura e il contesto porta la data di adesso', () => {
  const [sistema, utente] = C.messaggiCancella('cancella le pagine di ieri', voci, { ora: ORA });
  assert.match(sistema.content, /quando è stata chiusa/);
  assert.match(utente.content, /Adesso: venerdì 4 dicembre 2026 alle ore 17:40/);
  assert.match(utente.content, /#0 Ricetta del pane · cucina\.test · chiusa venerdì 4 dicembre 2026 alle ore 09:05/);
  assert.match(utente.content, /#1 Orari dei treni · treni\.test · chiusa giovedì 3 dicembre 2026 alle ore 10:15/);
  assert.match(utente.content, /#2 Senza data · x\.test · chiusa in data sconosciuta/);
});

test('anche il riordino della ricerca vede date e data di adesso', () => {
  const [, utente] = C.messaggiRiordino('treni di ieri', voci, { ora: ORA });
  assert.match(utente.content, /Adesso: giovedì 4 dicembre 2026/);
  assert.match(utente.content, /#1 Orari dei treni · chiusa mercoledì 3 dicembre 2026/);
});

test('«ieri» detto da solo è la finestra di ieri; una richiesta ambigua non ne ha', () => {
  const p = C.periodoDetto('cancella dall\'archivio le pagine di ieri', { ora: ORA });
  assert.equal(Date.parse(p.da), new Date(2026, 11, 3).getTime());
  assert.equal(Date.parse(p.a), new Date(2026, 11, 4).getTime() - 1);
  assert.equal(C.periodoDetto('le pagine di oggi e di ieri', { ora: ORA }), null);
  assert.equal(C.periodoDetto('l\'altro ieri', { ora: ORA }), null);
  assert.equal(C.periodoDetto('ricette', { ora: ORA }), null);
});

test('le parole che dicono quando, accenti o no', () => {
  for (const q of ['ieri', 'stamattina', 'la settimana scorsa', 'lunedì', 'lunedi', 'il mese scorso', '3 dicembre']) {
    assert.ok(C.parlaDiTempo(q), q);
  }
  for (const q of ['ricette di pane', 'orario', 'giornale', 'treni']) assert.ok(!C.parlaDiTempo(q), q);
});
