// #1381 — la Chat pura: cosa vede ogni modello (src/shared/chatPura.js) e il giro del main che salva le risposte
// (src/main/services/chatPura.js), con lo storage e il modello finti. Senza Electron.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'chatErrors.js'));
require(join(ROOT, 'src', 'shared', 'chatPura.js'));

const L = globalThis.SN_CHAT_PURA;
const A = { ref: 'deepseek', nome: 'DeepSeek' };
const B = { ref: 'openai/gpt-oss-120b', nome: 'GPT OSS' };

function conDueTurni() {
  let c = L.nuova({ id: 'c1', modelli: [A, B], ora: 1 });
  let r = L.aggiungiTurno(c, { id: 't1', domanda: 'Che cos\'è il tempo?', ora: 2 });
  c = r.conv;
  c = L.scriviRisposta(c, 't1', A.ref, { stato: 'ok', testo: 'Per A è una misura.' }, 3).conv;
  c = L.scriviRisposta(c, 't1', B.ref, { stato: 'ok', testo: 'Per B è un\'illusione.' }, 3).conv;
  r = L.aggiungiTurno(c, { id: 't2', domanda: 'E lo spazio?', ora: 4 });
  return r.conv;
}

test('ogni modello vede la conversazione con le SUE risposte, e nessun prompt di sistema', () => {
  const c = conDueTurni();
  assert.deepEqual(L.messaggiPer(c, 't2', A.ref), [
    { role: 'user', content: 'Che cos\'è il tempo?' },
    { role: 'assistant', content: 'Per A è una misura.' },
    { role: 'user', content: 'E lo spazio?' },
  ]);
  const perB = L.messaggiPer(c, 't2', B.ref);
  assert.equal(perB[1].content, 'Per B è un\'illusione.');
  assert.ok(perB.every((m) => m.role !== 'system'));
  assert.ok(!JSON.stringify(perB).includes('Per A'), 'B non legge la risposta di A');
});

test('un turno tolto dal contesto non arriva a nessun modello, e rimesso torna', () => {
  let c = conDueTurni();
  c = L.applica(c, { op: 'contesto', turno: 't1', dentro: false }, 5).conv;
  assert.deepEqual(L.messaggiPer(c, 't2', A.ref), [{ role: 'user', content: 'E lo spazio?' }]);
  c = L.applica(c, { op: 'contesto', turno: 't1', dentro: true }, 6).conv;
  assert.equal(L.messaggiPer(c, 't2', A.ref).length, 3);
});

test('un modello aggiunto dopo non riceve come sue le risposte degli altri; uno fallito non lascia il suo errore', () => {
  let c = conDueTurni();
  const C3 = { ref: 'gemma', nome: 'Gemma' };
  c = L.applica(c, { op: 'modelli', modelli: [A, B, C3] }, 5).conv;
  assert.deepEqual(L.messaggiPer(c, 't2', C3.ref), [{ role: 'user', content: 'E lo spazio?' }]);
  c = L.scriviRisposta(c, 't1', A.ref, { stato: 'errore', testo: '', errore: 'crediti finiti' }, 6).conv;
  assert.equal(L.messaggiPer(c, 't2', A.ref).length, 1);
});

test('i rifiuti dicono il numero; il titolo, i modelli e l\'eliminazione si cambiano e si annullano', () => {
  const c = L.nuova({ id: 'c', modelli: [], ora: 1 });
  assert.equal(L.aggiungiTurno(c, { id: 't', domanda: 'ciao', ora: 2 }).errore, 'nessun_modello');
  const c2 = L.applica(c, { op: 'modelli', modelli: [A] }, 2).conv;
  assert.equal(L.aggiungiTurno(c2, { id: 't', domanda: '   ', ora: 2 }).errore, 'vuota');
  const lunga = L.aggiungiTurno(c2, { id: 't', domanda: 'x'.repeat(L.MAX_DOMANDA + 1), ora: 2 });
  assert.deepEqual([lunga.errore, lunga.max, lunga.lunghezza], ['domanda_lunga', L.MAX_DOMANDA, L.MAX_DOMANDA + 1]);
  const troppi = Array.from({ length: L.MAX_MODELLI + 1 }, (_, i) => ({ ref: `m${i}`, nome: `M${i}` }));
  assert.deepEqual(L.applica(c2, { op: 'modelli', modelli: troppi }, 3), { ok: false, errore: 'troppi_modelli', max: L.MAX_MODELLI });
  const doppio = L.applica(c2, { op: 'modelli', modelli: [A, A, { ref: '' }] }, 3).conv;
  assert.deepEqual(doppio.modelli, [A]);
  assert.equal(L.applica(c2, { op: 'rinomina', titolo: '  Spazio   e tempo ' }, 4).conv.titolo, 'Spazio e tempo');
  const via = L.applica(c2, { op: 'elimina' }, 5).conv;
  assert.equal(via.eliminata, 5);
  assert.equal(L.aggiungiTurno(via, { id: 't', domanda: 'ciao', ora: 6 }).errore, 'eliminata');
  assert.equal(L.applica(via, { op: 'ripristina' }, 6).conv.eliminata, null);
  assert.equal(L.applica(c2, { op: 'scrivi la risposta di un modello' }, 6).errore, 'operazione');
});

