// #1698 (pacchetto Modelli): il modello di una sola funzione sopra i predefiniti (#1346), a mano e a parole; gli id
// grezzi di sola voce respinti (#1347); le funzioni di un'app in pausa fuori dall'elenco (#1592.1).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const m of ['constants', 'i18n', 'modelCaps', 'modelUsage', 'modelChainEditor', 'contenutoEsterno', 'preferences', 'wallet', 'stimaCosto']) {
  require(join(ROOT, 'src', 'shared', `${m}.js`));
}
const C = globalThis.SN_CONST;
const Caps = globalThis.SN_MODEL_CAPS;
const U = globalThis.SN_MODEL_USAGE;
const MC = globalThis.SN_MODEL_CHAIN;
const P = globalThis.SN_PREF;
const S = globalThis.SN_STIMA_COSTO;
const { ACTIONS: A } = C;

const REG = {
  kimi: { provider: 'openrouter', model: 'moonshotai/kimi-k2' },
  deepseek: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro' },
  flash: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' },
};
const PREDEFINITI = { [A.FILO_CHAT]: 'deepseek', [A.TRANSLATE_SELECTION]: 'deepseek', [A.FILO_TAB_SUMMARY]: 'deepseek' };
const CATALOGO = [
  { id: 'moonshotai/kimi-k2', pricing: { prompt: '0.0000006', completion: '0.0000025' } },
  { id: 'deepseek/deepseek-v4-pro', pricing: { prompt: '0.0000004', completion: '0.0000008' } },
  { id: 'deepseek/deepseek-v4-flash', pricing: { prompt: '0.0000001', completion: '0.0000002' } },
];

// ── #1346: la scelta di una funzione sopra i predefiniti ──────────────────────

test('la scelta per una funzione vince sul predefinito, le altre seguono il predefinito anche quando cambia', () => {
  const scelti = { [A.FILO_CHAT]: 'kimi' };
  const m = C.effectiveModels(PREDEFINITI, scelti, REG);
  assert.equal(m[A.FILO_CHAT], 'kimi');
  assert.equal(m[A.TRANSLATE_SELECTION], 'deepseek');
  // L'owner aggiorna i predefiniti: la chat resta, le traduzioni seguono.
  const dopo = C.effectiveModels({ ...PREDEFINITI, [A.FILO_CHAT]: 'flash', [A.TRANSLATE_SELECTION]: 'flash' }, scelti, REG);
  assert.equal(dopo[A.FILO_CHAT], 'kimi');
  assert.equal(dopo[A.TRANSLATE_SELECTION], 'flash');
  // «Torna al predefinito» la salva vuota.
  assert.equal(C.effectiveModels(PREDEFINITI, { [A.FILO_CHAT]: '' }, REG)[A.FILO_CHAT], 'deepseek');
});

test('un modello sparito dal registro: la funzione torna al predefinito e la scelta si riconosce come persa', () => {
  const senzaKimi = { deepseek: REG.deepseek, flash: REG.flash };
  const scelti = { [A.FILO_CHAT]: 'kimi', [A.TRANSLATE_SELECTION]: 'flash', [A.FILO_TAB_SUMMARY]: '' };
  assert.equal(C.effectiveModels(PREDEFINITI, scelti, senzaKimi)[A.FILO_CHAT], 'deepseek');
  assert.deepEqual(C.sceltePerse(scelti, senzaKimi), [{ azione: A.FILO_CHAT, catena: 'kimi' }]);
  // Un id grezzo resta valido; con la config non ancora letta (registro vuoto) non si giudica niente.
  assert.deepEqual(C.sceltePerse({ [A.FILO_CHAT]: 'moonshotai/kimi-k2' }, senzaKimi), []);
  assert.deepEqual(C.sceltePerse(scelti, {}), []);
});

