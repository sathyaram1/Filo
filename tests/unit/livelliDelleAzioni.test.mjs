// Il livello di ogni azione di Filo, com'era prima che il registro fosse diviso (#3521): un livello che si abbassa toglie
// una domanda all'utente senza che si veda. Chi ne cambia uno apposta cambia la riga qui; un'azione nuova ne aggiunge una.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['capabilities', 'constants', 'contenutoEsterno', 'preferences', 'themeTokens', 'cmdClassify', 'zoomPagina', 'autonomia',
  'traduzioneDellaPagina', 'agirePagina', 'riquadroAltraApp', 'actionLevels']) require(`../../src/shared/${f}.js`);
const L = globalThis.SN_ACTION_LEVELS;

// Gli argomenti che spostano un livello, tutti dati a ogni azione.
const CASI = [
  {},
  { per_sempre: true, tutte: true, _righe: ['a'], _tutto: true },
  { url: 'https://e.example', query: 'x', operazione: 'aggiungi', indirizzo: 'https://e.example', _exfil: true, _exfilReason: 'porta dati' },
  { url: 'file:///x', _fileNonScritto: true, _fileDelComputer: '/x' },
  { testo: 'mi chiamo Anna', chiave: 'stile', valore: 'breve', _accoglienza: true },
  { chiave: 'safebrowsing', valore: 'false' },
  { chiave: 'autonomia', valore: 'spinta' },
  { token: 'text', valore: '#ffffff', _illegible: true },
  { _livelloCambio: 2, _allentaCambio: true, _fraseCambio: 'x' },
  { pulsante: 'ripristina_tutto', _ripristino: { frasi: ['a', 'b'], livello: 2 } },
  { cosa: 'esci', comando: 'quit' },
  { comando: 'ls' },
  { comando: 'mkdir nuova' },
  { comando: 'sudo rm -rf /' },
  { _bersaglio: { costo: 3, genere: 'acquisto', etichetta: 'Paga', sito: 'e.example' }, testo: 'ciao' },
  { _richiestaSistema: { acceso: false } },
  { _richiestaSistema: { nome: 'Cuffie', dimentica: true } },
  { _finestra: { nome: 'Banca', filo: true, delicata: true } },
  { _gestione: { nome: 'n', dopo: '1', prima: '2', allenta: true } },
];

// «campo|costi visti sui casi»: le azioni.
const ATTESI = {
};

test('il livello e il campo di ogni azione sono quelli scritti qui', () => {
  const attesi = Object.fromEntries(Object.entries(ATTESI).flatMap(([k, tipi]) => tipi.split(' ').map((t) => [t, k])));
  const veri = Object.fromEntries(Object.keys(L.REGISTRY).map((type) => {
    const costi = [...new Set(CASI.map((c) => L.costoFor({ type, ...c })))].sort();
    return [type, `${L.campoFor({ type })}|${costi.join(',')}`];
  }));
  assert.deepEqual(veri, attesi);
});
