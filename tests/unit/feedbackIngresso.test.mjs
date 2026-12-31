// Chi non è l'owner manda i feedback a una funzione del server e non scrive più nel database (#1400); il numero lo dà lei
// (#1440). Qui l'invio vero (feedback.js, feedbackIngresso.js) con la chiamata al server finta.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const percorsoAuth = require.resolve('../../src/main/auth/google-auth.js');
let collegato = false;
require.cache[percorsoAuth] = { id: percorsoAuth, filename: percorsoAuth, loaded: true, exports: { isSignedIn: () => collegato, getUid: async () => 'uid-google' } };
const percorsoAnonimo = require.resolve('../../src/main/auth/anon-auth.js');
let uidAnonimo = '';
require.cache[percorsoAnonimo] = { id: percorsoAnonimo, filename: percorsoAnonimo, loaded: true, exports: { uidNoto: () => uidAnonimo } };
require('../../src/shared/feedbackPublicKey.js');
require('../../src/shared/feedbackCrypto.js');
require('../../src/shared/feedback.js');
const FB = globalThis.SN_FEEDBACK;
const Ingresso = require('../../src/main/services/feedbackIngresso.js');

const fetchVero = globalThis.fetch;
let chiamate; let versoRete;
function server(risponde) {
  globalThis.SN_WALLET_MAIN = {
    async chiama(nome, data, opts) { chiamate.push({ nome, data, opts: opts || {} }); return risponde(data, opts || {}); },
  };
}
beforeEach(() => {
  chiamate = []; versoRete = []; collegato = false;
  globalThis.fetch = async (u, o) => { versoRete.push(`${(o && o.method) || 'GET'} ${u}`); return { ok: false, status: 403, text: async () => 'PERMISSION_DENIED', json: async () => ({}) }; };
});
afterEach(() => { globalThis.fetch = fetchVero; delete globalThis.SN_WALLET_MAIN; });

const ID = 'invio-prova-aaaa-0001';
const manda = (extra = {}, opts) => FB.submit({ text: 'il tasto non va', url: 'https://esempio.it/a', title: 'Pagina', clientId: 'cli-1', submissionId: ID, ...extra }, opts);

test('l’invio senza account va alla funzione, cifrato, e il numero è quello che risponde lei', async () => {
  server(() => ({ ok: true, stato: 'in_coda', id: ID, num: 4001 }));
  const r = await manda();
  assert.equal(r.id, ID);
  assert.equal(r.seq, 4001);
  assert.deepEqual(versoRete, [], 'niente scritture né letture dirette nel database');
  assert.equal(chiamate.length, 1);
  const { nome, data } = chiamate[0];
  assert.equal(nome, 'feedbackSubmit');
  assert.equal(data.id, ID);
  for (const k of ['text', 'url', 'clientId']) assert.match(data[k], /^FENC1:/, `${k} parte cifrato`);
  for (const k of ['seq', 'subSeq', 'senderProof', 'statusPublic', 'authUid']) assert.equal(k in data, false, `${k} non lo dice chi manda`);
});

test('l’impronta della macchina parte se c’è, e un feedback parte anche senza', async () => {
  server(() => ({ ok: true, id: ID, num: 1 }));
  const Macchina = require('../../src/main/services/identitaMacchina.js');
  const attesa = await Macchina.impronta();
  await manda();
  assert.equal(chiamate[0].data.macchina, attesa || undefined);
});

test('un no del server è definitivo e dice cosa fare; il testo troppo lungo lo dice col numero', async () => {
  server(() => ({ ok: false, reason: 'campo_troppo_lungo', campo: 'text' }));
  await assert.rejects(manda(), (e) => FB.isRifiutato(e) && /troppo lungo/.test(e.message) && /7\.000/.test(e.message));
  server(() => ({ ok: false, reason: 'allegato_non_valido', campo: 'files' }));
  await assert.rejects(manda(), (e) => FB.isRifiutato(e) && /non è partita/.test(e.message));
});

