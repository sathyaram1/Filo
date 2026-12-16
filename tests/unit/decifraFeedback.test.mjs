// #2117 — versione ed errori arrivano cifrati: la Gestione dell'owner e la lettura del feedback delle routine li devono
// decifrare con la chiave vera, o sotto la segnalazione resta il testo cifrato e nessun'altra prova se ne accorge.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto as crypto } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { decryptFeedbackFields } from '../../scripts/lib/decrypt-feedback-fields.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const C = require(join(ROOT, 'src', 'shared', 'feedbackCrypto.js'));
const { decryptFeedbackObject } = require(join(ROOT, 'src', 'main', 'services', 'decifraFeedback.js'));

async function chiavi() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const privPkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  return {
    pub: Buffer.from(pubRaw).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    priv: Buffer.from(privPkcs8).toString('base64'),
  };
}

const DIAGNOSI = 'Filo 0.3.8 · Electron 44.10.2 (Chromium 152.0.7977.169) · Windows 10.0.26100 x64\n'
  + 'Errori recenti del processo principale (1, dal più vecchio):\n2026-12-10T10:00:00Z TypeError: x is undefined';

test('la Gestione dell’owner decifra versione ed errori sotto il testo della segnalazione', async () => {
  const { pub, priv } = await chiavi();
  const fb = { text: await C.encryptForOwner('il menu non si apre', pub), diagnosi: await C.encryptForOwner(DIAGNOSI, pub) };
  const out = await decryptFeedbackObject(fb, priv);
  assert.equal(out.text, 'il menu non si apre');
  assert.equal(out.diagnosi, DIAGNOSI);
});

test('la lettura del feedback delle routine decifra versione ed errori', async () => {
  const { pub, priv } = await chiavi();
  const fb = { text: await C.encryptForOwner('il menu non si apre', pub), diagnosi: await C.encryptForOwner(DIAGNOSI, pub) };
  const out = await decryptFeedbackFields(fb, priv);
  assert.equal(out.diagnosi, DIAGNOSI);
});
