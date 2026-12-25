// I modelli di partenza per creare immagini (#3497): quando valgono, cosa resta con «solo pesi aperti», che qualità e che
// parametri partono, quanto costa un'immagine secondo le righe di prezzo del router.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/modelCaps.js');
require('../../src/shared/immaginiModelli.js');
const C = globalThis.SN_CONST;
const I = globalThis.SN_IMMAGINI_MODELLI;
const FLUX = 'black-forest-labs/flux-3-1-image';
const KLEIN = 'black-forest-labs/flux-3-image-klein';

test('la partenza entra solo se la configurazione è arrivata e non parla di image_gen', () => {
  const base = { models: { chat: 'x' }, modelRegistry: { x: { provider: 'openrouter', model: 'a/b' } } };
  assert.equal(I.conPartenza(base, null).models.image_gen, undefined, 'senza configurazione arrivata non si inventa niente');
  const con = I.conPartenza(base, { models: { chat: 'x' } });
  assert.equal(con.models.image_gen, I.CATENA);
  assert.equal(con.models.chat, 'x');
  assert.ok(con.modelRegistry['flux-veloce'] && con.modelRegistry.x);
  assert.equal(I.conPartenza(base, { models: { image_gen: '' } }).models.image_gen, undefined, 'tolta dall\'owner resta tolta');
  const sua = I.conPartenza({ ...base, models: { image_gen: 'suo' } }, { models: { image_gen: 'suo' } });
  assert.equal(sua.models.image_gen, 'suo');
  assert.equal(sua.modelRegistry['flux-veloce'], undefined, 'scelta la sua catena, un modello tolto dall\'owner non torna');
});

test('un FLUX scritto col solo id parte veloce, non nella qualità più cara; una qualità scelta resta', () => {
  assert.equal(I.qualitaPer(FLUX, ''), 'low');
  assert.equal(I.qualitaPer(FLUX, 'high'), 'high');
  assert.equal(I.qualitaPer(KLEIN, ''), '');
  assert.equal(I.REGISTRO['flux-alta'].quality, 'high');
});

function tentativi(refs) {
  return C.buildModelAttempts(refs, I.REGISTRO, C.PROVIDER_ORDER, { openrouter: 'k' });
}

test('parte FLUX 3.1 in qualità «low», con Klein di riserva; con «solo pesi aperti» parte Klein', () => {
  const refs = I.CATENA.split(',').map((s) => s.trim());
  assert.deepEqual(tentativi(refs).map((a) => [a.model, a.quality || '']), [[FLUX, 'low'], [KLEIN, '']]);
  const pol = C.applyOpenWeightsPolicy(refs, I.REGISTRO, C.ACTIONS.IMAGE_GEN);
  assert.deepEqual(tentativi(pol.refs).map((a) => a.model), [KLEIN]);
});

test('una qualità sconosciuta nel registro non parte', () => {
  const reg = { a: { provider: 'openrouter', model: FLUX, quality: 'stellare' } };
  assert.equal(C.buildModelAttempts(['a'], reg, C.PROVIDER_ORDER, { openrouter: 'k' })[0].quality, undefined);
});

test('partono solo i parametri che il modello dichiara', () => {
  assert.deepEqual(I.parametri(I.PARAMETRI[FLUX], { quality: 'low', proporzioni: '16:9' }),
    { resolution: '1K', quality: 'low', aspect_ratio: '16:9', output_format: 'jpeg' });
  assert.deepEqual(I.parametri(I.PARAMETRI[KLEIN], { quality: 'low' }), { resolution: '1K', output_format: 'jpeg' });
  assert.deepEqual(I.parametri({ aspect_ratio: { type: 'enum', values: ['1:1'] } }, { proporzioni: '16:9' }), {});
  assert.deepEqual(I.parametri(null, { quality: 'low', proporzioni: '16:9' }), {});
});

test('il prezzo è quello della qualità chiesta a 1K; senza qualità, della più cara', () => {
  const riga = (variant, cost_usd) => ({ billable: 'output_image', unit: 'image', variant, cost_usd });
  const flux = I.prezziDaRighe([riga('low_1k', 0.01125), riga('low_2k', 0.03), riga('high_1k', 0.0225), { billable: 'input_image', unit: 'image', cost_usd: 1 }]);
  assert.equal(I.prezzoImmagine(flux, 'low'), 0.01125);
  assert.equal(I.prezzoImmagine(flux, ''), 0.0225);
  assert.equal(I.prezzoImmagine(I.prezziDaRighe([riga('1k', 0.009), riga('2k', 0.014)]), 'low'), 0.009);
  assert.equal(I.prezzoImmagine(I.prezziDaRighe([riga(undefined, 0.035)]), ''), 0.035);
  assert.equal(I.prezziDaRighe([]), null);
  assert.equal(I.prezzoImmagine(null, 'low'), null);
});

test('l\'attesa si dice solo per i modelli misurati', () => {
  assert.equal(I.attesa(FLUX), '5-8 s');
  assert.equal(I.attesa('recraft/recraft-v4.1'), '');
});
