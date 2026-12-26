// Il ritiro di una segnalazione dall'elenco (#1400): dalla coda se non è partita, dal server se è arrivata. L'elenco dice
// «ritirata» solo quando è vero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ritiraSegnalazione, siRitira, perLaPagina } = require('../../src/main/services/ritiroSegnalazione.js');

function mondo({ stato, feedbackId = 'fb-1', mittente = 'io', annulla = { tolta: false, tentata: false }, server = async () => ({ ok: true }) }) {
  const fatti = [];
  return {
    fatti,
    dip: {
      mie: { elenco: async () => [{ id: 'v1', stato, feedbackId, mittente }], ritirata: async (id) => { fatti.push(`ritirata ${id}`); } },
      coda: {
        annulla: async (id) => { fatti.push(`annulla ${id}`); return annulla; },
        ritiraAppenaPuo: async (id) => { fatti.push(`riprova ${id}`); },
      },
      ingresso: { mittente: async () => 'io', ritira: async (id) => { fatti.push(`server ${id}`); return server(); } },
    },
  };
}

test('mai partita: si toglie dalla coda e il server non lo sa', async () => {
  const m = mondo({ stato: 'in_partenza', feedbackId: '', annulla: { tolta: true, tentata: false } });
  assert.deepEqual(await ritiraSegnalazione('v1', m.dip), { ok: true });
  assert.deepEqual(m.fatti, ['annulla v1', 'ritirata v1']);
});

test('un tentativo c’è stato: si ritira anche dal server, e se lì non c’è vale lo stesso', async () => {
  const m = mondo({ stato: 'in_partenza', feedbackId: '', annulla: { tolta: true, tentata: true }, server: async () => { throw new Error('rete'); } });
  assert.deepEqual(await ritiraSegnalazione('v1', m.dip), { ok: true });
  assert.deepEqual(m.fatti, ['annulla v1', 'server v1', 'ritirata v1']);
});

test('arrivata: la ritira il server, con l’id del documento', async () => {
  const m = mondo({ stato: 'inviata' });
  assert.deepEqual(await ritiraSegnalazione('v1', m.dip), { ok: true });
  assert.deepEqual(m.fatti, ['annulla v1', 'server fb-1', 'ritirata v1']);
});

test('ogni no lascia l’elenco com’era e dice il perché', async () => {
  const casi = [
    [async () => ({ ok: false, reason: 'gia_risolto' }), /già stata sistemata/],
    [async () => ({ ok: false, reason: 'non_tuo' }), /non teneva ancora traccia/],
    [async () => { throw new Error('offline'); }, /riprova/],
  ];
  for (const [server, frase] of casi) {
    const m = mondo({ stato: 'inviata', server });
    const r = await ritiraSegnalazione('v1', m.dip);
    assert.equal(r.ok, false);
    assert.match(r.error, frase);
    assert.ok(!m.fatti.some((f) => f.startsWith('ritirata')), 'non si dice ritirata una segnalazione che non lo è');
  }
  const owner = mondo({ stato: 'inviata', server: async () => ({ ok: false, reason: 'non_tuo' }) });
  assert.match((await ritiraSegnalazione('v1', { ...owner.dip, dallOwner: () => true })).error, /Gestione/);
});

test('già finita o sconosciuta: nessuna chiamata', async () => {
  const risolta = mondo({ stato: 'risolta' });
  assert.equal((await ritiraSegnalazione('v1', risolta.dip)).ok, false);
  assert.deepEqual(risolta.fatti, []);
  const due = mondo({ stato: 'ritirata' });
  assert.deepEqual(await ritiraSegnalazione('v1', due.dip), { ok: true });
  assert.deepEqual(due.fatti, []);
  assert.equal((await ritiraSegnalazione('altra', due.dip)).ok, false);
});
