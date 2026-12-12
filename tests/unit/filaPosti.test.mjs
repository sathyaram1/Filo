// Il posto di una riga in Gestione (#3114): la voce del selettore, il testo sulla riga e nel suo hover, l'ordine dentro
// una voce; e quali lavori stanno in Aspettano (fermi sull'owner) invece che nei Ricevuti o nella Fila.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'feedbackStatus.js'));
require(join(ROOT, 'src', 'shared', 'feedbackThread.js'));
require(join(ROOT, 'src', 'shared', 'manageReview.js'));
require(join(ROOT, 'src', 'shared', 'filaPosti.js'));
const MR = globalThis.SN_MANAGE_REVIEW;
const P = globalThis.SN_FILA_POSTI;

const fb = (id, extra = {}) => Object.assign({ _id: id, seq: 1, status: 'todo' }, extra);

test('il posto: senza priorità è 1 da giudicare, il fermo porta il suo motivo, una cifrata non ha posto', () => {
  assert.deepEqual(P.postoDi(fb('a')), { posto: 1, motivo: 'da_giudicare' });
  assert.deepEqual(P.postoDi(fb('a', { priority: '' })), { posto: 1, motivo: 'da_giudicare' });
  assert.deepEqual(P.postoDi(fb('a', { priority: 2 })), { posto: 2 });
  assert.deepEqual(P.postoDi(fb('a', { priority: '0' })), { posto: 0 });
  assert.deepEqual(P.postoDi(fb('a', { priority: 1, posto1: { motivo: 'fermo', su: 'domanda D-12', causa: 'domanda' } })),
    { posto: 1, motivo: 'fermo', su: 'domanda D-12', causa: 'domanda' });
  assert.equal(P.postoDi(fb('a', { priority: 'FENC1:xyz' })), null);
  assert.equal(P.postoDi(fb('a', { priority: 7 })), null);
});

test('il testo sulla riga: posto e giorni dal server, un numero che manca è un trattino', () => {
  assert.equal(P.testoPosto(fb('a', { priority: 2 }), { davanti: 33, giorni: 2 }), 'in fila: 34°, circa 2 giorni');
  assert.equal(P.testoPosto(fb('a', { priority: 2 }), { davanti: 0, giorni: 0.5 }), 'in fila: 1°, circa 0,5 giorni');
  assert.equal(P.testoPosto(fb('a', { priority: 2 }), { davanti: 4 }), 'in fila: 5°, giorni -');
  assert.equal(P.testoPosto(fb('a', { priority: 2 }), undefined), 'in fila: -');
  assert.equal(P.testoPosto(fb('a', { priority: 3 }), { davanti: 0 }), 'emergenza: 1°');
  assert.equal(P.testoPosto(fb('a', { priority: 3 })), 'emergenza: -');
  assert.equal(P.testoPosto(fb('a'), { lettiPrima: 4 }), 'da giudicare');
  assert.equal(P.testoPosto(fb('a'), { rimandi: 1 }), 'da giudicare, rimandato 1 volta');
  assert.equal(P.testoPosto(fb('a'), { rimandi: 3 }), 'da giudicare, rimandato 3 volte');
  assert.equal(P.testoPosto(fb('a', { priority: 1, posto1: { motivo: 'fermo', su: 'domanda D-123' } })), 'fermo: aspetta D-123');
  assert.equal(P.testoPosto(fb('a', { priority: 1, posto1: { motivo: 'fermo', su: "approvazione L5 dell'owner" } })), 'fermo: approvazione L5');
  assert.equal(P.testoPosto(fb('a', { priority: 1, posto1: { motivo: 'fermo', su: 'aspetta #77' } })), 'fermo: aspetta #77');
  assert.equal(P.testoPosto(fb('a', { priority: 0 })), 'catalogo');
  assert.equal(P.testoPosto(fb('a', { status: 'done', priority: 2 })), 'fuso, esce con la prossima versione');
  assert.equal(P.testoPosto(fb('a', { priority: 'FENC1:x' })), 'posto: -');
});

test('l’hover: perché un lavoro in fila non parte, quanti letti prima di un da giudicare', () => {
  assert.equal(P.titoloPosto(fb('a', { priority: 2 }), { davanti: 3, giorni: 1.5 }, { perche: 'file occupati da #10' }),
    'In fila\n3 davanti\nCirca 1,5 giorni\nNon parte: file occupati da #10');
  assert.equal(P.titoloPosto(fb('a', { priority: 2 }), { davanti: 0 }, { partito: true }), 'In fila\n0 davanti\nIn corso');
  assert.equal(P.titoloPosto(fb('a', { priority: 3 }), undefined, null), 'Emergenze\nDavanti: -');
  assert.equal(P.titoloPosto(fb('a'), { lettiPrima: 12 }), 'Fuori dalla fila\n12 verranno letti prima di lui');
  assert.equal(P.titoloPosto(fb('a'), {}), 'Fuori dalla fila\n- verranno letti prima di lui');
});

