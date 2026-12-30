// Unit test per src/main/services/hostResolve.js — "questo /sito.tld esiste?"
// usato dalla barra comando della dashboard per colorare di rosso (e non
// navigare verso) un dominio inventato.
//
// REGRESSIONE (#feedback "/sito.io inesistente porta a pagina bianca"): un
// dominio che il DNS NON conosce (ENOTFOUND) deve risultare "non esiste" → la
// dashboard lo colora di rosso e non naviga. Ma la politica è conservativa:
// IP/localhost e qualunque errore NON-ENOTFOUND (rete giù, transitorio) NON
// devono bloccare → tornano "esiste".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const { hostResolves, statoHost, reteRaggiungibile, isCheckableHost, NOMI_CERTI } = require(
  join(__dirname, '..', '..', 'src', 'main', 'services', 'hostResolve.js'),
);

const ok = async () => ({ address: '1.2.3.4', family: 4 });
const errore = (code) => { const e = new Error(code); e.code = code; return e; };
// Nessun nome si risolve: il router senza Internet.
const tuttoGiu = (code) => async () => { throw errore(code); };
// Con Internet: fallisce solo il nome chiesto, i nomi certi si risolvono.
const fail = (code) => async (h) => { if (NOMI_CERTI.includes(h)) return ok(); throw errore(code); };

test('isCheckableHost: domini sì, IP/localhost/non-domini no', () => {
  assert.equal(isCheckableHost('example.com'), true);
  assert.equal(isCheckableHost('sub.example.io'), true);
  assert.equal(isCheckableHost('1.2.3.4'), false);   // IP letterale
  assert.equal(isCheckableHost('::1'), false);        // IPv6
  assert.equal(isCheckableHost('localhost'), false);
  assert.equal(isCheckableHost('app.localhost'), false);
  assert.equal(isCheckableHost('nodot'), false);      // serve almeno un punto
  assert.equal(isCheckableHost(''), false);
});

test('dominio che NON risolve (ENOTFOUND) → non esiste (rosso)', async () => {
  assert.equal(await hostResolves('nonesistedavvero-xyz.io', { lookup: fail('ENOTFOUND') }), false);
});

test('dominio che risolve → esiste', async () => {
  assert.equal(await hostResolves('example.com', { lookup: ok }), true);
});

test('errore di rete/transitorio (NON ENOTFOUND) → non bloccare (esiste)', async () => {
  assert.equal(await hostResolves('example.com', { lookup: fail('EAI_AGAIN') }), true);
  assert.equal(await hostResolves('example.com', { lookup: fail('ETIMEOUT') }), true);
});

test('IP e localhost → sempre esiste, senza interrogare il DNS', async () => {
  const boom = () => { throw new Error('non dovrebbe chiamare lookup'); };
  assert.equal(await hostResolves('1.2.3.4', { lookup: boom }), true);
  assert.equal(await hostResolves('localhost', { lookup: boom }), true);
});

test('host vuoto → non esiste', async () => {
  assert.equal(await hostResolves('', { lookup: ok }), false);
});

// ─── #433: i nomi della rete di casa non vanno chiesti al DNS ────────────────
//
// nas.lan, raspberrypi.local, fritz.box li assegna il router: il resolver
// pubblico risponde ENOTFOUND anche quando il dispositivo è lì e risponde.
// Chiederglielo faceva dichiarare "inesistente" un indirizzo valido → l'input
// diventava rosso e l'invio non apriva niente. Senza il fix questi assert
// diventano rossi (il lookup verrebbe chiamato e il risultato sarebbe false).

test('#433 i nomi della rete locale non si interrogano (e non bloccano)', async () => {
  const boom = () => { throw new Error('il DNS pubblico non va interrogato per un nome locale'); };
  for (const h of ['nas.lan', 'raspberrypi.local', 'stampante.home', 'fritz.box',
    'srv.internal', 'wiki.intranet', 'router.home.arpa', 'NAS.LAN']) {
    assert.equal(isCheckableHost(h), false, `${h} non deve essere interrogato`);
    assert.equal(await hostResolves(h, { lookup: boom }), true, `${h} deve poter essere aperto`);
  }
});

// #2988 — senza rete il resolver dice ENOTFOUND anche per google.com: la home diceva «Non trovo, errore di battitura».
test('#2988 senza rete un lookup fallito è «senza rete», non «non esiste»', async () => {
  const giu = () => true;
  assert.equal(await statoHost('google.com', { lookup: fail('ENOTFOUND'), offline: giu }), 'senza_rete');
  assert.equal(await statoHost('google.com', { lookup: fail('EAI_AGAIN'), offline: giu }), 'senza_rete');
  assert.equal(await hostResolves('google.com', { lookup: fail('ENOTFOUND'), offline: giu }), true, 'senza rete il sito non diventa rosso');
});

