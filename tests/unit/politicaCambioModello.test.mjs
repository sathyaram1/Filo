// Un modello che il manutentore mette nei predefiniti (#3180) passa la stessa politica delle chiamate coi crediti, coi
// pesi aperti detti dal catalogo del router letto in quel momento. Il server incorpora questa funzione col bake.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
const C = globalThis.SN_CONST;
const P = globalThis.SN_POLITICA_MODELLI;

const CATALOGO = [
  { id: 'acme/aperto-1', hugging_face_id: 'acme/aperto-1' },
  { id: 'acme/chiuso-1', hugging_face_id: '' },
  { id: 'perplexity/pplx-decider-v1.2', hugging_face_id: 'perplexity-ai/pplx-decider' },
];
const zdr = (righe) => P.zdrCatalogFrom(righe.map(([model_id, provider_name]) => ({ model_id, provider_name })));

test('SN_CONST espone la stessa funzione della politica, che il server incorpora', () => {
  assert.equal(C.giudizioCambioModello, P.giudizioCambioModello);
  assert.equal(C.isZdrHost, P.isZdrHost);
  assert.equal(C.hostPolicyViolation, P.hostPolicyViolation);
});

test('aperto per il catalogo e tutti gli host non esclusi a ritenzione zero: passa, con weights open', () => {
  const r = P.giudizioCambioModello({
    provider: 'openrouter', model: 'acme/aperto-1', catalogo: CATALOGO,
    hosts: [{ name: 'Fireworks' }, { name: 'Groq' }, { name: 'Novita' }],
    zdr: zdr([['acme/aperto-1', 'Fireworks'], ['acme/aperto-1', 'Groq']]),
  });
  assert.deepEqual(r, { ok: true, weights: 'open' });
});

test('un modello a decisioni elencato solo nel suo catalogo passa come gli altri', () => {
  const r = P.giudizioCambioModello({
    provider: 'openrouter', model: 'perplexity/pplx-decider-v1.2', catalogo: CATALOGO,
    hosts: [{ name: 'Perplexity' }], zdr: zdr([['perplexity/pplx-decider-v1.2', 'Perplexity']]),
  });
  assert.deepEqual(r, { ok: true, weights: 'open' });
});

test('modello chiuso fuori dall’elenco dei modelli stretti: rifiutato, anche se il nome sembra di una famiglia aperta', () => {
  const base = { provider: 'openrouter', hosts: [{ name: 'Fireworks' }], zdr: zdr([['acme/chiuso-1', 'Fireworks']]) };
  assert.equal(P.giudizioCambioModello({ ...base, model: 'acme/chiuso-1', catalogo: CATALOGO }).regola, 'chiuso');
  assert.equal(P.giudizioCambioModello({ ...base, model: 'acme/llama-finto', catalogo: CATALOGO }).regola, 'sconosciuto');
});

test('aperto con un host che non dichiara la ritenzione zero: rifiutato, col nome dell’host', () => {
  const r = P.giudizioCambioModello({
    provider: 'openrouter', model: 'acme/aperto-1', catalogo: CATALOGO,
    hosts: [{ name: 'Fireworks' }, { name: 'Lento' }], zdr: zdr([['acme/aperto-1', 'Fireworks']]),
  });
  assert.equal(r.ok, false);
  assert.equal(r.regola, 'ritenzione');
  assert.deepEqual(r.host, ['Lento']);
});

test('aperto servito solo da fornitori esclusi: rifiutato', () => {
  const r = P.giudizioCambioModello({
    provider: 'openrouter', model: 'acme/aperto-1', catalogo: CATALOGO,
    hosts: [{ name: 'Novita' }, { name: 'Google Vertex' }], zdr: zdr([['acme/aperto-1', 'Novita']]),
  });
  assert.equal(r.regola, 'esclusi');
});

test('catalogo, host o ritenzione non letti: rifiutato, mai accettato', () => {
  const base = { provider: 'openrouter', model: 'acme/aperto-1', catalogo: CATALOGO, hosts: [{ name: 'Fireworks' }], zdr: zdr([['acme/aperto-1', 'Fireworks']]) };
  assert.equal(P.giudizioCambioModello({ ...base, catalogo: null }).regola, 'catalogo');
  assert.equal(P.giudizioCambioModello({ ...base, catalogo: [] }).regola, 'catalogo');
  assert.equal(P.giudizioCambioModello({ ...base, hosts: null }).regola, 'catalogo');
  assert.equal(P.giudizioCambioModello({ ...base, zdr: null }).regola, 'catalogo');
});

