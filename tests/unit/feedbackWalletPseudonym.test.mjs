// #652 — il premio per una segnalazione può arrivare solo se il server sa a chi darlo: l'unico nome con cui una copia
// di Filo esiste sul server dei crediti è lo pseudonimo del portafoglio (16 cifre esadecimali), e il feedback se lo porta.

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

function conPortafoglio(pseudonimo) {
  const prev = globalThis.SN_WALLET_MAIN;
  globalThis.SN_WALLET_MAIN = { pseudonym: () => pseudonimo };
  return () => { if (prev === undefined) delete globalThis.SN_WALLET_MAIN; else globalThis.SN_WALLET_MAIN = prev; };
}

test('chi ha un portafoglio manda anche il suo pseudonimo: è l’indirizzo del premio', async () => {
  const ing = ingressoFinto();
  const via = conPortafoglio('abcdef0123456789');
  try {
    await FB.submit({ text: 'non va il pulsante', submissionId: 'a-1' });
    assert.equal(ing.ricevuti.length, 1);
    assert.equal(ing.ricevuti[0].walletPseudonym, 'abcdef0123456789');
  } finally { via(); ing.restore(); }
});

test('senza portafoglio, o con uno pseudonimo di forma sbagliata, il campo non parte: il server rifiuterebbe il feedback', async () => {
  for (const storto of ['', 'ABCDEF0123456789', 'abcdef012345678', 'abcdef01234567890', 'non-esadecimale!', null]) {
    const ing = ingressoFinto();
    const via = conPortafoglio(storto);
    try {
      await FB.submit({ text: 'ciao', submissionId: 'a-3' });
      assert.equal('walletPseudonym' in ing.ricevuti[0], false, `«${storto}» non doveva partire`);
    } finally { via(); ing.restore(); }
  }
});
