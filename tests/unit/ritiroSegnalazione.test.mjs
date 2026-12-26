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
  const m = mondo({ stato: 'in_partenza', feedbackId: '', annulla: { tolta: true, tentata: true }, server: async () => ({ ok: false, reason: 'non_tuo' }) });
  assert.deepEqual(await ritiraSegnalazione('v1', m.dip), { ok: true });
  assert.deepEqual(m.fatti, ['annulla v1', 'server v1', 'ritirata v1']);
});

test('#1742 un tentativo c’è stato e il server non risponde al ritiro: lo riprova la coda; un no definitivo invece chiude', async () => {
  const tentata = { stato: 'in_partenza', feedbackId: '', annulla: { tolta: true, tentata: true } };
  const m = mondo({ ...tentata, server: async () => { throw new Error('rete'); } });
  assert.deepEqual(await ritiraSegnalazione('v1', m.dip), { ok: true });
  assert.deepEqual(m.fatti, ['annulla v1', 'server v1', 'riprova v1', 'ritirata v1']);
  const persa = mondo({ ...tentata, server: async () => { throw Object.assign(new Error('x'), { rifiutato: true }); } });
  assert.deepEqual(await ritiraSegnalazione('v1', persa.dip), { ok: true });
  assert.ok(!persa.fatti.some((f) => f.startsWith('riprova')));
});

test('#1742 «Ritira» si offre solo dove il server può dire di sì, e il segno di chi manda non arriva alla pagina', async () => {
  const casi = [
    [{ stato: 'in_partenza' }, true],
    [{ stato: 'inviata', mittente: 'io' }, true],
    [{ stato: 'inviata', mittente: 'altro-computer' }, false],
    [{ stato: 'inviata', mittente: '' }, false],
    [{ stato: 'risolta', mittente: 'io' }, false],
    [{ stato: 'ritirata', mittente: 'io' }, false],
    [{ stato: 'non_partita', mittente: 'io' }, false],
  ];
  for (const [voce, atteso] of casi) assert.equal(siRitira(voce, 'io'), atteso, JSON.stringify(voce));
  assert.equal(siRitira({ stato: 'inviata', mittente: '' }, ''), false, 'due segni vuoti non sono lo stesso mittente');
  const pagina = await perLaPagina(casi.map(([v]) => v), { ingresso: { mittente: async () => 'io' } });
  assert.deepEqual(pagina.map((v) => v.siRitira), casi.map(([, a]) => a));
  assert.ok(pagina.every((v) => !('mittente' in v)));
  // Un'identità che non si legge non rompe l'elenco.
  const senza = await perLaPagina([casi[0][0], casi[1][0]], { ingresso: { mittente: async () => { throw new Error('x'); } } });
  assert.deepEqual(senza.map((v) => v.siRitira), [true, false]);
});

test('#1742 una che non si ritira da qui non chiama il server e dice il motivo vero', async () => {
  const m = mondo({ stato: 'inviata', mittente: 'altro-computer' });
  const r = await ritiraSegnalazione('v1', m.dip);
  assert.match(r.error, /non risulta mandata da questa copia di Filo/);
  assert.match((await ritiraSegnalazione('v1', { ...m.dip, dallOwner: () => true })).error, /Gestione/);
  assert.deepEqual(m.fatti, []);
});

test('arrivata: la ritira il server, con l’id del documento', async () => {
  const m = mondo({ stato: 'inviata' });
  assert.deepEqual(await ritiraSegnalazione('v1', m.dip), { ok: true });
  assert.deepEqual(m.fatti, ['annulla v1', 'server fb-1', 'ritirata v1']);
});

test('ogni no lascia l’elenco com’era e dice il perché', async () => {
  const casi = [
    [async () => ({ ok: false, reason: 'gia_risolto' }), /già stata sistemata/],
    [async () => ({ ok: false, reason: 'non_tuo' }), /non risulta mandata da questa copia di Filo/],
    [async () => { throw Object.assign(new Error('Non si può più ritirare da qui.'), { rifiutato: true }); }, /^Non si può più ritirare da qui\.$/],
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
