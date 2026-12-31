// #595 — la prova del mittente in SN_FEEDBACK.submit. Col token admin la create parte autenticata e porta
// `senderProof: 'admin'`; senza, il feedback passa dalla funzione del server (#1400) e la prova non c'è. Le regole che
// la rendono una prova: tests/unit/firestoreRulesSenderProof.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { webcrypto } from 'node:crypto';
import { ingressoFinto } from '../helpers/ingressoFinto.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'feedbackPublicKey.js'));
require(join(ROOT, 'src', 'shared', 'feedbackCrypto.js'));
require(join(ROOT, 'src', 'shared', 'feedback.js'));
const FB = globalThis.SN_FEEDBACK;

// Registra OGNI richiesta diretta al database e ogni invio alla funzione; la create risponde con gli stati in coda.
function rete(createStatuses = [200]) {
  const richieste = [];
  const create = [];
  let ci = 0;
  const prev = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const corpo = opts.body ? JSON.parse(opts.body) : null;
    // La create passa da `:commit` (#1517): il documento è la scrittura.
    const r = { url: u, method: opts.method || 'GET', headers: { ...(opts.headers || {}) }, body: corpo && corpo.writes ? corpo.writes[0].update : corpo };
    richieste.push(r);
    if (u.includes('/counters/')) {
      if (r.method === 'PATCH') return { ok: true, status: 200, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ fields: { value: { integerValue: '5' } }, updateTime: 't' }) };
    }
    create.push(r);
    const status = createStatuses[ci++] ?? 200;
    if (status === 200) return { ok: true, status, json: async () => ({ name: 'projects/p/databases/(default)/documents/feedback/DOC' }) };
    return { ok: false, status, text: async () => `simulated ${status}` };
  };
  const ing = ingressoFinto();
  return { richieste, create, ricevuti: ing.ricevuti, restore() { globalThis.fetch = prev; ing.restore(); } };
}

test('senza account: passa dalla funzione, senza prova, e il database non si tocca', async () => {
  const f = rete();
  try {
    const r = await FB.submit({ text: 'ciao', clientId: 'owner:finto' });
    assert.equal(f.ricevuti.length, 1);
    assert.equal(f.richieste.length, 0, 'né la create né il contatore');
    assert.ok(!('senderProof' in f.ricevuti[0]));
    assert.ok(!('senderProof' in r), 'il risultato senza account non cambia forma');
  } finally { f.restore(); }
});

test('col token admin: create autenticata con senderProof admin, e nient’altro: il numero lo dà il server (#4489)', async () => {
  const f = rete();
  try {
    const r = await FB.submit({ text: 'ciao', clientId: 'local:claude' }, { idToken: 'tok-admin' });
    assert.equal(f.ricevuti.length, 0, 'la funzione è per chi non ha la prova');
    assert.equal(f.create.length, 1);
    assert.equal(f.create[0].method, 'POST');
    assert.equal(f.create[0].headers.Authorization, 'Bearer tok-admin');
    assert.deepEqual(f.create[0].body.fields.senderProof, { stringValue: 'admin' });
    assert.equal(r.senderProof, 'admin');
    assert.equal(r.seq, null);
    assert.ok(!('seq' in f.create[0].body.fields), 'un numero scelto da qui il server non lo cambierebbe');
    assert.deepEqual(f.richieste.map((q) => q.method), ['POST'], 'il contatore non si tocca');
    assert.equal(new URL(f.create[0].url).host, 'firestore.googleapis.com');
  } finally { f.restore(); }
});

test('token rifiutato su un nome qualunque: si passa dalla funzione, senza prova, e il risultato lo dice', async () => {
  for (const rifiuto of [401, 403]) {
    const f = rete([rifiuto]);
    try {
      const r = await FB.submit({ text: 'ciao', clientId: 'c-utente' }, { idToken: 'tok-scaduto' });
      assert.equal(f.create.length, 1, 'nessuna seconda create diretta');
      assert.equal(f.ricevuti.length, 1);
      for (const c of ['senderProof', 'seq', 'subSeq']) assert.ok(!(c in f.ricevuti[0]), c);
      assert.equal(r.senderProof, '');
      assert.equal(r.authRefused, rifiuto);
      assert.equal(r.id, f.ricevuti[0].id);
      assert.equal(f.create[0].body.name.split('/').pop(), r.id, 'lo stesso documento: il primo tentativo non è nato');
    } finally { f.restore(); }
  }
});

// #912: da anonimo un nome riservato non parte; il mittente resta, nello spazio di chi non ha la prova.
async function chiaviDiProva() {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = Buffer.from(new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey))).toString('base64url');
  const priv = Buffer.from(new Uint8Array(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey))).toString('base64');
  return { pub, priv };
}
const decifra = (cifrato, priv) => globalThis.SN_FEEDBACK_CRYPTO.decrypt(cifrato, priv);

test('#912 — senza token un nome riservato parte come utente; col token rifiutato non riparte', async () => {
  const { pub, priv } = await chiaviDiProva();
  const salvata = globalThis.SN_FEEDBACK_PUBKEY;
  globalThis.SN_FEEDBACK_PUBKEY = pub;
  try {
    const ATTESI = {
      'owner:abc': 'non-provato:owner:abc', 'Local:claude': 'non-provato:Local:claude',
      'routine:residuo': 'non-provato:routine:residuo', 'agent:gemini': 'non-provato:agent:gemini',
      // Chi non usa un nome riservato parte com'è.
      'c-utente': 'c-utente', 'filo:chat': 'filo:chat', 'auto:capacita': 'auto:capacita', 'uid:123': 'uid:123',
    };
    for (const [clientId, atteso] of Object.entries(ATTESI)) {
      const f = rete();
      try {
        await FB.submit({ text: 'ciao', clientId });
        assert.equal(await decifra(f.ricevuti[0].clientId, priv), atteso, clientId);
      } finally { f.restore(); }
    }
    // Col token rifiutato un nome riservato non riparte da anonimo: l'errore lo dice, e chi chiama aspetta l'accesso.
    for (const rifiuto of [401, 403]) {
      const f = rete([rifiuto]);
      try {
        const e = await FB.submit({ text: 'ciao', clientId: 'owner:abc' }, { idToken: 'tok-scaduto' }).then(() => null, (x) => x);
        assert.ok(e && e.accessoOwner === true, `con ${rifiuto} deve fermarsi`);
        assert.equal(f.ricevuti.length, 0, 'nessun invio senza account dopo il rifiuto');
        assert.equal(await decifra(f.create[0].body.fields.clientId.stringValue, priv), 'owner:abc', 'col token il nome parte com’è');
      } finally { f.restore(); }
    }
  } finally {
    globalThis.SN_FEEDBACK_PUBKEY = salvata;
  }
});
