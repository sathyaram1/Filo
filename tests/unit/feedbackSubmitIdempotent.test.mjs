// L'idempotenza dell'invio di un feedback (src/shared/feedback.js → submit), sulle due strade: la create diretta
// dell'owner e la funzione del server (#1400) di tutti gli altri.
//
// #370: un invio andava in timeout nell'interfaccia ma riusciva sul server, chi mandava ripremeva «Invia» e nascevano
// copie dello stesso feedback. L'id d'invio stabile è l'id del documento: il secondo tentativo ritrova il primo. Per
// gli anonimi lo garantisce il server: qui si prova che l'app gli manda sempre lo stesso id.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ingressoFinto } from '../helpers/ingressoFinto.mjs';

const require = createRequire(import.meta.url);
const SHARED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
// #602: senza la cifratura `submit` si rifiuta di partire.
require(join(SHARED, 'feedbackPublicKey.js'));
require(join(SHARED, 'feedbackCrypto.js'));
require(join(SHARED, 'feedback.js'));
const FB = globalThis.SN_FEEDBACK;
const OWNER = { idToken: 'tok-owner' };

// Firestore finto: il contatore a 5 (il numero dato è 6) e le create con gli status in coda in `createStatuses`.
function installFetch({ createStatuses }) {
  const createUrls = [];
  const scritture = [];
  let ci = 0;
  const prev = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/counters/')) {
      if (opts && opts.method === 'PATCH') return { ok: true, status: 200, json: async () => ({}) };
      return {
        ok: true,
        status: 200,
        json: async () => ({ fields: { value: { integerValue: '5' } }, updateTime: '2026-09-01T00:00:00Z' }),
      };
    }
    createUrls.push(u);
    scritture.push(JSON.parse(opts.body).writes[0]);
    const status = createStatuses[ci++] ?? 200;
    if (status === 200) return { ok: true, status, json: async () => ({ writeResults: [{}], commitTime: '2026-10-23T00:00:00Z' }) };
    return { ok: false, status, text: async () => `simulated ${status}` };
  };
  const idScritto = (i = 0) => scritture[i].update.name.split('/').pop();
  return { createUrls, scritture, idScritto, restore() { globalThis.fetch = prev; } };
}

const ID_INVIO = 'abc-123-4567-89ab-cdef';

test('owner: submit con submissionId crea il documento con quell\'id', async () => {
  const f = installFetch({ createStatuses: [200] });
  try {
    const r = await FB.submit({ text: 'ciao', submissionId: ID_INVIO }, OWNER);
    assert.equal(r.id, ID_INVIO);
    assert.ok(!r.deduped, 'primo invio: non deduplicato');
    assert.equal(f.createUrls.length, 1);
    assert.match(f.createUrls[0], /:commit\?/, 'la create passa dal commit');
    assert.equal(f.idScritto(), ID_INVIO, 'la create deve usare l\'id stabile');
    assert.deepEqual(f.scritture[0].currentDocument, { exists: false }, 'è una create: un id già scritto non si sovrascrive');
  } finally { f.restore(); }
});

test('owner: re-invio con lo stesso submissionId → il 409 è un successo, nessuna copia', async () => {
  const f = installFetch({ createStatuses: [409] });
  try {
    const r = await FB.submit({ text: 'ciao', submissionId: ID_INVIO }, OWNER);
    assert.equal(r.deduped, true);
    assert.equal(r.id, ID_INVIO);
    assert.equal(f.createUrls.length, 1, 'un solo tentativo di create');
  } finally { f.restore(); }
});

test('owner: senza submissionId un 409 resta un errore', async () => {
  const f = installFetch({ createStatuses: [409] });
  try {
    await assert.rejects(() => FB.submit({ text: 'ciao' }, OWNER), /firestore create fallito \(409\)/);
  } finally { f.restore(); }
});

test('owner: le date non le scrive il client, createdAt e updatedAt sono REQUEST_TIME', async () => {
  const f = installFetch({ createStatuses: [200] });
  try {
    await FB.submit({ text: 'ciao', submissionId: ID_INVIO }, OWNER);
    const w = f.scritture[0];
    assert.ok(!('createdAt' in w.update.fields) && !('updatedAt' in w.update.fields), 'nessuna data scritta dal client');
    assert.deepEqual(w.updateTransforms, [
      { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
      { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
    ]);
  } finally { f.restore(); }
});

test('senza account: ogni tentativo porta lo stesso id alla funzione, e niente va dritto al database', async () => {
  const rete = installFetch({ createStatuses: [] });
  const ing = ingressoFinto({ num: 42 });
  try {
    const r = await FB.submit({ text: 'ciao', submissionId: ID_INVIO });
    await FB.submit({ text: 'ciao', submissionId: ID_INVIO });
    assert.deepEqual(ing.ricevuti.map((d) => d.id), [ID_INVIO, ID_INVIO]);
    assert.equal(r.id, ID_INVIO);
    assert.equal(r.seq, 42, 'il numero è quello del server');
    assert.equal(rete.scritture.length, 0, 'nessuna create diretta');
    for (const c of ['seq', 'subSeq', 'createdAt', 'updatedAt', 'senderProof', 'statusPublic']) {
      assert.ok(!(c in ing.ricevuti[0]), `${c} lo decide il server`);
    }
  } finally { ing.restore(); rete.restore(); }
});

test('senza submissionId: un id casuale nuovo a ogni invio', async () => {
  const ing = ingressoFinto();
  try {
    const r = await FB.submit({ text: 'ciao' });
    await FB.submit({ text: 'ciao' });
    const [a, b] = ing.ricevuti.map((d) => d.id);
    assert.match(a, /^[A-Za-z0-9]{24}$/, 'un id della forma di quelli automatici di Firestore');
    assert.notEqual(a, b, 'due invii, due id');
    assert.equal(r.id, a);
  } finally { ing.restore(); }
});

// Il server vuole 20-128 caratteri fra lettere, cifre, «-» e «_»: un id corto diventa casuale (l'invio parte), uno
// lungo si accorcia sempre allo stesso modo, e l'idempotenza resta.
test('submissionId sporco, corto o lungo → un id che il server ammette, stabile quando si può', async () => {
  const ing = ingressoFinto();
  try {
    await FB.submit({ text: 'ciao', submissionId: 'a/b/../__x__ !' });
    await FB.submit({ text: 'ciao', submissionId: 'abc-123' });
    await FB.submit({ text: 'ciao', submissionId: 'x'.repeat(300) });
    await FB.submit({ text: 'ciao', submissionId: 'x'.repeat(300) });
    const id = ing.ricevuti.map((d) => d.id);
    assert.match(id[0], /^[A-Za-z0-9_-]{20,128}$/);
    assert.match(id[1], /^[A-Za-z0-9]{24}$/);
    assert.deepEqual(id.slice(2), ['x'.repeat(128), 'x'.repeat(128)]);
  } finally { ing.restore(); }
});

test('un no del server che riprovare non cambia arriva come rifiuto, con la frase per chi scrive', async () => {
  const ing = ingressoFinto({ risposta: () => ({ ok: false, reason: 'campo_troppo_lungo', campo: 'text' }) });
  try {
    await assert.rejects(() => FB.submit({ text: 'x'.repeat(20000), submissionId: ID_INVIO }), (e) => {
      assert.equal(FB.isRifiutato(e), true);
      assert.match(e.message, /non è partita/);
      assert.match(e.message, /troppo lungo/);
      return true;
    });
  } finally { ing.restore(); }
});
