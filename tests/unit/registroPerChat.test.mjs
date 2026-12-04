// #1602 e #1637.2 — il modello di una funzione detto e cambiato a parole: i nomi con cui la si dice (anche una famiglia),
// dove va la scelta coi Modelli predefiniti, la lettura delle impostazioni senza sorgente di codice e il registro dei
// modelli per la chat (src/shared/registroPerChat.js). Senza il lavoro: «deck builder» non trova niente, la riga del
// modello è una funzione stampata, e il registro per la chat non c'è.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const m of ['politicaModelli', 'constants', 'i18n', 'modelUsage', 'modelChainEditor', 'modelCaps', 'contenutoEsterno', 'storage',
  'themeTokens', 'tabColor', 'preferences', 'cambi', 'vociImpostazioni', 'stimaCosto', 'registroPerChat']) {
  require(join(ROOT, 'src', 'shared', `${m}.js`));
}
const P = globalThis.SN_PREF;
const V = globalThis.SN_VOCI_IMPOSTAZIONI;
const U = globalThis.SN_MODEL_USAGE;
const R = globalThis.SN_REGISTRO_PER_CHAT;
const S = globalThis.SN_STIMA_COSTO;
const { ACTIONS: A } = globalThis.SN_CONST;

const azioniDi = (raw) => {
  const f = P.funzioneDetta(raw);
  return f.f ? [f.f.action] : (f.famiglia ? f.famiglia.funzioni.map((x) => x.action) : []);
};

test('#1602: le funzioni si dicono coi nomi delle persone, in italiano e in inglese; una famiglia le prende tutte', () => {
  const mazzi = [A.DECKS_CHAT, A.DECKS_OPINION, A.DECKS_AUTOTAG, A.DECKS_SEARCH_FILTER];
  for (const detto of ['deck builder', 'il deck builder', 'mazzi', 'i mazzi', 'Deck Builder', 'decks']) assert.deepEqual(azioniDi(detto), mazzi, detto);
  for (const detto of ['correttore', 'il correttore', 'spell checker']) assert.deepEqual(azioniDi(detto), [A.SPELLCHECK_SEMANTIC, A.SPELLCHECK_CONTEXT], detto);
  for (const detto of ['dettatura', 'la dettatura', 'dictation']) assert.deepEqual(azioniDi(detto), [A.TRANSCRIBE_AUDIO], detto);
  for (const detto of ['voce', 'lettura ad alta voce', 'read aloud', 'text to speech']) assert.deepEqual(azioniDi(detto), [A.TTS], detto);
  for (const detto of ['chat', 'la chat']) assert.deepEqual(azioniDi(detto), [A.FILO_CHAT], detto);
  // Il nome di Opzioni → Modelli vale ancora, e sceglie la funzione sola anche dentro una famiglia.
  assert.deepEqual(azioniDi('Mazzi — parere su una carta'), [A.DECKS_OPINION]);
  assert.equal(P.funzioneDetta('calcolatrice').nessuna, true);
  // Dentro una ricerca della chat («leggi» con «modelli»), la funzione nominata nella frase.
  const nel = (t) => { const f = P.funzioneNelTesto(t); return f ? (f.f ? [f.f.action] : f.famiglia.funzioni.map((x) => x.action)) : null; };
  assert.deepEqual(nel('modelli più veloci per la dettatura'), [A.TRANSCRIBE_AUDIO]);
  assert.deepEqual(nel('il modello del deck builder'), mazzi);
  assert.deepEqual(nel('modello della chat con filo'), [A.FILO_CHAT]);
  assert.equal(nel('modelli più veloci'), null);
});

test('#1602: «cambia il modello del deck builder con haiku» scrive tutte le funzioni della famiglia, dove vanno', () => {
  const conPredefiniti = P.buildPreferencePartial('modello_funzione', 'deck builder: haiku', { attuali: { useDefaultModels: true } });
  assert.deepEqual(conPredefiniti.partial, { modelliScelti: {
    [A.DECKS_CHAT]: 'haiku', [A.DECKS_OPINION]: 'haiku', [A.DECKS_AUTOTAG]: 'haiku', [A.DECKS_SEARCH_FILTER]: 'haiku',
  } });
  assert.equal(conPredefiniti.costo, 2, 'cambiare il modello chiede conferma');
  assert.deepEqual(conPredefiniti.modelloFunzione.actions.length, 4);
  assert.match(conPredefiniti.label, /^Modello per «Mazzi: chat di ricerca carte, parere su una carta, etichette automatiche, filtro dei risultati di ricerca» → haiku$/);
  const senza = P.buildPreferencePartial('modello_funzione', 'correttore: deepseek, gemma', { attuali: { useDefaultModels: false } });
  assert.deepEqual(senza.partial, { models: { [A.SPELLCHECK_SEMANTIC]: 'deepseek, gemma', [A.SPELLCHECK_CONTEXT]: 'deepseek, gemma' } });
  // La regola del posto è una sola: la usa anche l'avviso dei crediti.
  assert.equal(P.doveModelloScelto({}), 'modelliScelti');
  assert.equal(P.doveModelloScelto({ useDefaultModels: false }), 'models');
});

