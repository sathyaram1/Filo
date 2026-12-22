// #991.1: la voce «Invia attacco» segue l'account. Ogni porta da cui cambia chi usa Filo (accesso, sessione ricaricata,
// uscita, rinnovo rifiutato) avvisa le schede aperte, e la copia letta per un account non vale per quello dopo.
// Electron e rete sono finti, come in guastiAccesso.test.mjs.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const userData = cartellaTemporanea('filo-redteam-account-');

const electronFinto = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(`k|${s}`, 'utf8'),
    decryptString: (b) => Buffer.from(b).toString('utf8').slice(2),
  },
};
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronFinto;
  return caricaOriginale.call(this, request, parent, isMain);
};

const MAIN = join(__dirname, '..', '..', 'src', 'main');
const store = require(join(MAIN, 'auth', 'token-store.js'));
const google = require(join(MAIN, 'auth', 'google-auth.js'));
const Verificato = require(join(MAIN, 'services', 'redteamVerificato.js'));

let rinnovo = null;
globalThis.fetch = async () => {
  const r = rinnovo;
  if (!r) throw new Error('fetch failed');
  return r();
};

let avvisi = 0;
Verificato.suCambio(() => { avvisi += 1; });

function ricarica(email) {
  store.save({ refreshToken: `rt-${email}`, email, name: 'Prova', picture: '' });
  google.restore();
}

beforeEach(() => {
  google.signOut();
  for (const n of readdirSync(userData)) rmSync(join(userData, n), { force: true });
  rinnovo = null;
  avvisi = 0;
  Verificato.leggiCon(null);
});

test('accesso, sessione ricaricata e uscita avvisano le schede; lo stesso account ricaricato no', () => {
  google._internals.setSession({ idToken: 'id', refreshToken: 'rt', expiresIn: '3600', email: 'a@prova.test' });
  assert.equal(avvisi, 1, 'accesso');
  google._internals.setSession({ idToken: 'id2', refreshToken: 'rt2', expiresIn: '3600', email: 'a@prova.test' });
  assert.equal(avvisi, 1, 'lo stesso account che rientra non cambia la voce');
  ricarica('b@prova.test');
  assert.equal(avvisi, 2, 'un altro account dalla sessione salvata');
  ricarica('b@prova.test');
  assert.equal(avvisi, 2);
  google.signOut();
  assert.equal(avvisi, 3, 'uscita');
  google.signOut();
  assert.equal(avvisi, 3, 'uscire da fuori non cambia niente');
});

test('il rinnovo rifiutato butta fuori e avvisa le schede', async () => {
  ricarica('a@prova.test');
  avvisi = 0;
  rinnovo = () => new Response(JSON.stringify({ error: { code: 400, message: 'INVALID_REFRESH_TOKEN' } }), { status: 400 });
  await assert.rejects(google.getIdToken());
  assert.equal(google.isSignedIn(), false);
  assert.equal(avvisi, 1);
});

test('la lettura in corso per l’account di prima non risponde per quello nuovo', async () => {
  const letture = [];
  Verificato.leggiCon(() => new Promise((risolvi) => letture.push({ email: google.getProfile()?.email, risolvi })));
  ricarica('senza-codice@prova.test');
  const primo = Verificato.assicura();
  await new Promise(setImmediate);
  assert.equal(letture.length, 1);

  ricarica('con-codice@prova.test');
  const secondo = Verificato.assicura();
  await new Promise(setImmediate);
  assert.equal(letture.length, 2, 'l’account nuovo ha la sua lettura, non aspetta quella di prima');
  assert.equal(letture[1].email, 'con-codice@prova.test');

  letture[0].risolvi({ verified: false });
  letture[1].risolvi({ verified: true });
  assert.equal(await secondo, true);
  await primo;
  ricarica('senza-codice@prova.test');
  assert.equal(Verificato.noto(), false, 'la risposta di prima resta all’account che l’ha chiesta');
});

test('una lettura fallita per un account non ferma quella dell’account dopo', async () => {
  let chiamate = 0;
  Verificato.leggiCon(async () => { chiamate += 1; if (google.getProfile()?.email === 'giu@prova.test') throw new Error('rete'); return { verified: true }; });
  ricarica('giu@prova.test');
  assert.equal(await Verificato.assicura(), false);
  ricarica('su@prova.test');
  assert.equal(await Verificato.assicura(), true, 'la rete giù di prima non vale per chi è entrato adesso');
  assert.equal(chiamate, 2);
});
