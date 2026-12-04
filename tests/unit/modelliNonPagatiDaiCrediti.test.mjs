// #830.3: senza chiave propria, un modello che i crediti di Filo non pagano non mostra un costo in crediti: dove si
// sceglie (Opzioni, tendina, conferma in chat) dice che coi crediti non si usa e che serve una chiave. Il tasto
// «Apri Crediti» dice qualcosa di vero anche a chi una chiave non ce l'ha.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const m of ['constants', 'i18n', 'chatErrors', 'stimaCosto']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const S = globalThis.SN_STIMA_COSTO;
const CE = globalThis.SN_CHAT_ERRORS;
const { ACTIONS: A } = globalThis.SN_CONST;
const { fraseCosto } = require(join(ROOT, 'src', 'main', 'services', 'costoModelli.js'));

const CATALOGO = [
  { id: 'openai/gpt-5', pricing: { prompt: '0.00000125', completion: '0.00001' } },
  { id: 'deepseek/deepseek-v4-pro', pricing: { prompt: '0.0000004', completion: '0.0000008' } },
  { id: 'acme/zefiro-9b', pricing: { prompt: '0.0000001', completion: '0.0000002' } },
];
const REG = {
  gpt5: { provider: 'openrouter', model: 'openai/gpt-5' },
  deepseek: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro' },
  zefiro: { provider: 'openrouter', model: 'acme/zefiro-9b' },
  zefiroAperto: { provider: 'openrouter', model: 'acme/zefiro-9b', weights: 'open' },
};
const ctx = (extra = {}) => ({
  modo: 'crediti', creditiPerDollaro: 100, listino: S.listinoDaCatalogo(CATALOGO), registro: {}, saldo: 4300, soglia: 5,
  predefiniti: { [A.FILO_CHAT]: REG.deepseek }, ...extra,
});

test('Opzioni: coi crediti e senza chiave, accanto a gpt-5 niente «≈ N crediti» ma «non coi crediti»', () => {
  const v = S.valuta(A.FILO_CHAT, 'gpt5', REG, ctx());
  assert.equal(v.ok, false);
  assert.equal(v.breve, 'non coi crediti');
  assert.match(v.testo, /Coi crediti di Filo questo modello non si usa/);
  assert.match(v.testo, /chiave OpenRouter/);
  assert.ok(!/crediti per messaggio/.test(v.testo));
  // Un modello che i crediti pagano tiene la sua cifra.
  assert.match(S.valuta(A.FILO_CHAT, 'deepseek', REG, ctx()).breve, /credit/);
  assert.ok(!/non coi crediti/.test(S.valuta(A.FILO_CHAT, 'deepseek', REG, ctx()).breve));
});

test('con la chiave propria (dollari) gpt-5 ha il suo costo', () => {
  const v = S.valuta(A.FILO_CHAT, 'gpt5', REG, ctx({ modo: 'dollari', creditiPerDollaro: null }));
  assert.equal(v.ok, true);
  assert.equal(v.modo, 'dollari');
});

test('conferma in chat: «usa openai/gpt-5 per la chat» non promette crediti per messaggio, dice che serve una chiave', () => {
  const frase = fraseCosto(A.FILO_CHAT, ['openai/gpt-5'], REG, ctx());
  assert.ok(!/crediti per messaggio/i.test(frase), frase);
  assert.match(frase, /Coi crediti di Filo questo modello non si usa: per usarlo metti una tua chiave OpenRouter/);
  const catena = fraseCosto(A.FILO_CHAT, ['openai/gpt-5', 'deepseek'], REG, ctx());
  assert.match(catena, /^Il primo modello: non coi crediti; il secondo modello: circa [\d.,]+ crediti per messaggio/);
});

// I pesi dichiarati da una riga contano solo se il registro condiviso li conferma, come per la chiamata.
test('il catalogo del router e i pesi confermati dal registro condiviso decidono come per la chiamata', () => {
  assert.equal(S.valuta(A.FILO_CHAT, 'zefiroAperto', REG, ctx()).breve, 'non coi crediti');
  assert.equal(S.valuta(A.FILO_CHAT, 'zefiroAperto', REG, ctx({ pesiCondivisi: { 'acme/zefiro-9b': 'open' } })).ok, true);
  assert.equal(S.valuta(A.FILO_CHAT, 'zefiro', REG, ctx()).breve, 'non coi crediti');
  const conCatalogo = ctx({ catalogoPesi: [{ id: 'acme/zefiro-9b', hugging_face_id: 'acme/zefiro-9b' }] });
  assert.equal(S.valuta(A.FILO_CHAT, 'zefiro', REG, conCatalogo).ok, true);
});

test('«Apri Crediti» al passaggio del mouse non dice «togli la chiave» a chi non ce l\'ha', () => {
  for (const x of [{ code: 'NO_ALLOWED_HOST', reason: 'crediti' }, { keyRefused: true }]) {
    const p = CE.rimedioPagina(x);
    assert.equal(p.label, 'Apri Crediti');
    assert.ok(!/togli/i.test(p.title), p.title);
    assert.match(p.title, /Metti/);
  }
});