test('#1602: «di serie» e «come prima» rimettono il modello dei Modelli predefiniti', () => {
  for (const detto of ['dettatura: di serie', 'dettatura: come prima', 'dettatura: quello predefinito', 'dettatura → default']) {
    const b = P.buildPreferencePartial('modello_funzione', detto, { attuali: { useDefaultModels: true } });
    assert.equal(b.modelloFunzione.diSerie, true, detto);
    assert.deepEqual(b.partial, { modelliScelti: { [A.TRANSCRIBE_AUDIO]: '' } }, detto);
    assert.match(b.label, /→ quello predefinito$/);
  }
});

test('#1602: «di serie» coi tuoi modelli rimette la catena dei predefiniti, coi tuoi nomi dove c\'è lo stesso modello', () => {
  const CM = require(join(ROOT, 'src', 'main', 'services', 'costoModelli.js'));
  const d = {
    models: { [A.TRANSCRIBE_AUDIO]: 'claude, deepseek' },
    modelRegistry: { claude: { model: 'anthropic/claude-haiku-4.5' }, deepseek: { model: 'deepseek/deepseek-v4-pro' } },
  };
  const miei = { useDefaultModels: false, modelRegistry: { claude: { model: 'anthropic/claude-haiku-4.5' } } };
  assert.equal(CM.catenaDiSerie(A.TRANSCRIBE_AUDIO, miei, d), 'claude, deepseek/deepseek-v4-pro');
  const built = P.buildPreferencePartial('modello_funzione', 'dettatura: di serie', { attuali: miei });
  assert.deepEqual(CM.pezzoDelCambio(built, miei, d), { models: { [A.TRANSCRIBE_AUDIO]: 'claude, deepseek/deepseek-v4-pro' } });
  // Coi predefiniti accesi «di serie» toglie la scelta fatta sopra di loro.
  const conPredefiniti = P.buildPreferencePartial('modello_funzione', 'dettatura: di serie', { attuali: {} });
  assert.deepEqual(CM.pezzoDelCambio(conPredefiniti, {}, d), { modelliScelti: { [A.TRANSCRIBE_AUDIO]: '' } });
  assert.equal(CM.catenaDiSerie(A.TTS, miei, d), '', 'i predefiniti non ne hanno una: niente catena inventata');
});

test('#1637.2: la lettura delle impostazioni non stampa codice, e il modello delle funzioni si trova coi nomi delle persone', () => {
  const { righe } = V.righePerModello({}, {});
  const testo = righe.join('\n');
  assert.ok(!testo.includes('=>') && !testo.includes('${'), 'nelle righe c\'è del codice');
  // Una riga per funzione la scrive il main (modelliFunzioni); qui conta che «deck builder» e «dettatura» la trovino.
  const modelliFunzioni = ['Mazzi — chat di ricerca carte: claude (predefinito)', 'Dettatura (trascrizione audio dal microfono): whisper (predefinito)'];
  for (const cerca of ['deck builder', 'la dettatura', 'il correttore', 'voce']) {
    const r = V.righePerModello({}, { cerca, altrove: { modelliFunzioni } });
    assert.ok(r.righe.some((x) => x.includes('Mazzi — chat di ricerca carte: claude')), `${cerca}: ${r.righe.join('\n')}`);
  }
});

const REGISTRO = {
  haiku: { label: 'Claude Haiku 5.5', provider: 'openrouter', model: 'anthropic/claude-haiku-5.5', reasoning: 'off' },
  deepseek: { label: 'DeepSeek V4 Pro', provider: 'openrouter', model: 'deepseek/deepseek-v4-pro', weights: 'open', reasoning: 'high' },
  gpt: { label: 'GPT 5', provider: 'openrouter', model: 'openai/gpt-5' },
  kokoro: { label: 'Kokoro', provider: 'openrouter', model: 'hexgrad/kokoro-82m', weights: 'open', inputs: ['text'], outputs: ['audio'] },
};
test('#1602: chi serve un modello e quanto ragiona, con le regole della politica sui modelli', () => {
  assert.equal(R.fornitore(REGISTRO.haiku), 'Anthropic, il produttore');
  assert.equal(R.fornitore(REGISTRO.deepseek), 'host indipendenti ammessi da Filo');
  // Un modello chiuso di un produttore escluso non lo servono host ammessi: lo dice, e con la chiave propria che lo
  // ammette dice da chi passa.
  assert.equal(R.fornitore(REGISTRO.gpt), 'solo il suo produttore, che Filo esclude');
  assert.match(R.fornitore(REGISTRO.gpt, { ownKeyAllProviders: true }), /ammesso con la tua chiave/);
  assert.equal(R.ragionamento(REGISTRO.haiku), 'spento');
  assert.equal(R.ragionamento(REGISTRO.deepseek), 'alto');
  assert.equal(R.ragionamento(REGISTRO.gpt), 'come lo regola il modello');
});
