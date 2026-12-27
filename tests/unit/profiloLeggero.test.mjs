// #3148 — il profilo della modalità leggera: partenza, normalizzazione e catena dei tentativi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/profiloLeggero.js');
const P = globalThis.SN_PROFILO_LEGGERO;
const A = globalThis.SN_CONST.ACTIONS;

const NORMALE = [
  { provider: 'openrouter', apiKey: 'k', model: 'anthropic/claude-opus-4.8', reasoning: 'high', sort: 'latency' },
  { provider: 'openrouter', apiKey: 'k', model: 'deepseek/deepseek-v4-pro' },
];

test('senza profilo in config vale la partenza: chat su Haiku, riordino spento, sicurezza come il normale', () => {
  const p = P.profiloDa(undefined);
  assert.deepEqual(P.voce(p, A.FILO_CHAT), { model: 'anthropic/claude-haiku-5.5' });
  assert.equal(P.NOME_HAIKU, 'Haiku 5.5');
  // Senza un prezzo a listino, una risposta di cui il router non dice il costo si conterebbe zero.
  assert.deepEqual(globalThis.SN_CONST.DEFAULT_SETTINGS.pricing[P.HAIKU], { input: 0.1, output: 0.5 });
  assert.deepEqual(globalThis.SN_CONST.notionalPricingFor(P.HAIKU), { input: 0.1, output: 0.5 });
  assert.deepEqual(globalThis.SN_CONST.parseModelRefs('anthropic/claude-3.5-haiku'), [P.HAIKU], 'il ritirato va sullo stesso Haiku');
  assert.deepEqual(P.voce(p, A.FILO_TAB_TRIAGE), { spenta: true });
  assert.deepEqual(P.voce(p, A.FILO_TAB_SUMMARY), { spenta: true });
  assert.deepEqual(P.voce(p, A.SPELLCHECK_SEMANTIC), { reasoning: 'off' });
  for (const a of [A.SAFEBROWSE_JUDGE, A.FEEDBACK_L0, A.TTS, A.TRANSCRIBE_AUDIO, A.IMAGE_GEN]) assert.equal(P.voce(p, a), null, a);
});

test('un profilo dichiarato vale com\'è, anche vuoto; i valori storti cadono', () => {
  assert.equal(P.voce(P.profiloDa({}), A.FILO_CHAT), null);
  const p = P.profiloDa({ filo_chat: 'qwen/qwen3-32b', explain: '<b>x</b>', help: 'SPENTA', edit_text: { model: 'x', reasoning: 'low' } });
  assert.deepEqual(P.voce(p, A.FILO_CHAT), { model: 'qwen/qwen3-32b' });
  assert.equal(P.voce(p, A.EXPLAIN), null);
  assert.deepEqual(P.voce(p, A.HELP), { spenta: true });
  assert.deepEqual(P.voce(p, A.EDIT_TEXT), { reasoning: 'low' });
});

test('un modello diverso parte da solo su OpenRouter con la stessa chiave, senza i ripieghi cari', () => {
  const out = P.applica(NORMALE, { model: 'anthropic/claude-haiku-4.5' });
  assert.deepEqual(out, [{ provider: 'openrouter', apiKey: 'k', model: 'anthropic/claude-haiku-4.5' }]);
});

test('chi usa già quel modello lo tiene col ragionamento più basso', () => {
  const gia = [{ provider: 'openrouter', apiKey: 'k', model: 'anthropic/claude-haiku-4.5', reasoning: 'medium' }];
  assert.deepEqual(P.applica(gia, { model: 'anthropic/claude-haiku-4.5' }), [{ ...gia[0], reasoning: 'off' }]);
  assert.deepEqual(P.applica(NORMALE, { reasoning: 'off' }).map((a) => a.reasoning), ['off', 'off']);
  assert.equal(P.applica(NORMALE, null), NORMALE);
});

test('il select della pagina e il dato si traducono avanti e indietro', () => {
  const p = P.profiloDa(undefined);
  assert.equal(P.sceltaDi(p, A.FILO_CHAT), P.HAIKU);
  assert.equal(P.sceltaDi(p, A.SPELLCHECK_CONTEXT), 'meno');
  assert.equal(P.sceltaDi(p, A.FILO_TAB_TRIAGE), 'spenta');
  assert.equal(P.sceltaDi(p, A.FEEDBACK_L0), '');
  assert.deepEqual(P.daScelta('meno'), { reasoning: 'off' });
  assert.equal(P.daScelta(''), null);
  assert.equal(P.daScelta('spenta'), 'spenta');
});
