// #1970: un token che il server rifiuta (401) si rinnova una volta sola e si riprova una volta; rifiutato anche il
// rinnovato, le chiamate si fermano senza bussare finché il token non cambia da sé. Regola in
// src/main/services/callableConRinnovo.js; la catena coi moduli d'accesso veri sta in guastiAccesso.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { creaCallable } = require(join(ROOT, 'src', 'main', 'services', 'callableConRinnovo.js'));

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const NO = () => json(401, { error: { message: 'Unauthenticated', status: 'UNAUTHENTICATED' } });
const SI = () => json(200, { result: { ok: true } });

// Una fonte di token come google-auth: lo stesso finché non scade o non si forza il rinnovo.
function fonte(primo = 'tok-1') {
  const f = { attuale: primo, n: 1, rinnovi: 0 };
  f.getIdToken = async ({ forza = false } = {}) => {
    if (forza) { f.rinnovi += 1; f.n += 1; f.attuale = `tok-${f.n}`; }
    return f.attuale;
  };
  return f;
}

function banco(risposte) {
  const viste = [];
  const fetchFn = async (url, init) => {
    viste.push({ url, token: init.headers.Authorization.replace(/^Bearer /, ''), versione: init.headers['X-Filo-Versione'] });
    const r = typeof risposte === 'function' ? risposte(viste.at(-1)) : risposte.shift();
    return (r || NO)();
  };
  return { viste, fetchFn };
}

test('rifiutato due volte: un rinnovo solo, poi ferme senza bussare, con «accedi di nuovo»', async () => {
  const owner = fonte();
  const { viste, fetchFn } = banco(() => NO);
  const callable = creaCallable({ base: 'https://f.prova', fonti: { owner, identita: fonte() }, fetchFn, versione: () => '1.2.3' });
  await assert.rejects(callable('walletOverview', {}, { asOwner: true }), (e) => e.code === 'sessione_rifiutata' && /sessione scaduta/.test(e.message) && /accedi di nuovo/.test(e.message));
  assert.deepEqual(viste.map((v) => v.token), ['tok-1', 'tok-2']);
  assert.equal(owner.rinnovi, 1);
  assert.equal(viste[0].url, 'https://f.prova/walletOverview');
  assert.ok(viste.every((v) => v.versione === '1.2.3'), 'la versione dell’app va con ogni chiamata');
  for (let i = 0; i < 10; i++) await assert.rejects(callable('walletOverview', {}, { asOwner: true }), (e) => e.code === 'sessione_rifiutata');
  assert.equal(viste.length, 2, 'ferme: niente più chiamate col token rifiutato');
  assert.equal(owner.rinnovi, 1, 'niente più rinnovi');
});

test('il rinnovo che passa: la chiamata riesce al secondo tentativo, e quelle dopo usano il token nuovo', async () => {
  const owner = fonte();
  const { viste, fetchFn } = banco((v) => (v.token === 'tok-1' ? NO : SI));
  const callable = creaCallable({ base: 'https://f.prova', fonti: { owner, identita: fonte() }, fetchFn });
  assert.deepEqual(await callable('walletOverview', {}, { asOwner: true }), { ok: true });
  assert.deepEqual(await callable('walletGrant', {}, { asOwner: true }), { ok: true });
  assert.deepEqual(viste.map((v) => v.token), ['tok-1', 'tok-2', 'tok-2']);
  assert.equal(owner.rinnovi, 1);
  assert.equal(viste[0].versione, undefined, 'senza versione nota l’intestazione non parte vuota');
});

test('dieci chiamate partite insieme col token rifiutato: un rinnovo solo, e una sola riprova a testa', async () => {
  const owner = fonte();
  const { viste, fetchFn } = banco(() => NO);
  const callable = creaCallable({ base: 'https://f.prova', fonti: { owner, identita: fonte() }, fetchFn });
  const esiti = await Promise.allSettled(Array.from({ length: 10 }, () => callable('walletOverview', {}, { asOwner: true })));
  assert.ok(esiti.every((e) => e.status === 'rejected' && e.reason.code === 'sessione_rifiutata'));
  assert.equal(owner.rinnovi, 1);
  assert.ok(viste.length <= 20, `chiamate: ${viste.length}`);
  const prima = viste.length;
  await assert.rejects(callable('walletOverview', {}, { asOwner: true }));
  assert.equal(viste.length, prima);
});

