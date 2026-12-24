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
const C = globalThis.SN_CONST;
const { ACTIONS: A } = C;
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
  assert.equal(v.breve, 'solo con la tua chiave');
  assert.match(v.testo, /Con la chiave di Filo questo modello non si usa/);
  assert.match(v.testo, /chiave OpenRouter/);
  assert.ok(!/crediti per messaggio/.test(v.testo));
  // Un modello che i crediti pagano tiene la sua cifra.
  assert.match(S.valuta(A.FILO_CHAT, 'deepseek', REG, ctx()).breve, /credit/);
  assert.ok(!/solo con la tua chiave/.test(S.valuta(A.FILO_CHAT, 'deepseek', REG, ctx()).breve));
});

test('con la chiave propria (dollari) gpt-5 ha il suo costo', () => {
  const v = S.valuta(A.FILO_CHAT, 'gpt5', REG, ctx({ modo: 'dollari', creditiPerDollaro: null }));
  assert.equal(v.ok, true);
  assert.equal(v.modo, 'dollari');
});

test('conferma in chat: «usa openai/gpt-5 per la chat» non promette crediti per messaggio, dice che serve una chiave', () => {
  const frase = fraseCosto(A.FILO_CHAT, ['openai/gpt-5'], REG, ctx());
  assert.ok(!/crediti per messaggio/i.test(frase), frase);
  assert.match(frase, /Con la chiave di Filo questo modello non si usa: per usarlo metti una tua chiave OpenRouter/);
  const catena = fraseCosto(A.FILO_CHAT, ['openai/gpt-5', 'deepseek'], REG, ctx());
  assert.match(catena, /^Il primo modello: solo con la tua chiave; il secondo modello: circa [\d.,]+ crediti per messaggio/);
});

// I pesi dichiarati da una riga contano solo se il registro condiviso li conferma, come per la chiamata.
test('il catalogo del router e i pesi confermati dal registro condiviso decidono come per la chiamata', () => {
  assert.equal(S.valuta(A.FILO_CHAT, 'zefiroAperto', REG, ctx()).breve, 'solo con la tua chiave');
  assert.equal(S.valuta(A.FILO_CHAT, 'zefiroAperto', REG, ctx({ pesiCondivisi: { 'acme/zefiro-9b': 'open' } })).ok, true);
  assert.equal(S.valuta(A.FILO_CHAT, 'zefiro', REG, ctx()).breve, 'solo con la tua chiave');
  const conCatalogo = ctx({ catalogoPesi: [{ id: 'acme/zefiro-9b', hugging_face_id: 'acme/zefiro-9b' }] });
  assert.equal(S.valuta(A.FILO_CHAT, 'zefiro', REG, conCatalogo).ok, true);
});

// #1694.1 — Un giudizio solo: la cifra accanto al modello (stima nella pagina, contesto del main) e l'avviso sotto la
// catena (verdetto del main) dicono la stessa cosa su ogni riga, per chiunque paghi e anche nei Modelli predefiniti.
test('#1694.1 — i pesi confermati dal registro condiviso: una regola sola per la chiamata e per la cifra', () => {
  const condiviso = { libeccio: { provider: 'openrouter', model: 'Acme/Libeccio-7B:free', weights: 'open' } };
  const dichiarati = C.pesiDelCondiviso(condiviso);
  assert.deepEqual(dichiarati, { 'acme/libeccio-7b': 'open' });
  assert.equal(C.pesiConfermati({ model: 'acme/libeccio-7b', weights: 'open' }, dichiarati), 'open');
  assert.equal(C.pesiConfermati({ model: 'acme/libeccio-7b', weights: 'proprietary' }, dichiarati), undefined);
  assert.equal(C.pesiConfermati({ model: 'acme/maestrale-7b', weights: 'open' }, dichiarati), undefined);
  assert.equal(C.pesiConfermati({ model: 'acme/libeccio-7b' }, dichiarati), undefined);
  const letto = C.registroConPesiCondivisi({
    a: { model: 'acme/libeccio-7b', weights: 'open' }, b: { model: 'acme/maestrale-7b', weights: 'open' },
  }, condiviso);
  assert.equal(letto.a.weights, 'open');
  assert.equal('weights' in letto.b, false);
});

