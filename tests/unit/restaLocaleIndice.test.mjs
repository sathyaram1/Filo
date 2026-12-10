// Gestione legge i lavori server che restano locali dall'indice del server (#2826): la lettura del documento col token
// dell'owner, la forma che ne esce e la riga «Fermo: resta locale» che ne nasce, senza Electron.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const m of ['feedbackStatus', 'feedbackThread', 'manageReview', 'feedback']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const Defaults = require(join(ROOT, 'src', 'main', 'services', 'defaultsStore.js'));
const MR = globalThis.SN_MANAGE_REVIEW;

// Il documento come lo rende l'API REST di Firestore: mappe annidate, numeri interi come stringhe.
const indiceRest = {
  fields: {
    atMs: { integerValue: '1800000000000' },
    lavori: { mapValue: { fields: {
      f1: { mapValue: { fields: {
        motivi: { arrayValue: { values: [{ stringValue: 'il registro del ramo ha un buco' }] } },
        ruolo: { stringValue: 'verifier' },
        atMs: { integerValue: '1799999000000' },
        cause: { arrayValue: { values: [{ stringValue: 'una spinta senza consegna' }] } },
      } } },
    } } },
  },
};

async function conRisposta(risposta, fn) {
  const orig = global.fetch;
  const chiamate = [];
  global.fetch = async (url, opts = {}) => {
    chiamate.push({ url: String(url), auth: opts.headers && opts.headers.Authorization });
    if (risposta instanceof Error) throw risposta;
    return { ok: risposta.status === 200, status: risposta.status, async json() { return risposta.body; }, async text() { return ''; } };
  };
  try { return await fn(chiamate); } finally { global.fetch = orig; }
}

test('l’indice letto col token dell’owner porta i segni nella forma che la riga del fermo legge', async () => {
  await conRisposta({ status: 200, body: indiceRest }, async (chiamate) => {
    const r = await Defaults.getRestaLocale('token-owner');
    assert.match(chiamate[0].url, /routine-locali\/indice\?/);
    assert.equal(chiamate[0].auth, 'Bearer token-owner');
    const s = r.lavori.f1;
    assert.deepEqual(s.motivi, ['il registro del ramo ha un buco']);
    assert.equal(s.ruolo, 'verifier');
    assert.equal(Number(s.atMs), 1799999000000);
    const fb = { _id: 'f1', status: 'revision_capability', statusPublic: 'open', localOnly: { by: 'owner', at: 'x' }, restaLocale: s };
    const fermo = MR.restaLocale(fb, { lavoriServer: true });
    assert.ok(fermo, 'la riga del fermo nasce dal segno letto');
    assert.deepEqual(fermo.motivi, ['il registro del ramo ha un buco']);
    assert.deepEqual(fermo.cause, ['una spinta senza consegna']);
    assert.equal(fermo.atMs, 1799999000000);
  });
});

test('indice mai scritto: nessun lavoro locale; senza permesso o senza rete: errore, non un elenco vuoto', async () => {
  await conRisposta({ status: 404, body: {} }, async () => {
    assert.deepEqual(await Defaults.getRestaLocale('token-owner'), { lavori: null });
  });
  await conRisposta({ status: 403, body: {} }, async () => {
    await assert.rejects(Defaults.getRestaLocale('token-owner'));
  });
  await conRisposta(new Error('rete giù'), async () => {
    await assert.rejects(Defaults.getRestaLocale('token-owner'));
  });
});