test('ferme finché il token non cambia da sé: un nuovo accesso riapre le chiamate', async () => {
  const owner = fonte();
  let accetta = false;
  const { viste, fetchFn } = banco(() => (accetta ? SI : NO));
  const callable = creaCallable({ base: 'https://f.prova', fonti: { owner, identita: fonte() }, fetchFn });
  await assert.rejects(callable('walletOverview', {}, { asOwner: true }));
  owner.attuale = 'tok-accesso-nuovo';
  accetta = true;
  assert.deepEqual(await callable('walletOverview', {}, { asOwner: true }), { ok: true });
  assert.equal(viste.at(-1).token, 'tok-accesso-nuovo');
});

test('l’identità dell’installazione segue la stessa regola, con il suo errore e il suo stato', async () => {
  const owner = fonte('own-1');
  const identita = fonte('anon-1');
  const { viste, fetchFn } = banco((v) => (v.token.startsWith('tok-') || v.token === 'anon-1' ? NO : SI));
  const callable = creaCallable({ base: 'https://f.prova', fonti: { owner, identita }, fetchFn });
  await assert.rejects(callable('walletState'), (e) => e.code === 'identita_rifiutata');
  assert.equal(identita.rinnovi, 1);
  assert.equal(owner.rinnovi, 0, 'il rifiuto dell’identità non tocca la sessione dell’owner');
  assert.deepEqual(await callable('walletOverview', {}, { asOwner: true }), { ok: true });
  assert.equal(viste.at(-1).token, 'own-1');
});

test('#1970.1 il Riprova dell’utente: un rinnovo forzato e un tentativo solo, senza rimandare il token già rifiutato', async () => {
  const identita = fonte('anon-1');
  let accetta = false;
  const { viste, fetchFn } = banco(() => (accetta ? SI : NO));
  const callable = creaCallable({ base: 'https://f.prova', fonti: { owner: fonte(), identita }, fetchFn });
  await assert.rejects(callable('walletState'), (e) => e.code === 'identita_rifiutata');
  assert.deepEqual(viste.map((v) => v.token), ['anon-1', 'tok-2']);
  // Rifiutato ancora: un giro solo, poi di nuovo ferme.
  callable.sblocca('identita');
  await assert.rejects(callable('walletState'), (e) => e.code === 'identita_rifiutata');
  assert.deepEqual(viste.map((v) => v.token), ['anon-1', 'tok-2', 'tok-3']);
  assert.equal(identita.rinnovi, 2);
  await assert.rejects(callable('walletState'), (e) => e.code === 'identita_rifiutata');
  assert.equal(viste.length, 3, 'senza un altro Riprova le chiamate restano ferme');
  // Il server torna a riconoscerla: il Riprova dopo passa.
  accetta = true;
  callable.sblocca('identita');
  assert.deepEqual(await callable('walletState'), { ok: true });
  assert.deepEqual(viste.map((v) => v.token), ['anon-1', 'tok-2', 'tok-3', 'tok-4']);
  callable.sblocca('owner');
  assert.equal(viste.length, 4, 'sbloccare una fonte mai rifiutata non chiama nessuno');
});

test('senza token non parte niente; gli altri errori passano com’erano, senza rinnovi', async () => {
  const owner = fonte();
  owner.attuale = null;
  const identita = fonte();
  const { viste, fetchFn } = banco(() => () => json(500, { error: { message: 'boom' } }));
  const callable = creaCallable({ base: 'https://f.prova', fonti: { owner, identita }, fetchFn });
  await assert.rejects(callable('walletOverview', {}, { asOwner: true }), /not_signed_in/);
  await assert.rejects(callable('walletState'), (e) => e.status === 500 && /callable walletState 500: boom/.test(e.message));
  assert.equal(viste.length, 1);
  assert.equal(identita.rinnovi, 0);
});
