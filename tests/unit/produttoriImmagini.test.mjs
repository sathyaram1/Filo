// La quarta categoria della politica sui modelli (#3497): chi fa solo modelli di immagini è ammesso anche a pesi chiusi e
// comprato da lui, chi sta fuori elenco no. L'elenco nel codice e quello scritto nei documenti sono lo stesso.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
const C = globalThis.SN_CONST;
const P = globalThis.SN_POLITICA_MODELLI;
const radice = fileURLToPath(new URL('../../', import.meta.url));

const FLUX = 'black-forest-labs/flux-3-1-image';
const KLEIN = 'black-forest-labs/flux-3-image-klein';

test('i produttori di sole immagini passano coi crediti anche a pesi chiusi', () => {
  for (const m of [FLUX, KLEIN, 'recraft/recraft-v4.1-flash', 'krea/krea-2']) {
    assert.equal(C.creditsAllowModel(m), true, m);
    assert.ok(P.imageProducerRule(m), m);
  }
});

test('un produttore di immagini fuori elenco è rifiutato: laboratori esclusi, chi fa anche modelli linguistici, Riverflow', () => {
  for (const m of ['google/gemini-3-pro-image', 'openai/gpt-image-2', 'x-ai/grok-imagine', 'qwen/qwen-image-max', 'minimax/image-02',
    'sourceful/riverflow-v2', 'microsoft/mai-image-2', 'bytedance-seed/seedream-5', 'tencent/hunyuan-image-pro', 'acme/disegna']) {
    assert.equal(P.imageProducerRule(m), null, m);
    assert.equal(C.producerOnlyRule(m), null, m);
  }
  for (const m of ['google/gemini-3-pro-image', 'openai/gpt-image-2', 'x-ai/grok-imagine', 'sourceful/riverflow-v2', 'microsoft/mai-image-2', 'acme/disegna']) {
    assert.equal(C.creditsAllowModel(m), false, m);
  }
});

test('si comprano solo da chi li fa: un altro host, o un escluso, viola la politica', () => {
  assert.deepEqual(C.producerOnlyRule(FLUX).only, ['black-forest-labs']);
  assert.equal(C.servedPolicyViolation({ servedBy: 'Black Forest Labs', model: FLUX, excluded: C.DEFAULT_EXCLUDED_PROVIDERS }), '');
  assert.equal(C.servedPolicyViolation({ servedBy: 'Google', model: FLUX, excluded: C.DEFAULT_EXCLUDED_PROVIDERS }), 'excluded');
  assert.equal(C.servedPolicyViolation({ servedBy: 'DeepInfra', model: FLUX, excluded: C.DEFAULT_EXCLUDED_PROVIDERS }), 'not-producer');
});

test('con «solo pesi aperti» resta Klein e FLUX 3.1 no', () => {
  assert.equal(C.isOpenWeightsModelId(KLEIN), true);
  assert.equal(C.isOpenWeightsModelId(FLUX), false);
});

test('ogni produttore ammesso sta scritto nei documenti, e i documenti non ne nominano altri', () => {
  const copie = readdirSync(radice).filter((n) => /^filo-model-policy.*\.md$/.test(n)).map((n) => join(radice, n));
  assert.ok(copie.length);
  const attesi = P.IMAGE_MODEL_PRODUCERS.map((r) => r.nome).sort();
  for (const f of [join(radice, 'transparency', 'models.md'), ...copie]) {
    const riga = /\*\*Produttori di immagini ammessi oggi\*\*[^:]*:([^.]*)\./.exec(readFileSync(f, 'utf8'));
    assert.ok(riga, `${f}: manca l'elenco dei produttori di immagini`);
    assert.deepEqual([...riga[1].matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]).sort(), attesi, f);
  }
});