test('a parole: coi predefiniti accesi «chat: kimi» scrive la scelta della sola chat, coi propri la griglia', () => {
  const conPredefiniti = P.buildPreferencePartial('modello_funzione', 'Chat con Filo: kimi', { attuali: { useDefaultModels: true } });
  assert.deepEqual(conPredefiniti.partial, { modelliScelti: { [A.FILO_CHAT]: 'kimi' } });
  const propri = P.buildPreferencePartial('modello_funzione', 'Chat con Filo: kimi', { attuali: { useDefaultModels: false } });
  assert.deepEqual(propri.partial, { models: { [A.FILO_CHAT]: 'kimi' } });
  const torna = P.buildPreferencePartial('modello_funzione', 'chat: predefinito', { attuali: { useDefaultModels: true } });
  assert.deepEqual(torna.partial, { modelliScelti: { [A.FILO_CHAT]: '' } });
  assert.deepEqual(torna.modelloFunzione.refs, []);
});

function conMain({ settings, defaults, fonte = 'own' }, fn) {
  const orig = { storage: globalThis.SN_STORAGE, wm: globalThis.SN_WALLET_MAIN, fetch: global.fetch };
  globalThis.SN_STORAGE = { getSettings: async () => ({ apiKeys: { openrouter: 'k-prova' }, ...settings }) };
  globalThis.SN_WALLET_MAIN = { keySource: async () => fonte, keySourceOf: async () => fonte };
  global.fetch = async () => ({ ok: true, status: 200, async json() { return { data: CATALOGO }; } });
  const Defaults = { get: () => defaults, getSubito: async () => defaults };
  return Promise.resolve().then(() => fn(Defaults)).finally(() => {
    globalThis.SN_STORAGE = orig.storage; globalThis.SN_WALLET_MAIN = orig.wm; global.fetch = orig.fetch;
  });
}

test('chiesto a Filo coi predefiniti: l’OK dice se il modello nuovo costa di più o di meno di quello di adesso', async () => {
  const { verificaCambio } = require(join(ROOT, 'src', 'main', 'services', 'costoModelli.js'));
  const defaults = { models: PREDEFINITI, modelRegistry: REG };
  await conMain({ settings: { useDefaultModels: true, modelliScelti: {} }, defaults }, async (Defaults) => {
    const caro = await verificaCambio({ action: A.FILO_CHAT, refs: ['kimi'] }, { Defaults });
    assert.equal(caro.rifiuto, undefined, caro.rifiuto);
    assert.match(caro.costo, /^Costa di più di quello che usa adesso \(«deepseek»\)/);
    const economico = await verificaCambio({ action: A.FILO_CHAT, refs: ['flash'] }, { Defaults });
    assert.match(economico.costo, /^Costa di meno di quello che usa adesso \(«deepseek»\)/);
    // Un nome che il registro predefinito non ha: rifiuto con l'elenco giusto, la stessa frase della riga della pagina.
    const ignoto = await verificaCambio({ action: A.FILO_CHAT, refs: ['gpt9'] }, { Defaults });
    assert.equal(ignoto.rifiuto, C.rifiutoNomiIgnoti('gpt9', REG, 'fra i modelli predefiniti'));
    assert.match(ignoto.rifiuto, /«gpt9» non è fra i modelli predefiniti: ci sono kimi, deepseek, flash/);
    // Niente da riportare al predefinito.
    assert.match((await verificaCambio({ action: A.FILO_CHAT, refs: [] }, { Defaults })).rifiuto, /usa già il modello predefinito/);
  });
  // Già cambiata a mano: «adesso» è la scelta, non il predefinito.
  await conMain({ settings: { useDefaultModels: true, modelliScelti: { [A.FILO_CHAT]: 'flash' } }, defaults }, async (Defaults) => {
    const r = await verificaCambio({ action: A.FILO_CHAT, refs: ['kimi'] }, { Defaults });
    assert.match(r.costo, /^Costa di più di quello che usa adesso \(«flash»\)/);
    // Chiedere il predefinito la riporta a seguire l'owner, e lo dice.
    const torna = await verificaCambio({ action: A.FILO_CHAT, refs: ['deepseek'] }, { Defaults });
    assert.deepEqual(torna.catene, { [A.FILO_CHAT]: '' });
    assert.match(torna.costo, /torna a seguire/);
  });
  // Coi crediti di Filo un modello che la politica non paga non riceve l'OK: la chat smetterebbe di rispondere.
  await conMain({ settings: { useDefaultModels: true, modelliScelti: {} }, defaults, fonte: 'personal' }, async (Defaults) => {
    const r = await verificaCambio({ action: A.FILO_CHAT, refs: ['openai/gpt-4o'] }, { Defaults });
    assert.match(r.rifiuto || '', /non parte con la chiave di Filo/);
    assert.equal((await verificaCambio({ action: A.FILO_CHAT, refs: ['kimi'] }, { Defaults })).rifiuto, undefined);
  });
  // Già sul predefinito: chiederlo di nuovo non chiede un OK a vuoto.
  await conMain({ settings: { useDefaultModels: true, modelliScelti: {} }, defaults }, async (Defaults) => {
    const r = await verificaCambio({ action: A.FILO_CHAT, refs: [PREDEFINITI[A.FILO_CHAT].split(',')[0].trim()] }, { Defaults });
    assert.match(r.rifiuto, /usa già questo modello/);
  });
});

