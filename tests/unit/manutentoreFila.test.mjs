// La fila nello stato del manutentore (#3033): una riga per ogni lavoro in fila non partito, col perché del server; le
// opzioni del comando (`priorita … --fermo`, `stato --fila`) arrivano al server. La rete è finta (fetch sostituito).

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { righeFila, righeQuanto } from '../../scripts/lib/fila-stato.mjs';
import { righeStato, main } from '../../scripts/manutentore.mjs';

const CHIAVE = { env: { FILO_MANUTENTORE_KEY: 'chiave-di-prova' }, root: resolve(dirname(fileURLToPath(import.meta.url)), '..', '..') };

function serverFinto(t, risposte) {
  const corpi = [];
  const prima = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    corpi.push(b);
    const r = typeof risposte[b.op] === 'function' ? risposte[b.op](b) : risposte[b.op];
    const [status, body] = r || [400, { ok: false, reason: 'malformed', detail: `op ${b.op}` }];
    return { status, ok: status < 300, text: async () => JSON.stringify(body) };
  };
  const out = []; const err = [];
  const [l, e] = [console.log, console.error];
  console.log = (...a) => out.push(a.join(' ')); console.error = (...a) => err.push(a.join(' '));
  t.after(() => { globalThis.fetch = prima; console.log = l; console.error = e; });
  return { corpi, out, err };
}

const fila = {
  accesa: true, tetto: 200, inFila: 3, emergenze: 1, posti: 0,
  lavori: [
    { numero: '90', priorita: 3, partito: true },
    { numero: '100', priorita: 2, parte: true },
    { numero: '101', priorita: 2, filaDal: '2026-12-02T10:11:12.000Z', perche: 'file occupati da #90 (src/a.js)', prenota: true },
    { numero: '102', priorita: 2, perche: 'posti finiti' },
  ],
};

test('per ogni lavoro in fila non partito, il perché; chi parte in una riga; i partiti no', () => {
  assert.deepEqual(righeFila(fila), [
    'Fila accesa: 3 lavori a 2 su un tetto di 200, 1 a 3, posti liberi 0.',
    '- partono: #100',
    '- #101 (2, in fila dal 2026-12-02T10:11): file occupati da #90 (src/a.js); prenota i suoi file',
    '- #102 (2): posti finiti',
  ]);
});

test('spenta e non chiesta niente, illeggibile lo dice, un numero ignoto è un trattino', () => {
  assert.deepEqual(righeFila(undefined), []);
  assert.deepEqual(righeFila({ errore: 'timeout' }), ['Fila: non si legge adesso (timeout).']);
  assert.equal(righeFila({ accesa: false, lavori: [] })[0], 'Fila spenta (anteprima): - lavori a 2 su un tetto di -, - a 3, posti liberi -.');
});

test('con la fila accesa lo stato non mostra più il perché dell’ordine scritto a mano', () => {
  const st = { ordine: ['5'], attese: { atMs: 1, voci: [{ numero: '5', motivo: 'vecchio' }] }, fila };
  const righe = righeStato(st).join('\n');
  assert.match(righe, /Fila accesa/);
  assert.doesNotMatch(righe, /Perché non partono/);
  assert.match(righeStato(Object.assign({}, st, { fila: undefined })).join('\n'), /Perché non partono/);
});

