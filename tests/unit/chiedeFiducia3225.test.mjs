// #3225: un tuo processo nato non fidato (sessione, manutentore, routine col biglietto sporco) salta i giudici e
// aspetta il tuo «Segna fidato» nei Ricevuti: Gestione lo dice così, senza il segno «questione di design» dei giudici.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
require(join(__dirname, '..', '..', 'src', 'shared', 'feedbackStatus.js'));
require(join(__dirname, '..', '..', 'src', 'shared', 'domande.js'));
require(join(__dirname, '..', '..', 'src', 'shared', 'manageReview.js'));
const MR = globalThis.SN_MANAGE_REVIEW;

const chiede = (over = {}) => ({
  _id: 'c1', status: 'design', statusReason: 'chiede_fiducia', fiducia: 'non_fidato', clientId: 'local:claude', senderProof: 'admin',
  pipeline: { skipped: 'chiede_fiducia', verdicts: [], l1Category: null, l2Class: null, action: 'human_review', stage: 'nascita' },
  ...over,
});

test('nei Ricevuti chiede la fiducia: rombo azzurro col suo motivo, non il cerchio dei giudici', () => {
  const fb = chiede();
  assert.equal(MR.manageTabFor(fb, {}), 'inbox');
  const segno = MR.segnoFermata(fb, {});
  assert.equal(segno.forma, 'rombo');
  assert.equal(segno.classe, 'locale');
  assert.match(segno.testo, /^Chiede di renderlo fidato/);
  assert.doesNotMatch(segno.testo, /design|tocca il server/);
  assert.match(MR.reasonText('chiede_fiducia'), /^chiede di renderlo fidato/);
  assert.equal(MR.chiedeFiducia(fb), true);
});

test('i giudici saltati si dicono anche senza fiducia, e non sembra «da ri-giudicare»', () => {
  const fb = chiede();
  assert.match(MR.judgesSkippedText(fb), /niente giudici, aspetta il tuo «Segna fidato»/);
  assert.equal(MR.classifyLegacyBlock(fb), null);
  // Gli altri segni di salto restano solo dei fidati.
  assert.equal(MR.judgesSkippedText(chiede({ pipeline: { ...fb.pipeline, skipped: 'fidato' } })), '');
});

test('segnato fidato e in coda non aspetta più il tuo sì: resta solo che i giudici non ci sono', () => {
  const dopo = chiede({ fiducia: 'fidato', status: 'todo', statusReason: '' });
  const t = MR.judgesSkippedText(dopo);
  assert.match(t, /niente giudici, l’hai segnato fidato tu/);
  assert.doesNotMatch(t, /aspetta/);
});

test('il rombo del dettaglio ha il titolo del processo, non quello del lavoro server', () => {
  const l3 = MR.livelli(chiede(), {}).find((l) => l.key === 'l3');
  assert.ok(l3, 'il livello 3 c’è');
  assert.match(JSON.stringify(l3), /l’ha aperto un tuo processo/);
  const server = MR.livelli(chiede({ statusReason: 'fidato' }), {}).find((l) => l.key === 'l3');
  assert.match(JSON.stringify(server), /il lavoro tocca il server/);
});
