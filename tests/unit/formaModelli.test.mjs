// La forma dei valori di config/models e la regola dei crediti stanno in un posto solo, la politica che il server
// incorpora (#3180): l'app le legge da lì, così il server non scrive un valore che l'app scarta in silenzio, e non
// ammette un modello che i crediti rifiutano.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { sorgenteGestione } from '../helpers/sorgenteGestione.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require('../../src/shared/constants.js');
require('../../src/shared/profiloLeggero.js');
const P = globalThis.SN_POLITICA_MODELLI;
const C = globalThis.SN_CONST;
const L = globalThis.SN_PROFILO_LEGGERO;
const leggi = (...p) => readFileSync(join(ROOT, ...p), 'utf8');

test('l’app usa le liste e le regole della politica, non copie sue', () => {
  assert.equal(C.REASONING_LEVELS, P.LIVELLI_RAGIONAMENTO);
  assert.equal(C.PROVIDER_SORTS, P.ORDINI_FORNITORI);
  assert.equal(L.SPENTA, P.LEGGERA_SPENTA);
  assert.equal(L.slug, P.slugDelRouter);
  for (const v of ['spenta', ' SPENTA ', 'acme/x', ' acme/x ', 'non uno slug', { model: 'acme/x', reasoning: 'LOW' }, { reasoning: 'boh' }, { model: 'x' }, null, 3]) {
    assert.deepEqual(L.normalizza({ f: v }).f ?? null, P.valoreLeggero(v), JSON.stringify(v));
  }
  assert.deepEqual(C.parseModelRefs(' a, ,b ,c,'), P.catenaDi(' a, ,b ,c,'));
});

test('nessuna copia a mano rimasta: livelli, slug, campi delle funzioni, cataloghi dei crediti', () => {
  assert.doesNotMatch(leggi('src', 'shared', 'profiloLeggero.js'), /'medium',\s*'high'|SLUG_RE\s*=/);
  assert.doesNotMatch(leggi('src', 'shared', 'modelli.js'), /\['auto', 'off', 'low'|\['auto', 'throughput'/);
  assert.doesNotMatch(sorgenteGestione(), /\(models\|profiloLeggero\)/);
  // I modelli di decisione si chiedono solo per il prezzo (#3271): ogni altra lista viene dalla politica.
  const liste = leggi('src', 'main', 'services', 'costoModelli.js').match(/\?output_modalities=\w+/g);
  assert.deepEqual(liste, ['?output_modalities=decisions']);
  assert.ok(!P.CATALOGHI_DEI_CREDITI.includes(liste[0]), 'se la politica la legge, qui la riga in più non serve');
});

test('i campi di config/models: radice nota e nome corto, il resto no', () => {
  assert.deepEqual(P.campoDeiModelli('models.chat'), { radice: 'models', chiave: 'chat', profilo: 'normale' });
  assert.deepEqual(P.campoDeiModelli('profiloLeggero.explain'), { radice: 'profiloLeggero', chiave: 'explain', profilo: 'leggero' });
  assert.equal(P.campoDeiModelli('modelRegistry.kimi').profilo, 'registro');
  for (const c of ['excludedProviders.x', 'models.', 'models', 'models._x', `models.${'a'.repeat(65)}`, '', null]) assert.equal(P.campoDeiModelli(c), null, String(c));
});

test('le funzioni che il server lascia scrivere sono quelle del censimento dell’app, né una in più né una in meno', () => {
  require('../../src/shared/modelUsage.js');
  const U = globalThis.SN_MODEL_USAGE;
  // La chiave di config/models e il nome della stessa funzione nei contatori anonimi (l'id del censimento).
  const censite = Object.fromEntries(U.list().filter((e) => e.ref && (e.from === 'user' || (e.from === 'owner' && e.action))).map((e) => [e.ref, e.id]));
  assert.deepEqual({ ...P.FUNZIONI_DEI_MODELLI }, censite);
  assert.equal(P.funzioneDeiModelliNota('filo_chat', {}), true);
  assert.equal(P.funzioneDeiModelliNota('filo-chat', { models: { filo_chat: 'a' } }), false);
  // Una chiave che il documento porta già (un'app più vecchia o più nuova) resta scrivibile, in tutti e due i profili.
  assert.equal(P.funzioneDeiModelliNota('vecchia', { models: { vecchia: 'a' } }), true);
  assert.equal(P.funzioneDeiModelliNota('vecchia', { profiloLeggero: { vecchia: 'spenta' } }), true);
});

test('la forma di uno slug del router sta in un posto solo della politica', () => {
  const testo = leggi('src', 'shared', 'politicaModelli.js');
  assert.equal(testo.split('[a-z0-9._:-]*$/').length - 1, 1, 'una seconda espressione dello slug del router');
  assert.deepEqual(P.giudizioCambioModello({ provider: 'openrouter', model: 'non uno slug' }), { ok: false, regola: 'modello' });
});

test('i crediti accettano la chiamata come la fa l’app: pesi dichiarati, nome, o il catalogo che leggono', () => {
  const decisore = 'acme/decisore-1';
  assert.equal(P.creditiAmmettonoChiamata(decisore, undefined, [{ id: 'acme/altro', hugging_face_id: 'x' }]), false);
  assert.equal(P.creditiAmmettonoChiamata(decisore, undefined, [{ id: decisore, hugging_face_id: 'acme/x' }]), true);
  assert.equal(P.creditiAmmettonoChiamata(decisore, 'open', null), true);
  assert.equal(P.creditiAmmettonoChiamata(decisore, 'proprietary', [{ id: decisore, hugging_face_id: 'acme/x' }]), false);
  assert.equal(P.creditiAmmettonoChiamata('perplexity/pplx-decider-v1.2', undefined, null), true, 'un modello stretto passa per nome');
  assert.equal(P.creditiAmmettonoChiamata('perplexity/sonar', undefined, null), false);
  assert.equal(P.creditiAmmettonoChiamata('anthropic/claude-haiku-4.5', undefined, null), true);
  assert.ok(P.CATALOGHI_DEI_CREDITI.includes(''), 'la lista dei modelli di testo è la prima');
  assert.equal(P.CATALOGHI_DEI_CREDITI[0], '');
});