// #1804.2 — una famiglia coi predefiniti: i ripieghi che restano dietro la scelta sono quelli di ogni funzione.
test('una famiglia coi predefiniti: la conferma dice i ripieghi di ogni funzione, non quelli della prima per tutte', async () => {
  const { verificaCambio } = require(join(ROOT, 'src', 'main', 'services', 'costoModelli.js'));
  const reg = { ...REG, gemma: { provider: 'openrouter', model: 'google/gemma-3-27b-it' }, lite: { provider: 'openrouter', model: 'google/gemma-3-4b-it' } };
  const mazzi = [A.DECKS_CHAT, A.DECKS_OPINION, A.DECKS_AUTOTAG, A.DECKS_SEARCH_FILTER];
  const nomi = ['chat', 'parere', 'etichette', 'filtro'];
  const diverse = { [A.DECKS_CHAT]: 'deepseek, gemma', [A.DECKS_OPINION]: 'deepseek, gemma', [A.DECKS_AUTOTAG]: 'flash, lite', [A.DECKS_SEARCH_FILTER]: 'flash' };
  await conMain({ settings: { useDefaultModels: true, modelliScelti: {} }, defaults: { models: diverse, modelRegistry: reg } }, async (Defaults) => {
    const r = await verificaCambio({ action: mazzi[0], actions: mazzi, nomi, refs: ['kimi'] }, { Defaults });
    assert.equal(r.rifiuto, undefined, r.rifiuto);
    assert.match(r.costo, /Se non risponde, come il predefinito: chat, parere passano a «gemma»; etichette passa a «lite»; filtro non ha ripieghi\./);
    assert.doesNotMatch(r.costo, /Se non risponde passa a «gemma»/);
    // Quello che si salva dice gli stessi ripieghi della frase.
    assert.deepEqual(mazzi.map((a) => r.catene[a]), ['kimi, gemma', 'kimi, gemma', 'kimi, lite', 'kimi']);
  });
  const uguali = Object.fromEntries(mazzi.map((a) => [a, 'deepseek, gemma']));
  await conMain({ settings: { useDefaultModels: true, modelliScelti: {} }, defaults: { models: uguali, modelRegistry: reg } }, async (Defaults) => {
    const r = await verificaCambio({ action: mazzi[0], actions: mazzi, nomi, refs: ['kimi'] }, { Defaults });
    assert.match(r.costo, /Se non risponde passa a «gemma», come il predefinito\./);
  });
});

