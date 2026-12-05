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
  assert.match(utente.content, /Adesso: venerdì 4 dicembre 2026/);
  assert.match(utente.content, /#1 Orari dei treni · chiusa giovedì 3 dicembre 2026/);
});

test('«ieri» detto da solo è la finestra di ieri; una richiesta ambigua non ne ha', () => {
  const p = C.periodoDetto('cancella dall\'archivio le pagine di ieri', { ora: ORA });
  assert.equal(Date.parse(p.da), new Date(2026, 11, 3).getTime());
  assert.equal(Date.parse(p.a), new Date(2026, 11, 4).getTime() - 1);
  assert.equal(C.periodoDetto('le pagine di oggi e di ieri', { ora: ORA }), null);
  assert.equal(C.periodoDetto('ricette', { ora: ORA }), null);
  assert.equal(C.periodoDetto('ora cancella le pagine di calcio', { ora: ORA }), null);
  assert.equal(C.periodoDetto('le ultime pagine sulle ore di lavoro', { ora: ORA }), null);
});

test('le finestre dette a parole: un giorno, una parte del giorno, le ultime N ore, la settimana e il mese scorsi', () => {
  const ms = (p) => [Date.parse(p.da), Date.parse(p.a)];
  const giorno = (dd, h0 = 0, h1 = 24) => [new Date(2026, 11, dd, h0).getTime(), new Date(2026, 11, dd, h1).getTime() - 1];
  assert.deepEqual(ms(C.periodoDetto('cancella le pagine che ho chiuso ieri', { ora: ORA })), giorno(3));
  assert.deepEqual(ms(C.periodoDetto('le pagine di calcio di ieri sera', { ora: ORA })), giorno(3, 18, 24));
  assert.deepEqual(ms(C.periodoDetto('l\'altro ieri', { ora: ORA })), giorno(2));
  assert.deepEqual(ms(C.periodoDetto('tre giorni fa', { ora: ORA })), giorno(1));
  assert.deepEqual(ms(C.periodoDetto('stamattina', { ora: ORA })), giorno(4, 0, 12));
  assert.deepEqual(ms(C.periodoDetto('le ultime 3 ore', { ora: ORA })), [ORA.getTime() - 3 * 3600_000, ORA.getTime()]);
  assert.deepEqual(ms(C.periodoDetto('nell\'ultima ora', { ora: ORA })), [ORA.getTime() - 3600_000, ORA.getTime()]);
  assert.deepEqual(ms(C.periodoDetto('gli ultimi due giorni', { ora: ORA })), [ORA.getTime() - 48 * 3600_000, ORA.getTime()]);
  // Il 4 dicembre 2026 è venerdì: la settimana scorsa va da lunedì 23 a domenica 29 novembre.
  assert.deepEqual(ms(C.periodoDetto('la settimana scorsa', { ora: ORA })), [new Date(2026, 10, 23).getTime(), new Date(2026, 10, 30).getTime() - 1]);
  assert.deepEqual(ms(C.periodoDetto('il mese scorso', { ora: ORA })), [new Date(2026, 10, 1).getTime(), new Date(2026, 11, 1).getTime() - 1]);
});

test('solo un periodo vero fa guardare tutto l\'archivio al giudice: «ora», «le ultime», «ore» no', () => {
  for (const q of ['le pagine di martedì', 'quelle di novembre', 'la settimana scorsa', 'ieri']) assert.ok(C.diceUnPeriodo(q), q);
  for (const q of ['ora cancella le pagine di calcio', 'le ultime ricette', 'le ore di lavoro', 'gli ultimi giorni', 'recenti']) {
    assert.ok(!C.diceUnPeriodo(q), q);
  }
});

test('le parole che dicono quando, accenti o no', () => {
  for (const q of ['ieri', 'stamattina', 'la settimana scorsa', 'lunedì', 'lunedi', 'il mese scorso', '3 dicembre']) {
    assert.ok(C.parlaDiTempo(q), q);
  }
  for (const q of ['ricette di pane', 'orario', 'giornale', 'treni']) assert.ok(!C.parlaDiTempo(q), q);
});