test('una risposta rimasta in attesa senza nessuno che la scriva si legge interrotta', () => {
  const c = L.aggiungiTurno(L.nuova({ id: 'c', modelli: [A, B], ora: 1 }), { id: 't', domanda: 'ciao', ora: 2 }).conv;
  const letta = L.perLettura(c, (id, turno, ref) => ref === A.ref);
  assert.equal(letta.turni[0].risposte[A.ref].stato, 'attesa');
  assert.equal(letta.turni[0].risposte[B.ref].stato, 'interrotta');
});

test('il modello scelto: una voce del registro com\'è, un indirizzo del catalogo in una voce di passaggio, altro no', () => {
  const reg = { deepseek: { provider: 'openrouter', model: 'deepseek/deepseek-v3' } };
  assert.deepEqual(L.registroCon('deepseek', reg), { ref: 'deepseek', registro: reg });
  const cat = L.registroCon('openai/gpt-oss-120b', reg);
  assert.equal(cat.ref, L.NOME_DI_PASSAGGIO);
  assert.deepEqual(cat.registro[L.NOME_DI_PASSAGGIO], { label: 'openai/gpt-oss-120b', provider: 'openrouter', model: 'openai/gpt-oss-120b' });
  assert.equal(reg[L.NOME_DI_PASSAGGIO], undefined, 'il registro vero non cambia');
  for (const no of ['', 'tolto-dal-registro', L.NOME_DI_PASSAGGIO, 'a/b/c', 'http://x/y', 'a b/c']) assert.equal(L.registroCon(no, reg), null, no);
});

// ── Il giro del main ──────────────────────────────────────────────────────

function storageFinto() {
  let dati = {};
  globalThis.chrome = {
    storage: {
      local: {
        async get(k) { await new Promise((r) => setTimeout(r, 1)); return { [k]: dati[k] ? JSON.parse(JSON.stringify(dati[k])) : undefined }; },
        async set(o) { await new Promise((r) => setTimeout(r, 1)); dati = { ...dati, ...JSON.parse(JSON.stringify(o)) }; },
      },
    },
  };
}

function wcFinto() {
  const pezzi = [];
  return { pezzi, isDestroyed: () => false, send: (canale, d) => pezzi.push({ canale, ...d }) };
}

const finito = () => new Promise((r) => setTimeout(r, 30));

// Su Windows un timer da 1 ms ne dura ~15: si aspetta che il magazzino abbia scritto, non un tempo fisso.
async function finoA(cond, entro = 5000) {
  const scade = Date.now() + entro;
  while (!(await cond())) {
    if (Date.now() > scade) throw new Error('attesa scaduta');
    await new Promise((r) => setTimeout(r, 5));
  }
}
const salvate = (S, id) => async () => Object.values((await S.leggi(id)).turni[0].risposte).every((x) => x.stato === 'ok');

test('una domanda parte verso ogni modello col suo modello scelto; le risposte arrivano a pezzi e si salvano', async () => {
  storageFinto();
  const S = require(join(ROOT, 'src', 'main', 'services', 'chatPura.js'));
  const annunci = [];
  S.quandoCambia((id) => annunci.push(id));
  const chiamate = [];
  const handleAIRequest = async (o) => {
    chiamate.push({ action: o.action, modelloScelto: o.modelloScelto, messages: o.messages || o.payload.messages });
    o.onText({ delta: `Risposta di ${o.modelloScelto}` });
    return { text: `Risposta di ${o.modelloScelto}`, model: `vero/${o.modelloScelto}`, servedBy: 'Host', finishReason: 'stop' };
  };
  const conv = await S.crea({ modelli: [A, B] });
  const wc = wcFinto();
  const r = await S.chiedi({ id: conv.id, domanda: 'Che cos\'è il tempo?', wc, handleAIRequest });
  assert.equal(r.ok, true);
  await finoA(salvate(S, conv.id));
  assert.deepEqual(chiamate.map((c) => c.modelloScelto).sort(), [A.ref, B.ref].sort());
  assert.ok(chiamate.every((c) => c.action === globalThis.SN_CONST.ACTIONS.CHAT_PURA));
  assert.ok(chiamate.every((c) => c.messages.length === 1 && c.messages[0].role === 'user'));
  const letta = await S.leggi(conv.id);
  const rb = letta.turni[0].risposte[B.ref];
  assert.deepEqual(rb, { stato: 'ok', testo: `Risposta di ${B.ref}`, at: rb.at, nato: rb.nato, tentativo: rb.tentativo, servitoDa: 'Host', modello: `vero/${B.ref}` });
  assert.ok(wc.pezzi.some((p) => p.canale === 'filo:answer' && p.reqId === `${conv.id}|${r.turno}|${A.ref}` && p.delta === `Risposta di ${A.ref}`));
  assert.ok(annunci.includes(conv.id));

  // Un'altra conversazione non vede la prima.
  const altra = await S.crea({ modelli: [A] });
  chiamate.length = 0;
  await S.chiedi({ id: altra.id, domanda: 'E lo spazio?', wc, handleAIRequest });
  await finoA(salvate(S, altra.id));
  assert.deepEqual(chiamate[0].messages, [{ role: 'user', content: 'E lo spazio?' }]);
});

