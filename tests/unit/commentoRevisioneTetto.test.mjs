// #3093.1: il commento della revisione (anche il testo di «Rimanda in correzione») oltre il tetto delle regole si ferma
// prima di scrivere, col numero di caratteri e quanti ne entrano; fino al tetto il cifrato sta nelle regole.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(resolve(ROOT, 'x.js'));
require(resolve(ROOT, 'src', 'shared', 'feedbackPublicKey.js'));
require(resolve(ROOT, 'src', 'shared', 'feedbackCrypto.js'));
require(resolve(ROOT, 'src', 'shared', 'feedbackStatus.js'));
require(resolve(ROOT, 'src', 'shared', 'feedbackThread.js'));
require(resolve(ROOT, 'src', 'shared', 'feedback.js'));

const FB = globalThis.SN_FEEDBACK;
const C = globalThis.SN_FEEDBACK_CRYPTO;

async function scrittura(patch) {
  const originale = globalThis.fetch;
  const corpi = [];
  globalThis.fetch = async (_url, opts) => {
    corpi.push(JSON.parse(opts.body));
    return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
  };
  try {
    await FB.updateStatus('id-di-prova', patch, { idToken: 'token-di-prova' });
    return { corpi };
  } catch (e) {
    return { corpi, errore: e };
  } finally {
    globalThis.fetch = originale;
  }
}

test('il tetto del commento è quello di `reviewComment` nelle regole', () => {
  const regole = readFileSync(resolve(ROOT, 'firestore.rules'), 'utf8');
  const tetti = [...regole.matchAll(/get\('reviewComment', ''\)\.size\(\) <= (\d+)/g)].map((m) => Number(m[1]));
  assert.deepEqual(tetti, [FB.TETTO_COMMENTO_REVISIONE]);
});

test('al massimo ammesso il cifrato sta nel tetto; un carattere in più lo sfora', async () => {
  for (const lettera of ['x', 'à', '€', '😀']) {
    const giusto = FB.commentoRevisioneTroppoLungo('x'.repeat(10)) === null;
    assert.ok(giusto);
    let n = 0;
    while (FB.commentoRevisioneTroppoLungo(lettera.repeat(n + 1)) === null) n += 1;
    const alLimite = await C.encryptForOwner(lettera.repeat(n));
    const oltre = await C.encryptForOwner(lettera.repeat(n + 1));
    assert.ok(alLimite.length <= FB.TETTO_COMMENTO_REVISIONE, `${lettera}: ${n} caratteri cifrati in ${alLimite.length}`);
    assert.ok(oltre.length > FB.TETTO_COMMENTO_REVISIONE, `${lettera}: ${n + 1} caratteri cifrati in ${oltre.length}`);
    assert.deepEqual(FB.commentoRevisioneTroppoLungo(lettera.repeat(n + 1)), { caratteri: n + 1, entrano: n });
  }
});

test('3.500 caratteri: niente parte, e l’errore dice quanti sono e quanti ne entrano', async () => {
  const { corpi, errore } = await scrittura({ status: 'todo', reviewDecision: 'accepted', reviewComment: 'a'.repeat(3500) });
  assert.equal(corpi.length, 0, 'la scrittura non doveva partire');
  assert.ok(errore && errore.tettoSuperato);
  const entrano = FB.commentoRevisioneTroppoLungo('a'.repeat(3500)).entrano;
  assert.match(errore.message, /3\.500 caratteri/);
  assert.ok(errore.message.includes(`ne entrano ${entrano.toLocaleString('it-IT')}`), errore.message);
  assert.match(errore.message, /Accorcialo/);
});

test('le lettere accentate contano per quello che occupano: ne entrano meno', () => {
  const semplici = FB.commentoRevisioneTroppoLungo('a'.repeat(3500)).entrano;
  const accentate = FB.commentoRevisioneTroppoLungo('è'.repeat(3500)).entrano;
  assert.ok(accentate < semplici, `${accentate} contro ${semplici}`);
});

test('un commento che entra si scrive cifrato come prima', async () => {
  const { corpi, errore } = await scrittura({ status: 'todo', reviewDecision: 'accepted', reviewComment: 'Tieni i dati in locale.' });
  assert.equal(errore, undefined);
  assert.equal(corpi.length, 1);
  assert.match(corpi[0].fields.reviewComment.stringValue, /^FENC1:/);
});