test('#2988 con la rete il dominio inesistente resta «non esiste», e uno che risolve non chiede al sistema', async () => {
  const su = () => false;
  assert.equal(await statoHost('nonesistedavvero-xyz.io', { lookup: fail('ENOTFOUND'), offline: su }), 'non_esiste');
  assert.equal(await statoHost('example.com', { lookup: fail('EAI_AGAIN'), offline: su }), 'esiste');
  const boom = () => { throw new Error('un lookup riuscito non deve chiedere della rete'); };
  assert.equal(await statoHost('example.com', { lookup: ok, offline: boom }), 'esiste');
});

test('#2988 il sistema che dice offline vale anche senza iniezione (SN_SISTEMA_MAIN)', async () => {
  const prima = globalThis.SN_SISTEMA_MAIN;
  try {
    globalThis.SN_SISTEMA_MAIN = { offline: () => true };
    assert.equal(await statoHost('google.com', { lookup: fail('ENOTFOUND') }), 'senza_rete');
    globalThis.SN_SISTEMA_MAIN = { offline: () => false };
    assert.equal(await statoHost('google.com', { lookup: fail('ENOTFOUND') }), 'non_esiste');
  } finally {
    globalThis.SN_SISTEMA_MAIN = prima;
  }
});

// #2988.1 — Wi-Fi agganciato al router ma Internet che non arriva: il sistema dice «in rete», nessun nome si risolve.
test('#2988.1 col sistema in rete ma nessun nome che si risolve è «senza rete», non «non esiste»', async () => {
  const su = () => false;
  const diretto = async () => true;
  assert.equal(await statoHost('google.com', { lookup: tuttoGiu('ENOTFOUND'), offline: su, diretto }), 'senza_rete');
  assert.equal(await statoHost('google.com', { lookup: tuttoGiu('EAI_AGAIN'), offline: su, diretto }), 'senza_rete');
  assert.equal(await hostResolves('google.com', { lookup: tuttoGiu('ENOTFOUND'), offline: su, diretto }), true);
  // Con Internet il refuso resta un refuso.
  assert.equal(await statoHost('gogle-xyz-nonesiste.com', { lookup: fail('ENOTFOUND'), offline: su, diretto }), 'non_esiste');
});

test('#2988.1 dietro un proxy il DNS del computer non dice niente della rete: si resta a «non esiste»', async () => {
  const chiesti = [];
  const lookup = async (h) => { chiesti.push(h); throw errore('ENOTFOUND'); };
  assert.equal(await statoHost('nonesistedavvero-xyz.io', { lookup, offline: () => false, diretto: async () => false }), 'non_esiste');
  assert.deepEqual(chiesti, ['nonesistedavvero-xyz.io'], 'i nomi certi non si chiedono');
});

test('#2988.1 i nomi certi: ne basta uno, uno lento non blocca, le domande insieme ne fanno una', async () => {
  assert.equal(await reteRaggiungibile({ lookup: async (h) => { if (h === NOMI_CERTI[2]) return ok(); throw errore('ENOTFOUND'); } }), true);
  const mai = () => new Promise(() => {});
  const t0 = Date.now();
  // I tetti non tengono vivo il processo (unref): qui lo tiene vivo la prova, come nell'app lo tiene Electron.
  const vivo = setInterval(() => {}, 1000);
  try { assert.equal(await reteRaggiungibile({ lookup: mai, attesa: 200 }), false); } finally { clearInterval(vivo); }
  assert.ok(Date.now() - t0 < 2000, 'un resolver che non risponde non tiene ferma la risposta');
  let n = 0;
  const lento = async () => { n++; await new Promise((r) => setTimeout(r, 50)); return ok(); };
  const [a, b] = await Promise.all([reteRaggiungibile({ lookup: lento }), reteRaggiungibile({ lookup: lento })]);
  assert.equal(a && b, true);
  assert.equal(n, NOMI_CERTI.length);
});

test('#433 i domini pubblici restano soggetti al controllo', async () => {
  assert.equal(isCheckableHost('example.com'), true);
  assert.equal(isCheckableHost('mylan.com'), true);   // non basta contenere "lan"
  assert.equal(isCheckableHost('local.example.com'), true);
  assert.equal(await hostResolves('nonesistedavvero-xyz.io', { lookup: fail('ENOTFOUND') }), false);
});