test('Ferma tiene quello che il modello aveva scritto; un errore resta con la sua frase e si riprova', async () => {
  storageFinto();
  const S = require(join(ROOT, 'src', 'main', 'services', 'chatPura.js'));
  let rispondi;
  const lento = (o) => new Promise((resolve, reject) => {
    o.onText({ delta: 'Metà ' });
    o.signal.addEventListener('abort', () => reject(Object.assign(new Error('fermata'), { name: 'AbortError' })));
    rispondi = resolve;
  });
  const conv = await S.crea({ modelli: [A] });
  const r = await S.chiedi({ id: conv.id, domanda: 'Lungo', wc: wcFinto(), handleAIRequest: lento });
  assert.equal((await S.leggi(conv.id)).turni[0].risposte[A.ref].stato, 'attesa');
  assert.equal(S.ferma(conv.id), 1);
  await finito();
  const ferma = (await S.leggi(conv.id)).turni[0].risposte[A.ref];
  assert.deepEqual([ferma.stato, ferma.testo], ['fermata', 'Metà ']);
  assert.ok(typeof rispondi === 'function');

  const rotto = async () => { throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }); };
  await S.riprova({ id: conv.id, turno: r.turno, ref: A.ref, wc: wcFinto(), handleAIRequest: rotto });
  await finito();
  const errore = (await S.leggi(conv.id)).turni[0].risposte[A.ref];
  assert.equal(errore.stato, 'errore');
  assert.match(errore.errore, /rete/);
  assert.doesNotMatch(errore.errore, /socket/);

  const buono = async (o) => ({ text: 'Adesso sì', model: 'x', finishReason: 'stop', messages: o.payload.messages });
  await S.riprova({ id: conv.id, turno: r.turno, ref: A.ref, wc: wcFinto(), handleAIRequest: buono });
  await finito();
  assert.equal((await S.leggi(conv.id)).turni[0].risposte[A.ref].testo, 'Adesso sì');
});

test('il catalogo della scelta è il listino delle stime di costo: una lettura sola, coi soli modelli di testo', async () => {
  require(join(ROOT, 'src', 'shared', 'stimaCosto.js'));
  const prima = globalThis.fetch;
  const chieste = [];
  globalThis.fetch = async (url) => {
    chieste.push(String(url));
    const testo = String(url).endsWith('/models');
    const data = testo
      ? [{ id: 'qwen/qwen3-nuovo', name: 'Qwen3 Nuovo', created: 5, pricing: { prompt: '0.0000002', completion: '0.0000008' }, architecture: { output_modalities: ['text'] } }]
      : [{ id: 'hexgrad/voce', name: 'Voce', architecture: { output_modalities: ['audio'] } }];
    return { ok: true, json: async () => ({ data }) };
  };
  try {
    const S = require(join(ROOT, 'src', 'main', 'services', 'chatPura.js'));
    const uno = await S.leggiCatalogo();
    const due = await S.leggiCatalogo();
    assert.deepEqual(uno.map((m) => m.id), ['qwen/qwen3-nuovo']);
    assert.equal(uno[0].pricing.prompt, '0.0000002');
    assert.deepEqual(due, uno);
    assert.equal(chieste.filter((u) => u.endsWith('/models')).length, 1, 'il catalogo si legge una volta, poi vale quello in memoria');
  } finally {
    globalThis.fetch = prima;
  }
});

test('eliminare tiene la conversazione fra le eliminate; per sempre solo una già eliminata', async () => {
  storageFinto();
  const S = require(join(ROOT, 'src', 'main', 'services', 'chatPura.js'));
  const conv = await S.crea({ modelli: [A] });
  assert.equal((await S.eliminaPerSempre(conv.id)).errore, 'non_eliminata');
  await S.modifica(conv.id, { op: 'elimina' });
  assert.ok((await S.elenco()).find((x) => x.id === conv.id).eliminata);
  await S.modifica(conv.id, { op: 'ripristina' });
  assert.equal((await S.elenco()).find((x) => x.id === conv.id).eliminata, null);
  await S.modifica(conv.id, { op: 'elimina' });
  assert.equal((await S.eliminaPerSempre(conv.id)).ok, true);
  assert.equal(await S.leggi(conv.id), null);
});
