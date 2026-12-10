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

test('stato --fila chiede la fila al server anche spenta, e la mostra come anteprima', async (t) => {
  const s = serverFinto(t, { stato: (b) => [200, { ok: true, ordine: [], ...(b.dati.fila ? { fila: { accesa: false, tetto: 200, inFila: 0, emergenze: 0, posti: 3, lavori: [] } } : {}) }] });
  assert.equal(await main(['stato', '--fila'], CHIAVE), 0);
  assert.deepEqual(s.corpi[0].dati, { fila: true });
  assert.match(s.out.join('\n'), /Fila spenta \(anteprima\): 0 lavori a 2 su un tetto di 200/);
  assert.equal(await main(['stato'], CHIAVE), 0);
  assert.deepEqual(s.corpi[1].dati, {}, 'senza --fila non la chiede');
});
