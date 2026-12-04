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
    assert.match(b.label, /come nei Modelli predefiniti/);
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

test('#1637.2: la lettura delle impostazioni dice il modello di ogni funzione, mai il codice di una funzione', () => {
  const funzioni = U.userActions();
  const modelli = Object.fromEntries(funzioni.map((a, i) => [a, i % 2 ? 'haiku, deepseek' : 'gemma']));
  const { righe } = V.righePerModello({}, { modelli: { modelli, scelti: { [A.DECKS_CHAT]: 'haiku, deepseek' }, predefiniti: true } });
  const testo = righe.join('\n');
  assert.ok(!testo.includes('=>') && !testo.includes('${'), 'nelle righe c\'è del codice');
  const nomeDi = (a) => U.ENTRIES.find((e) => e.ref === a).label;
  for (const a of funzioni) {
    const nome = nomeDi(a);
    const riga = righe.filter((r) => r.startsWith(`- modello per «${nome}»:`));
    assert.equal(riga.length, 1, `${a}: ${riga.length} righe`);
    assert.match(riga[0], new RegExp(`: ${modelli[a].split(',')[0]}`), riga[0]);
  }
  assert.ok(testo.includes('- modello per «Mazzi — ricerca carte in chat»: haiku, ripiego deepseek (scelto da te sopra i Modelli predefiniti) [chiave modello_funzione'), testo);
  // Si trova anche col nome che usa l'utente.
  const cercata = V.righePerModello({}, { cerca: 'modello della dettatura', modelli: { modelli, scelti: {}, predefiniti: false } });
  assert.ok(cercata.righe.some((r) => r.includes('«Dettatura dal microfono»')), cercata.righe.join('\n'));
  // Col Deck builder in pausa le sue funzioni non si nominano (#1592).
  const chiusi = V.righePerModello({}, { modelli: { modelli, scelti: {}, predefiniti: false }, aperti: { mazzi: false } }).righe.join('\n');
  assert.ok(!/Mazzi/.test(chiusi));
  assert.ok(/Mazzi/.test(V.righePerModello({}, { modelli: { modelli, scelti: {}, predefiniti: false }, aperti: { mazzi: true } }).righe.join('\n')));
});

const REGISTRO = {
  haiku: { label: 'Claude Haiku 5.5', provider: 'openrouter', model: 'anthropic/claude-haiku-5.5', reasoning: 'off' },
  deepseek: { label: 'DeepSeek V4 Pro', provider: 'openrouter', model: 'deepseek/deepseek-v4-pro', weights: 'open', reasoning: 'high' },
  gpt: { label: 'GPT 5', provider: 'openrouter', model: 'openai/gpt-5' },
  kokoro: { label: 'Kokoro', provider: 'openrouter', model: 'hexgrad/kokoro-82m', weights: 'open', inputs: ['text'], outputs: ['audio'] },
};
const LISTINO = S.listinoDaCatalogo([
  { id: 'anthropic/claude-haiku-5.5', pricing: { prompt: '0.000001', completion: '0.000005', input_cache_read: '0.0000001' } },
  { id: 'deepseek/deepseek-v4-pro', pricing: { prompt: '0.0000004', completion: '0.0000008' } },
]);

test('#1602: il registro per la chat dice per ogni modello chi lo serve, il ragionamento, il prezzo e la misura', () => {
  const righe = R.righe({
    registro: REGISTRO, listino: LISTINO, modelli: { [A.FILO_CHAT]: 'deepseek' }, predefiniti: true, crediti: true,
    funzione: { action: A.FILO_CHAT, nome: 'Chat con Filo' }, stime: { haiku: 'circa 20 crediti per messaggio' },
    misure: { haiku: { ttftMs: 640, tokensPerSec: 180 } },
  });
  const testo = righe.join('\n');
  assert.match(righe[0], /^Modello attuale di «Chat con Filo»: deepseek \(dai Modelli predefiniti\)$/);
  const haiku = righe.find((r) => r.startsWith('- haiku:'));
  assert.match(haiku, /Claude Haiku 5\.5 \(anthropic\/claude-haiku-5\.5\)/);
  assert.match(haiku, /servito da: Anthropic, il produttore/);
  assert.match(haiku, /ragionamento: spento/);
  assert.match(haiku, /1\.00 \$ in ingresso, 5\.00 \$ in uscita per milione di token, 0\.10 \$ letti dalla cache/);
  assert.match(haiku, /per «Chat con Filo»: circa 20 crediti per messaggio/);
  assert.match(haiku, /prima parola in 640 ms, 180 token al secondo/);
  const ds = righe.find((r) => r.startsWith('- deepseek:'));
  assert.match(ds, /ragionamento: alto/);
  // Un modello a pesi aperti lo servono host indipendenti: mai il produttore escluso né un host escluso.
  assert.match(ds, /servito da: host indipendenti/);
  for (const escluso of globalThis.SN_POLITICA_MODELLI.DEFAULT_EXCLUDED_PROVIDERS) {
    assert.ok(!new RegExp(`servito da: ${escluso}\\b`, 'i').test(testo), `${escluso} compare come fornitore`);
  }
  // Coi crediti un modello chiuso di un produttore escluso non si usa: non c'è. Una voce sintetica non sa chattare: nemmeno.
  assert.ok(!testo.includes('- gpt:'));
  assert.ok(!testo.includes('- kokoro:'));
  assert.match(testo, /lasciati fuori: 1 non sa fare quello che serve a questa funzione; 1 non si può usare adesso/);
});

test('#1602: con «solo pesi aperti» il registro per la chat non propone modelli chiusi; senza listino lo dice', () => {
  const righe = R.righe({ registro: REGISTRO, openWeightsOnly: true });
  const testo = righe.join('\n');
  assert.ok(!testo.includes('- haiku:') && !testo.includes('- gpt:'));
  assert.ok(testo.includes('- deepseek:'));
  assert.match(testo, /listino di OpenRouter non arrivato/);
  assert.deepEqual(R.righe({ registro: {} }), ['- nessun modello del registro si può usare adesso']);
});