test('le voci: ogni riga in una sola, un fuso nella fila, l’ordine per posto e per prossimo letto', () => {
  const righe = [
    fb('c', { priority: 2 }), fb('a', { priority: 2 }), fb('f', { priority: 2, status: 'done' }), fb('b', { priority: 2 }),
    fb('e', { priority: 3 }), fb('g'), fb('h'), fb('i', { priority: 1, posto1: { motivo: 'fermo', su: 'aspetta #1' } }), fb('z', { priority: 0 }),
  ];
  const v = P.partiziona(righe);
  assert.deepEqual(Object.fromEntries(P.POSTI.map((p) => [p, v[p].map((x) => x._id)])), { 3: ['e'], 2: ['c', 'a', 'f', 'b'], 1: ['g', 'h', 'i'], 0: ['z'] });
  const voci = { a: { davanti: 1 }, b: { davanti: 2 }, c: { davanti: 3 }, g: { lettiPrima: 5 }, h: { lettiPrima: 0 } };
  assert.deepEqual(P.ordina(v[2], 2, voci).map((x) => x._id), ['a', 'b', 'c', 'f']);
  assert.deepEqual(P.ordina(v[1], 1, voci, 'lettura').map((x) => x._id), ['h', 'g', 'i']);
  assert.deepEqual(P.ordina(v[1], 1, voci, 'smart').map((x) => x._id), ['g', 'h', 'i'], 'gli altri ordini restano quelli di oggi');
});

test('la voce ricordata: una storta vale la fila', () => {
  assert.equal(P.voceSalvata('0'), 0);
  assert.equal(P.voceSalvata('3'), 3);
  assert.equal(P.voceSalvata(null), 2);
  assert.equal(P.voceSalvata(''), 2);
  assert.equal(P.voceSalvata('9'), 2);
});

test('Aspettano: i lavori fermi sull’owner; nei Ricevuti i nuovi, nella Fila chi aspetta un altro feedback', () => {
  const domanda = fb('d', { status: 'todo', domandeBloccanti: ['D-5'] });
  const l4 = fb('l4', { status: 'design', statusReason: 'secaudit', branch: 'worker/x' });
  const l5 = fb('l5', { status: 'design', statusReason: 'l5', branch: 'worker/y' });
  const iniziato = fb('loop', { status: 'design', statusReason: 'loop', branch: 'worker/z' });
  const nuovo = fb('nuovo', { status: 'design', statusReason: 'clarify' });
  const allineato = fb('al', { status: 'aligned' });
  const attesa = fb('att', { status: 'todo', waitsFor: [{ id: 'x', num: '9' }] });
  assert.deepEqual([domanda, l4, l5, iniziato].map((f) => MR.fermoSullOwner(f)), ['domanda', 'L4', 'L5', 'decisione']);
  for (const f of [domanda, l4, l5, iniziato]) assert.equal(MR.manageTabFor(f), 'waiting', f._id);
  for (const f of [nuovo, allineato]) assert.equal(MR.manageTabFor(f), 'inbox', f._id);
  assert.equal(MR.manageTabFor(attesa), 'queue');
  // Le azioni restano quelle dello stato: un L4 si rimanda in correzione come dai Ricevuti.
  assert.equal(MR.ownerActionFor(l4, 'accept').label, 'Rimanda in correzione');
  // Risposta data: la domanda non lo ferma più, ed esce da Aspettano.
  assert.equal(MR.manageTabFor({ ...domanda, domandeBloccanti: [] }), 'queue');
});

test('Aspettano si ordina dal fermo più vecchio: l’istante del server, altrimenti l’ultima scrittura', () => {
  const a = fb('a', { status: 'todo', domandeBloccanti: ['D-1'], updatedAt: '2026-12-10T10:00:00Z' });
  const b = fb('b', { status: 'todo', domandeBloccanti: ['D-2'], priority: 1, posto1: { motivo: 'fermo', dalMs: Date.parse('2026-12-01T10:00:00Z') }, updatedAt: '2026-12-11T10:00:00Z' });
  const c = fb('c', { status: 'todo', domandeBloccanti: ['D-3'] });
  assert.equal(MR.fermoDalMs(b), Date.parse('2026-12-01T10:00:00Z'));
  assert.equal(MR.fermoDalMs({ updatedAt: { seconds: 10 } }), 10000);
  assert.equal(MR.fermoDalMs(c), null);
  assert.deepEqual(MR.listForManageTab([c, a, b], 'waiting').map((f) => f._id), ['b', 'a', 'c']);
});