test('il confronto dei costi: pari, ignoto, e nessun confronto se è lo stesso modello', () => {
  const ctx = { modo: 'dollari', listino: S.listinoDaCatalogo(CATALOGO), registro: {} };
  assert.equal(S.confronto(A.FILO_CHAT, { ref: 'deepseek', registry: REG }, { ref: 'deepseek', registry: REG }, ctx), '');
  const ignoto = S.confronto(A.FILO_CHAT, { ref: 'x/sconosciuto', registry: REG }, { ref: 'deepseek', registry: REG }, ctx);
  assert.match(ignoto, /Non so dire se costa più o meno/);
  const pari = S.confronto(A.FILO_CHAT, { ref: 'gemello', registry: { ...REG, gemello: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro:nitro' } } }, { ref: 'deepseek', registry: REG }, ctx);
  assert.match(pari, /più o meno come/);
});

// ── #1347: id grezzi di sola voce ────────────────────────────────────────────

test('un id grezzo di sola voce è respinto in una funzione di testo, ammesso nella lettura ad alta voce', () => {
  for (const id of ['hexgrad/kokoro-82m', 'deepgram/aura-2']) {
    const v = Caps.verdettoRiferimento(id, A.EXPLAIN, {});
    assert.equal(v.ok, false, `${id} passava in Spiega`);
    assert.match(v.reason, /testo/);
    assert.equal(Caps.verdettoRiferimento(id, A.TTS, {}).ok, true);
  }
  // Un id che non si riconosce resta ammesso: un blocco falso fermerebbe un modello buono.
  assert.equal(Caps.verdettoRiferimento('qualcuno/modello-nuovo', A.EXPLAIN, {}).ok, true);
  // Lo stesso verdetto lo dà il validatore dell'editor della pagina.
  assert.equal(MC.makeValidator(A.EXPLAIN, () => ({}))('hexgrad/kokoro-82m').ok, false);
  assert.equal(MC.makeValidator(A.EXPLAIN, () => ({}))('kimi').ok, true);
});

// ── #1592.1: le funzioni di un'app in pausa ──────────────────────────────────

test('col Deck builder in pausa le funzioni dei Mazzi spariscono dall’elenco dei modelli e dalla chat', () => {
  const MAZZI = [A.DECKS_CHAT, A.DECKS_OPINION, A.DECKS_AUTOTAG, A.DECKS_SEARCH_FILTER];
  const nomi = () => MC.actionLabels().map(([a]) => a);
  try {
    globalThis.SN_APP_APERTE = () => ({ mazzi: false, bacheca: true });
    for (const a of MAZZI) assert.ok(!nomi().includes(a), `${a} compare con l'app in pausa`);
    assert.ok(nomi().includes(A.FILO_CHAT));
    const r = P.buildPreferencePartial('modello_funzione', 'Mazzi — parere su una carta: kimi');
    assert.ok(r.rifiuto, 'la chat trovava una funzione nascosta');
    assert.doesNotMatch(r.perModello, /Mazzi/);
    globalThis.SN_APP_APERTE = () => ({ mazzi: true });
    for (const a of MAZZI) assert.ok(nomi().includes(a), `${a} manca con l'app aperta`);
    assert.deepEqual([...U.funzioniNascoste({ mazzi: false })].sort(), [...MAZZI].sort());
  } finally {
    delete globalThis.SN_APP_APERTE;
  }
});

test('#1698.1 — la pagina e la chat salvano la stessa fila: senza doppioni, e il predefinito non è una scelta', () => {
  // La riga della pagina col primo modello cambiato nel ripiego del predefinito: gemma una volta sola, come a parole.
  assert.equal(C.sceltaDaSalvare('gemma, gemma', 'deepseek, gemma'), 'gemma');
  assert.equal(C.sceltaDaSalvare('gemma, gemma', 'deepseek, gemma'), C.sceltaSopraPredefinito('gemma', 'deepseek, gemma'));
  assert.equal(C.sceltaDaSalvare('kimi, gemma', 'deepseek, gemma'), C.sceltaSopraPredefinito('kimi', 'deepseek, gemma'));
  assert.equal(C.sceltaDaSalvare('deepseek, gemma', 'deepseek, gemma'), '');
  assert.equal(C.sceltaDaSalvare('', 'deepseek, gemma'), '');
});

test('#1698.1 — tolto o rinominato il solo ripiego, la scelta resta col modello scelto; tolto il modello scelto, si perde', () => {
  const reg = { kimi: REG.kimi, deepseek: REG.deepseek, gemma: { provider: 'openrouter', model: 'google/gemma-4-31b-it' } };
  const senzaGemma = { kimi: REG.kimi, deepseek: REG.deepseek, gemma3: reg.gemma };
  const scelti = { [A.FILO_CHAT]: 'kimi, gemma' };
  assert.equal(C.effectiveModels({ [A.FILO_CHAT]: 'deepseek, gemma3' }, scelti, senzaGemma)[A.FILO_CHAT], 'kimi');
  assert.deepEqual(C.scelteDaRiallineare(scelti, senzaGemma, { [A.FILO_CHAT]: 'deepseek, gemma3' }),
    { perse: [], ripulite: [{ azione: A.FILO_CHAT, catena: 'kimi' }] });
  assert.deepEqual(C.sceltePerse(scelti, senzaGemma), []);
  // Il ripiego caduto lascia proprio il predefinito: la funzione torna a seguire l'owner.
  assert.deepEqual(C.scelteDaRiallineare({ [A.FILO_CHAT]: 'deepseek, gemma' }, senzaGemma, { [A.FILO_CHAT]: 'deepseek' }).ripulite,
    [{ azione: A.FILO_CHAT, catena: '' }]);
  const senzaKimi = { deepseek: REG.deepseek, gemma: reg.gemma };
  assert.deepEqual(C.scelteDaRiallineare(scelti, senzaKimi, {}), { perse: [{ azione: A.FILO_CHAT, catena: 'kimi, gemma' }], ripulite: [] });
  assert.equal(C.effectiveModels({ [A.FILO_CHAT]: 'deepseek' }, scelti, senzaKimi)[A.FILO_CHAT], 'deepseek');
});

test('#1698.1 — un nome che il registro non ha: la stessa frase per la riga della pagina e per la chat', () => {
  assert.equal(C.rifiutoNomiIgnoti('kimi', REG, 'fra i modelli predefiniti'), '');
  assert.equal(C.rifiutoNomiIgnoti('moonshotai/kimi-k2', REG, 'fra i modelli predefiniti'), '', 'un id grezzo è un nome');
  assert.equal(C.rifiutoNomiIgnoti('kimmi', REG, 'fra i modelli predefiniti'), '«kimmi» non è fra i modelli predefiniti: ci sono kimi, deepseek, flash');
  assert.match(C.rifiutoNomiIgnoti('kimmi, glm', REG, 'fra i tuoi modelli'), /^«kimmi», «glm» non sono fra i tuoi modelli/);
});

test('a parole si salva quello che salverebbe la riga della pagina: ripieghi del predefinito dietro, il predefinito non è una scelta', () => {
  assert.equal(C.sceltaSopraPredefinito('kimi', 'deepseek, gemma'), 'kimi, gemma');
  assert.equal(C.sceltaSopraPredefinito(['gemma'], 'deepseek, gemma'), 'gemma');
  assert.equal(C.sceltaSopraPredefinito('kimi, glm', 'deepseek, gemma'), 'kimi, glm');
  assert.equal(C.sceltaSopraPredefinito('deepseek', 'deepseek, gemma'), '');
  assert.equal(C.sceltaSopraPredefinito('deepseek, gemma', 'deepseek, gemma'), '');
  assert.equal(C.sceltaSopraPredefinito('kimi', ''), 'kimi');
  assert.equal(C.sceltaSopraPredefinito('', 'deepseek'), '');
});

// ── #1698.1: una regola sola per «questo modello non partirebbe» ────────────

test('#1698.1 — il verdetto di avvio: pesi aperti, crediti, e chi serve il modello per testo e per voce', async () => {
  const Parte = require(join(ROOT, 'src', 'main', 'services', 'modelloParte.js'));
  const orig = { wm: globalThis.SN_WALLET_MAIN, gate: globalThis.SN_MODEL_GATE };
  let host = { ok: true };
  globalThis.SN_MODEL_GATE = { hostVerdict: async () => host };
  const gpt = { provider: 'openrouter', model: 'openai/gpt-4o' };
  const kimi = { provider: 'openrouter', model: 'moonshotai/kimi-k2' };
  try {
    globalThis.SN_WALLET_MAIN = { keySourceOf: async () => 'own' };
    const eff = { apiKeys: { openrouter: 'k' } };
    // «Solo pesi aperti» acceso: un proprietario non parte, anche con la chiave propria.
    const pesi = await Parte.verdetto(gpt, { action: A.FILO_CHAT, eff: { ...eff, openWeightsOnly: true } });
    assert.deepEqual(pesi, { ok: false, motivo: 'pesi' });
    assert.match(Parte.frase(pesi, 'gpt', A.FILO_CHAT), /^Con «gpt» questa funzione non parte con «solo modelli a pesi aperti» acceso/);
    assert.equal((await Parte.verdetto(gpt, { action: A.FILO_CHAT, eff })).ok, true, 'con la chiave propria paga lui');
    // Servito solo da fornitori esclusi: non parte nemmeno per il testo; con host misti il testo parte, la voce no.
    host = { ok: false, reason: 'excluded', excluded: ['DeepInfra'] };
    const esclusi = await Parte.verdetto(kimi, { action: A.FILO_CHAT, eff });
    assert.equal(Parte.frase(esclusi, 'kimi', A.FILO_CHAT), 'Con «kimi» questa funzione non parte: lo serve solo DeepInfra, che Filo esclude.');
    host = { ok: false, reason: 'mixed', excluded: ['DeepInfra'] };
    assert.equal((await Parte.verdetto(kimi, { action: A.FILO_CHAT, eff })).ok, true);
    assert.deepEqual(await Parte.verdetto(kimi, { action: A.TTS, eff }), { ok: false, motivo: 'host', reason: 'mixed', excluded: ['DeepInfra'] });
    // Chi lo serve non si è saputo: si avvisa, ma chi respinge una scelta lo lascia passare.
    host = { ok: false, reason: 'unknown', excluded: [] };
    assert.equal((await Parte.verdetto(kimi, { action: A.TTS, eff })).incerto, true);
    // L'avviso della griglia chiede chi lo serve solo per voce e dettatura.
    host = { ok: false, reason: 'excluded', excluded: ['DeepInfra'] };
    assert.equal((await Parte.verdetto(kimi, { action: A.FILO_CHAT, eff, hostSempre: false })).ok, true);
    // Coi crediti di Filo un modello che la politica non paga non parte; senza nessuna chiave pagherebbe Filo.
    host = { ok: true };
    globalThis.SN_WALLET_MAIN = { keySourceOf: async () => 'personal' };
    assert.equal((await Parte.verdetto(gpt, { action: A.FILO_CHAT, eff })).motivo, 'crediti');
    assert.equal((await Parte.verdetto(gpt, { action: A.FILO_CHAT, eff: {} })).motivo, 'crediti');
    assert.equal((await Parte.verdetto(gpt, { action: A.FILO_CHAT, eff, filoPays: false })).ok, true, 'la chiave propria scritta nella pagina');
  } finally {
    globalThis.SN_WALLET_MAIN = orig.wm; globalThis.SN_MODEL_GATE = orig.gate;
  }
});