test('un guasto (server, rete, risposta storta) non è un no: la coda riprova', async () => {
  for (const r of [
    () => ({ ok: false, reason: 'server_error' }), () => null, () => ({}), () => ({ ok: false }),
    () => { throw Object.assign(new Error('non trovata'), { status: 404 }); },
    () => { throw Object.assign(new Error('offline'), { code: 'offline' }); },
  ]) {
    server(r);
    await assert.rejects(manda(), (e) => !FB.isRifiutato(e), String(r));
  }
});

test('l’indirizzo e il titolo lunghissimi non fermano la segnalazione', async () => {
  server(() => ({ ok: true, id: ID, num: 1 }));
  await manda({ url: `https://esempio.it/?q=${'è'.repeat(20000)}`, title: 'T'.repeat(5000) });
  const { data } = chiamate[0];
  assert.ok(data.url.length <= 33000, `l'indirizzo cifrato sta nel tetto del server: ${data.url.length}`);
  assert.equal(data.title.length, 500);
  assert.ok(data.title.endsWith('…'), 'il taglio si vede');
});

test('identità persa: con l’accesso Google si passa da quello, senza si dice cosa fare', async () => {
  const persa = () => { throw Object.assign(new Error('x'), { code: 'identity_lost' }); };
  server((d, o) => (o.conGoogle ? { ok: true, id: ID, num: 7 } : persa()));
  collegato = true;
  assert.equal((await manda()).seq, 7);
  collegato = false;
  server(persa);
  await assert.rejects(manda(), (e) => FB.isRifiutato(e) && /Accedi con Google/.test(e.message));
});

test('token dell’owner rifiutato: il feedback passa dalla funzione senza la prova e senza il numero preso', async () => {
  server(() => ({ ok: true, id: ID, num: 12 }));
  const r = await manda({}, { idToken: 'tok' });
  assert.equal(r.seq, 12);
  assert.equal(r.authRefused, 403);
  assert.equal(r.senderProof, '');
  assert.equal('senderProof' in chiamate[0].data, false);
  assert.equal('seq' in chiamate[0].data, false);
});

test('un nome riservato senza token arriva dichiarato non provato', async () => {
  let clientId = '';
  const C = globalThis.SN_FEEDBACK_CRYPTO;
  const vera = C.encryptForOwner;
  C.encryptForOwner = async (t) => { if (String(t).startsWith('non-provato:')) clientId = t; return vera.call(C, t); };
  try {
    server(() => ({ ok: true, id: ID, num: 1 }));
    await manda({ clientId: 'owner:io' });
  } finally { C.encryptForOwner = vera; }
  assert.equal(clientId, 'non-provato:owner:io');
});

test('il ritiro chiede al server con l’id; un guasto lancia invece di sembrare un sì', async () => {
  server(() => ({ ok: true, stato: 'ritirata' }));
  assert.equal((await Ingresso.ritira(ID)).ok, true);
  assert.deepEqual([chiamate[0].nome, chiamate[0].data], ['feedbackRitira', { id: ID }]);
  server(() => ({ ok: false, reason: 'server_error' }));
  await assert.rejects(Ingresso.ritira(ID));
});

test('#1742 identità persa al ritiro: la segnalazione è arrivata, quindi non si dice «non è partita» né di rimandarla', async () => {
  server(() => { throw Object.assign(new Error('x'), { code: 'identity_lost' }); });
  await assert.rejects(Ingresso.ritira(ID), (e) => e.rifiutato && /^Non si può più ritirare da qui/.test(e.message)
    && !/non è partita|rimandala|Accedi/.test(e.message));
});

test('#1742 il segno di chi manda segue l’identità con cui si parla al server, e non è l’uid', async () => {
  assert.equal(await Ingresso.mittente(), '', 'nessuna identità nota, nessun segno');
  uidAnonimo = 'uid-anonimo';
  const mio = await Ingresso.mittente();
  assert.match(mio, /^[0-9a-f]{32}$/);
  collegato = true;
  assert.equal(await Ingresso.mittente(), mio, 'l’accesso Google non cambia chi manda finché l’installazione è riconosciuta');
  uidAnonimo = '';
  const google = await Ingresso.mittente();
  assert.match(google, /^[0-9a-f]{32}$/);
  assert.notEqual(google, mio);
});