test('#1694.1 — la cifra accanto al modello e l\'avviso sotto la catena giudicano i crediti allo stesso modo', async () => {
  const { contesto } = require(join(ROOT, 'src', 'main', 'services', 'costoModelli.js'));
  const Parte = require(join(ROOT, 'src', 'main', 'services', 'modelloParte.js'));
  const condiviso = { libeccio: { provider: 'openrouter', model: 'acme/libeccio-7b', weights: 'open' } };
  const personale = {
    gpt5: REG.gpt5,
    deepseek: REG.deepseek,
    confermato: { provider: 'openrouter', model: 'acme/libeccio-7b', weights: 'open' },
    dichiaratoDaSolo: { provider: 'openrouter', model: 'acme/maestrale-7b', weights: 'open' },
  };
  const letto = C.registroConPesiCondivisi(personale, condiviso);
  const orig = { storage: globalThis.SN_STORAGE, wm: globalThis.SN_WALLET_MAIN, fetch: global.fetch };
  const eff = { apiKeys: { openrouter: 'k' } };
  globalThis.SN_STORAGE = { getSettings: async () => eff };
  global.fetch = async () => ({ ok: true, status: 200, async json() { return { data: CATALOGO }; } });
  const Defaults = { get: () => ({ modelRegistry: condiviso, models: {} }), getSubito: async () => {} };
  const casi = [
    { fonte: 'own', predefiniti: false, nonPagati: [] },
    { fonte: 'personal', predefiniti: false, nonPagati: ['gpt5', 'dichiaratoDaSolo'] },
    { fonte: 'factory', predefiniti: false, nonPagati: ['gpt5', 'dichiaratoDaSolo'] },
    // Nei Modelli predefiniti si sceglie per chi paga coi crediti, anche se l'owner ha la sua chiave.
    { fonte: 'own', predefiniti: true, nonPagati: ['gpt5', 'dichiaratoDaSolo'] },
  ];
  try {
    for (const caso of casi) {
      globalThis.SN_WALLET_MAIN = { keySourceOf: async () => caso.fonte };
      const ctx = await contesto({ Defaults, perPredefiniti: caso.predefiniti });
      const filoPays = caso.predefiniti ? await Parte.pagaFiloPer(eff, { predefiniti: true }) : undefined;
      const cifra = [];
      const avviso = [];
      for (const nick of Object.keys(personale)) {
        if (S.valuta(A.FILO_CHAT, nick, personale, ctx).motivo === 'crediti') cifra.push(nick);
        const voce = { provider: 'openrouter', model: personale[nick].model, weights: C.pesiDichiaratiPer(letto[nick], personale[nick].model) || undefined };
        const v = await Parte.verdetto(voce, { action: A.FILO_CHAT, eff, filoPays, pesi: false, hostSempre: false });
        if (v.motivo === 'crediti') avviso.push(nick);
      }
      assert.deepEqual(cifra, caso.nonPagati, `cifra, ${caso.fonte}${caso.predefiniti ? ' nei predefiniti' : ''}`);
      assert.deepEqual(avviso, cifra, `avviso e cifra, ${caso.fonte}${caso.predefiniti ? ' nei predefiniti' : ''}`);
      assert.equal(ctx.modo, caso.nonPagati.length ? 'crediti' : 'dollari');
    }
  } finally {
    globalThis.SN_STORAGE = orig.storage; globalThis.SN_WALLET_MAIN = orig.wm; global.fetch = orig.fetch;
  }
});

test('«Apri Uso di Filo» al passaggio del mouse non dice «togli la chiave» a chi non ce l\'ha', () => {
  for (const x of [{ code: 'NO_ALLOWED_HOST', reason: 'crediti' }, { keyRefused: true }]) {
    const p = CE.rimedioPagina(x);
    assert.equal(p.label, 'Apri Uso di Filo');
    assert.ok(!/togli/i.test(p.title), p.title);
    assert.match(p.title, /Metti/);
  }
});