test('Anthropic solo servito da Anthropic; un modello stretto solo per nome', () => {
  const h = 'anthropic/claude-haiku-4.5';
  assert.deepEqual(P.giudizioCambioModello({ provider: 'openrouter', model: h, hosts: [{ name: 'Amazon Bedrock' }, { name: 'Anthropic' }] }), { ok: true });
  assert.equal(P.giudizioCambioModello({ provider: 'openrouter', model: h, hosts: [{ name: 'Amazon Bedrock' }] }).regola, 'produttore');
  assert.deepEqual(P.giudizioCambioModello({ provider: 'anthropic', model: h }), { ok: true });
  assert.deepEqual(P.giudizioCambioModello({ provider: 'anthropic', model: 'claude-haiku-4-5' }), { ok: true });
  assert.equal(P.giudizioCambioModello({ provider: 'anthropic', model: 'acme/aperto-1' }).regola, 'fornitore');
  assert.equal(P.giudizioCambioModello({ provider: 'gemini', model: 'acme/aperto-1' }).regola, 'fornitore');
  const stretto = { provider: 'openrouter', model: 'typesafe/jev', hosts: [{ name: 'TypeSafe' }], zdr: zdr([['typesafe/jev', 'TypeSafe']]) };
  assert.deepEqual(P.giudizioCambioModello(stretto), { ok: true });
});

// #3497: senza ritenzione zero dichiarata, un produttore di immagini su una funzione di testo riceverebbe il testo dell'utente.
test('un produttore di sole immagini entra nel registro e nella funzione che disegna, da nessun\'altra parte', () => {
  require(join(ROOT, 'src', 'shared', 'immaginiModelli.js'));
  const giudizio = (model, campo) => P.giudizioCambioModello({ provider: 'openrouter', model, campo, hosts: [{ name: 'Black Forest Labs' }] });
  const flux = 'black-forest-labs/flux-3-1-image';
  const klein = 'black-forest-labs/flux-3-image-klein';
  const disegna = globalThis.SN_IMMAGINI_MODELLI.FUNZIONE;
  for (const campo of ['modelRegistry.flux', `models.${disegna}`, `profiloLeggero.${disegna}`]) {
    assert.deepEqual(giudizio(flux, campo), { ok: true }, campo);
    assert.deepEqual(giudizio(klein, campo), { ok: true, weights: 'open' }, campo);
  }
  for (const campo of ['models.filo_chat', 'models.explain', 'profiloLeggero.translate_page', 'supportModels.judge1', `supportModels.${disegna}`, '', undefined]) {
    assert.equal(giudizio(flux, campo).regola, 'soloImmagini', String(campo));
    assert.equal(giudizio(klein, campo).regola, 'soloImmagini', String(campo));
  }
});

test('un id che non è un modello del router si rifiuta prima di leggere qualunque cosa', () => {
  for (const model of ['', '  ', 'senza-barra', '../x/y', 'a/b c', '<script>/x']) {
    assert.equal(P.giudizioCambioModello({ provider: 'openrouter', model, catalogo: CATALOGO, hosts: [] }).regola, 'modello');
  }
});

// #3180 giro 2: «questi host bastano quando paga Filo» è una regola sola, per le chiamate e per i cambi.
test('la ritenzione zero dei cambi e delle chiamate pagate da Filo è la stessa funzione della politica', async () => {
  const { readFileSync } = await import('node:fs');
  const fornitore = readFileSync(join(ROOT, 'src', 'main', 'services', 'providers', 'openrouter.js'), 'utf8');
  assert.match(fornitore, /C\.hostSenzaRitenzione\(/, 'le chiamate usano la regola della politica');
  assert.match(fornitore, /C\.ritenzioneZeroRichiesta\(/, 'e la sua esenzione');
  assert.doesNotMatch(fornitore, /hosts\.filter\(\(h\) => !C\.isZdrHost/, 'niente copia della regola nel fornitore');
  assert.equal(C.hostSenzaRitenzione, P.hostSenzaRitenzione);
  const hosts = [{ name: 'Fireworks' }, { name: 'Lento' }, { name: 'Escluso' }];
  const dichiarati = [{ name: 'Fireworks' }];
  assert.deepEqual(P.hostSenzaRitenzione({ hosts, model: 'acme/aperto-1', excluded: ['Escluso'], zdr: dichiarati }).map((h) => h.name), ['Lento']);
  assert.deepEqual(P.hostSenzaRitenzione({ hosts: [{ name: 'Anthropic' }], model: 'anthropic/claude-haiku-4.5', excluded: [], zdr: [] }), []);
  assert.equal(P.ritenzioneZeroRichiesta('anthropic/claude-haiku-4.5'), false);
  assert.equal(P.ritenzioneZeroRichiesta('acme/aperto-1'), true);
});