test('priorita … 1 --fermo porta al server su cosa è fermo, e la risposta lo ripete', async (t) => {
  const s = serverFinto(t, {
    schede: [200, { ok: true, schede: [{ num: '812', priorita: 2 }] }],
    priorita: (b) => [200, { ok: true, numero: '812', da: 2, a: b.dati.priorita, ...(b.dati.fermo ? { fermo: b.dati.fermo } : {}) }],
  });
  assert.equal(await main(['priorita', '812', '1', '--fermo', 'aspetta la domanda D-12'], CHIAVE), 0);
  const chiesta = s.corpi.find((c) => c.op === 'priorita');
  assert.deepEqual(chiesta.dati, { numero: '812', priorita: 1, fermo: 'aspetta la domanda D-12' });
  assert.match(s.out.join('\n'), /#812: priorità da 2 a 1, fermo: aspetta la domanda D-12\./);
  assert.equal(await main(['priorita', '812', '1'], CHIAVE), 0);
  assert.deepEqual(s.corpi.filter((c) => c.op === 'priorita')[1].dati, { numero: '812', priorita: 1 }, 'senza --fermo resta «da giudicare»');
});

test('#3034: quanto manca, fila corta coi da giudicare, i fermi con l’età, gli incagliati, il partito da controllare', () => {
  const NOW = Date.parse('2026-12-10T12:00:00Z');
  const righe = righeFila({
    accesa: true, tetto: 200, inFila: 2, emergenze: 0, posti: 3, fusioniAlGiorno: 2.3,
    lavori: [
      { numero: '30', priorita: 2, partito: true, perche: 'da controllare che serva ancora (tornato da un’approvazione)', davanti: 0, giorni: 0 },
      { numero: '31', priorita: 2, perche: 'file occupati da #29', davanti: 1 },
      { numero: '29', priorita: 2, partito: true, davanti: 2 },
    ],
    corta: { posti: 3, daGiudicare: 41 },
    fermi: [{ numero: '12', su: 'domanda D-9', causa: 'domanda', dalMs: NOW - 3 * 86400e3 }, { numero: '13', su: 'aspetta #14', causa: 'attesa', dalMs: NOW - 5 * 3600e3 }],
    incagliati: [{ numero: '29', ore: 16, dietro: ['31'] }],
  }, NOW);
  assert.deepEqual(righe, [
    'Fila accesa: 2 lavori a 2 su un tetto di 200, 0 a 3, posti liberi 3, fusioni al giorno 2,3.',
    'Fila corta: 3 posti liberi e nessun lavoro in fila può partire; a 1 da giudicare: 41.',
    '- #30 (2, 0 davanti, circa 0 giorni): da controllare che serva ancora (tornato da un’approvazione)',
    '- #31 (2, 1 davanti, giorni -): file occupati da #29',
    '- incagliato #29: tiene i suoi file da 16 ore, fermi dietro: #31 (solo segnalato: niente si ferma).',
    'Fermi della fila (a 1, rientrano da soli): #12 (domanda D-9, da 3 giorni); #13 (aspetta #14, da 5 ore).',
  ]);
  assert.match(righeFila({ accesa: true, lavori: [], corta: { posti: 2 } }).join('\n'), /da giudicare: -\./, 'un conto che non si sa è un trattino');
});

test('#3043: la testa della fila porta la sua lunghezza in giorni, quella dell\'ultimo lavoro', () => {
  const f = { accesa: true, tetto: 200, inFila: 2, emergenze: 0, posti: 0, fusioniAlGiorno: 4,
    lavori: [{ numero: '1', priorita: 2, parte: true, davanti: 0, giorni: 0 }, { numero: '2', priorita: 2, perche: 'posti finiti', davanti: 1, giorni: 0.3 }] };
  assert.equal(righeFila(f)[0], 'Fila accesa: 2 lavori a 2 su un tetto di 200, 0 a 3, posti liberi 0, fusioni al giorno 4, la fila in giorni: circa 0,3 giorni.');
});

test('#4009: quanti lavori iniziati aspettano un biglietto e da quante ore il più vecchio; un server vecchio non ha la riga', () => {
  const f = { accesa: true, lavori: [] };
  const riga = (x) => righeFila(Object.assign({}, f, { inAttesaDiBiglietto: x })).slice(1);
  assert.deepEqual(riga({ quanti: 24, orePiuVecchio: 38 }), ['Iniziati che aspettano un biglietto: 24, il più vecchio da 38 ore.']);
  assert.deepEqual(riga({ quanti: 0 }), ['Iniziati che aspettano un biglietto: 0.']);
  assert.deepEqual(riga({}), ['Iniziati che aspettano un biglietto: -, il più vecchio da - ore.']);
  assert.deepEqual(righeFila(f).slice(1), []);
});

test('quanto [N]: la voce in parole e i conti; spenta lo dice; un server vecchio anche', async (t) => {
  assert.deepEqual(righeQuanto({ ok: true, accesa: true, inFila: 9, daGiudicare: 40, fusioniAlGiorno: 3, voce: { numero: '812', posto: 2, davanti: 4, giorni: 1.3 } }), [
    '#812 in fila (2): 4 davanti, circa 1,3 giorni.',
    'Fila: 9 lavori, a 1 da giudicare 40, fusioni al giorno 3 (media di tre giorni).',
  ]);
  assert.equal(righeQuanto({ ok: true, accesa: true, inFila: 0, daGiudicare: 3, voce: { numero: '5', posto: 1, lettiPrima: 2 } })[0], '#5 a 1, da giudicare: 2 letti prima di lui.');
  assert.match(righeQuanto({ ok: true, accesa: true, inFila: 0, daGiudicare: 3 })[0], /fusioni al giorno -/);
  assert.deepEqual(righeQuanto({ ok: true, accesa: false }), ['Fila spenta: quanto manca non si stima.']);
  assert.deepEqual(righeQuanto(undefined), ['Quanto manca: il server non lo dice.']);
  const s = serverFinto(t, { stato: (b) => [200, { ok: true, ordine: [], quanto: { ok: true, accesa: true, inFila: 1, daGiudicare: 0, voce: { numero: '812', posto: 2, davanti: 0 } } }] });
  assert.equal(await main(['quanto', '#812'], CHIAVE), 0);
  assert.deepEqual(s.corpi[0].dati, { quanto: '812' });
  assert.match(s.out.join('\n'), /#812 in fila \(2\): 0 davanti, giorni -\./);
  assert.equal(await main(['quanto'], CHIAVE), 0);
  assert.deepEqual(s.corpi[1].dati, { quanto: '' }, 'senza numero i conti');
  assert.equal(await main(['quanto', 'abc'], CHIAVE), 1);
});

test('stato --fila chiede la fila al server anche spenta, e la mostra come anteprima', async (t) => {
  const s = serverFinto(t, { stato: (b) => [200, { ok: true, ordine: [], ...(b.dati.fila ? { fila: { accesa: false, tetto: 200, inFila: 0, emergenze: 0, posti: 3, lavori: [] } } : {}) }] });
  assert.equal(await main(['stato', '--fila'], CHIAVE), 0);
  assert.deepEqual(s.corpi[0].dati, { fila: true });
  assert.match(s.out.join('\n'), /Fila spenta \(anteprima\): 0 lavori a 2 su un tetto di 200/);
  assert.equal(await main(['stato'], CHIAVE), 0);
  assert.deepEqual(s.corpi[1].dati, {}, 'senza --fila non la chiede');
});
