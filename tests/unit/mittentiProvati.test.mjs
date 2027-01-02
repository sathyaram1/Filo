// #912 — chi ha scritto un feedback si legge dalla prova, mai dal solo nome. Un nome riservato (owner:, local:,
// routine:, agent:) senza la prova che scrivono l'admin o il server è un utente, in ogni superficie dell'app.
// Il gemello sul server (filo-security, data/identities.js) ha i suoi test.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'feedbackStatus.js'));
require(join(ROOT, 'src', 'shared', 'feedbackThread.js'));
require(join(ROOT, 'src', 'shared', 'mittenti.js'));
require(join(ROOT, 'src', 'shared', 'manageReview.js'));
const TH = globalThis.SN_FEEDBACK_THREAD;
const MR = globalThis.SN_MANAGE_REVIEW;
const MT = globalThis.SN_MITTENTI;

// [feedback, è provato un processo dell'owner, origine che si vede]
const CASI = [
  [{ clientId: 'owner:qualcuno' }, false, 'utenti'],
  [{ clientId: 'Owner:qualcuno' }, false, 'utenti'],
  [{ clientId: 'local:claude' }, false, 'utenti'],
  [{ clientId: 'routine:verifier' }, false, 'utenti'],
  [{ clientId: 'agent:gemma-4' }, false, 'routine'],
  [{ clientId: 'owner:qualcuno', senderProof: 'owner' }, false, 'utenti'],
  [{ clientId: 'routine:verifier', senderProof: 'Server' }, false, 'utenti'],
  // Quello che il server lascia sul documento quando rifiuta il nome.
  [{ clientId: 'non-provato:owner:qualcuno' }, false, 'utenti'],
  [{ clientId: 'non-provato:routine:verifier', senderProof: 'server' }, false, 'utenti'],
  [{ clientId: 'owner:sathya', senderProof: 'admin' }, true, 'tu'],
  [{ clientId: 'local:claude', senderProof: 'admin' }, true, 'tu'],
  [{ clientId: 'routine:verifier', senderProof: 'server' }, true, 'routine'],
  [{ clientId: 'agent:costruzione', senderProof: 'server' }, true, 'routine'],
  [{ clientId: 'agent:costruzione' }, false, 'routine'],
  [{ clientId: 'agent:costruzione', senderProof: 'Server' }, false, 'routine'],
  [{ clientId: 'non-provato:agent:costruzione', senderProof: 'server' }, false, 'routine'],
  [{ clientId: 'filo:chat' }, false, 'utenti'],
  [{ clientId: 'c-utente' }, false, 'utenti'],
  [{}, false, 'routine'],
];

test('origine, processo dell’owner e lato della bolla dalla prova, non dal nome', () => {
  for (const [fb, processo, origine] of CASI) {
    const chi = JSON.stringify(fb);
    assert.equal(MT.origineDi(fb), origine, chi);
    assert.equal(MT.diProcesso(fb), processo, chi);
    if (!processo) {
      assert.equal(TH.isFromModel(fb), false, chi);
      assert.equal(TH.parse({ ...fb, text: 'x' })[0].role, 'user', chi);
    }
  }
  assert.equal(TH.parse({ clientId: 'routine:verifier', senderProof: 'server', text: 'x' })[0].role, 'model');
});

test('il mittente efficace dell’app è lo stesso di Gestione e del server', () => {
  for (const [fb] of CASI) assert.equal(TH.senderOf(fb), MR.effectiveClientId(fb), JSON.stringify(fb));
});

// Chi passa il `clientId` grezzo di un feedback a queste funzioni legge il solo nome: è il buco del rilievo di #595.
test('nessuno classifica un feedback passando il clientId grezzo', () => {
  const RE = /\b(authorKind|originOf|isFromModel|isFromOwner)\(\s*[^()]*\.clientId\s*\)/;
  const trovati = [];
  const visita = (dir) => {
    for (const nome of readdirSync(dir)) {
      if (nome === 'node_modules') continue;
      const p = join(dir, nome);
      if (statSync(p).isDirectory()) visita(p);
      else if (/\.(m?js|html)$/.test(nome)) {
        readFileSync(p, 'utf8').split('\n').forEach((riga, i) => {
          if (RE.test(riga)) trovati.push(`${relative(ROOT, p)}:${i + 1}: ${riga.trim()}`);
        });
      }
    }
  };
  for (const d of ['src', 'scripts']) visita(join(ROOT, d));
  assert.deepEqual(trovati, [], 'passa il feedback intero (si legge la prova)');
});
