// La riga «Aspetta #…» di Gestione dice la scheda in cui sta il feedback aspettato chiedendola a manageTabFor, la regola
// unica delle schede: un lavoro fermo sull'owner ha uno stato da Ricevuti ma sta in Aspettano (#2199.7, #3114).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const m of ['feedbackTransitions.js', 'feedbackStatus.js', 'feedbackThread.js', 'feedbackAttese.js', 'manageReview.js']) require(join(ROOT, 'src', 'shared', m));
const MR = globalThis.SN_MANAGE_REVIEW;

const fb = (status, statusReason, extra = {}) => Object.assign({ _id: `${status}-${statusReason}`, seq: 7, status, statusReason }, extra);

test('un aspettato fermo sull’owner (fusione, controllo di sicurezza, decisione, domanda) sta in Aspettano', () => {
  const fermi = [
    fb('design', 'l5'),
    fb('design', 'secaudit'),
    fb('design', 'decisione', { branch: 'worker/x' }),
    fb('design', 'clarify', { domandaId: 'D-12' }),
  ];
  for (const f of fermi) {
    assert.equal(MR.manageTabFor(f), 'waiting', f._id);
    assert.equal(MR.doveStaAtteso(f), `in ${MR.NOMI_SCHEDE.waiting}`, f._id);
  }
});

test('una richiesta di fusione che aspetta l’owner porta l’aspettato in Aspettano anche se lo stato è più indietro', () => {
  const f = fb('revision_security', '', { branch: 'worker/y' });
  const fusioni = { pending: [{ id: 'r1', feedbackId: f._id, branch: 'worker/y', used: false, discarded: false }], failed: [] };
  assert.equal(MR.manageTabFor(f, { fusioni }), 'waiting');
  assert.equal(MR.doveStaAtteso(f, { fusioni }), `in ${MR.NOMI_SCHEDE.waiting}`);
});

test('un nuovo da giudicare resta nei Ricevuti; fuori dalle schede dell’owner si dice lo stato', () => {
  assert.equal(MR.doveStaAtteso(fb('design', 'clarify')), `nei ${MR.NOMI_SCHEDE.inbox}`);
  const lavoro = MR.doveStaAtteso(fb('working', ''));
  assert.ok(lavoro && !/Ricevuti|Aspettano/.test(lavoro), lavoro);
});

test('un aspettato che aspetta a sua volta la fusione della sua origine si dice nella Fila, non col suo stato', () => {
  const f = fb('unlabeled', 'attesa_origine');
  assert.equal(MR.manageTabFor(f), 'queue');
  assert.equal(MR.doveStaAtteso(f), `nella ${MR.NOMI_SCHEDE.queue}`);
});

test('Gestione chiede la scheda dell’aspettato alla regola, non allo stato', () => {
  const src = readFileSync(join(ROOT, 'src', 'pages', 'manage', 'manageAttese.js'), 'utf8');
  const corpo = src.slice(src.indexOf('function statoAttesaTesto('), src.indexOf('function testoStatiAttese('));
  assert.match(corpo, /MR\.doveStaAtteso\(doc, opzSezioni\(\)\)/);
  assert.doesNotMatch(corpo, /nei Ricevuti/);
});
