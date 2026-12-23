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

// ── #1381.1 ───────────────────────────────────────────────────────────────

test('Rifai tiene la risposta di prima: si sceglie quale il modello rilegge, e l\'Annulla la rimette', () => {
  let c = conDueTurni();
  const prima = L.inAttesa(c, 't1', A.ref, 10);
  assert.equal(prima.ok, true);
  c = prima.conv;
  assert.equal(c.turni[0].risposte[A.ref].stato, 'attesa');
  assert.deepEqual(c.turni[0].risposte[A.ref].precedenti.map((p) => p.testo), ['Per A è una misura.']);
  c = L.scriviRisposta(c, 't1', A.ref, { stato: 'ok', testo: 'Per A è un fiume.' }, 11, prima.tentativo).conv;
  assert.deepEqual(L.tentativiDi(c.turni[0].risposte[A.ref]).map((x) => x.testo), ['Per A è una misura.', 'Per A è un fiume.']);
  assert.equal(L.messaggiPer(c, 't2', A.ref)[1].content, 'Per A è un fiume.');
  // Scelto il primo tentativo, è quello che il modello rilegge; l'ordine dei tentativi non cambia.
  const primo = L.tentativiDi(c.turni[0].risposte[A.ref])[0];
  c = L.applica(c, { op: 'tentativo', turno: 't1', modello: A.ref, tentativo: primo.tentativo }, 12).conv;
  assert.equal(L.messaggiPer(c, 't2', A.ref)[1].content, 'Per A è una misura.');
  assert.deepEqual(L.tentativiDi(c.turni[0].risposte[A.ref]).map((x) => x.testo), ['Per A è una misura.', 'Per A è un fiume.']);
  // L'Annulla di un altro Rifai rimette quella mostrata, non la più recente.
  const terzo = L.inAttesa(c, 't1', A.ref, 13);
  const tornata = L.scartaTentativo(terzo.conv, 't1', A.ref, terzo.tentativo, 14).conv.turni[0].risposte[A.ref];
  assert.equal(tornata.testo, 'Per A è una misura.');
  assert.deepEqual(L.tentativiDi(tornata).map((x) => x.testo), ['Per A è una misura.', 'Per A è un fiume.']);

  // L'Annulla di un Rifai ancora in corso: il tentativo nuovo se ne va, e la sua risposta tardiva non si scrive.
  const ancora = L.inAttesa(c, 't1', B.ref, 13);
  c = L.scartaTentativo(ancora.conv, 't1', B.ref, ancora.tentativo, 14).conv;
  assert.equal(c.turni[0].risposte[B.ref].testo, 'Per B è un\'illusione.');
  assert.equal(c.turni[0].risposte[B.ref].precedenti, undefined);
  assert.equal(L.scriviRisposta(c, 't1', B.ref, { stato: 'fermata', testo: '' }, 15, ancora.tentativo).errore, 'tentativo_superato');
  assert.equal(L.applica(ancora.conv, { op: 'tentativo', turno: 't1', modello: B.ref, tentativo: 'x' }, 15).errore, 'in_corso');
});

test('i tentativi hanno un tetto che si dice col numero; un errore senza testo non diventa un tentativo', () => {
  let c = conDueTurni();
  c = L.scriviRisposta(c, 't2', A.ref, { stato: 'errore', testo: '', errore: 'rete' }, 5).conv;
  c = L.inAttesa(c, 't2', A.ref, 6).conv;
  assert.equal(c.turni[1].risposte[A.ref].precedenti, undefined);
  for (let i = 0; i < L.MAX_TENTATIVI; i += 1) {
    const r = L.inAttesa(c, 't1', A.ref, 100 + i * 2);
    if (!r.ok) { assert.deepEqual(r, { ok: false, errore: 'troppi_tentativi', max: L.MAX_TENTATIVI }); return; }
    c = L.scriviRisposta(r.conv, 't1', A.ref, { stato: 'ok', testo: `tentativo ${i}` }, 101 + i * 2, r.tentativo).conv;
  }
  assert.fail('il tetto non è scattato');
});

test('una conversazione trascinata porta le domande nel contesto con le risposte di ogni modello', () => {
  let c = conDueTurni();
  c = L.applica(c, { op: 'rinomina', titolo: 'Tempo' }, 5).conv;
  const r = L.riferimentoDi(c);
  assert.equal(r.titolo, 'Tempo');
  assert.match(r.testo, /Domanda: Che cos'è il tempo\?\nRisposta di DeepSeek: Per A è una misura\.\nRisposta di GPT OSS: Per B è un'illusione\./);
  assert.match(r.testo, /Domanda: E lo spazio\?/);
  c = L.applica(c, { op: 'contesto', turno: 't1', dentro: false }, 6).conv;
  assert.doesNotMatch(L.riferimentoDi(c).testo, /tempo\?/);
  // Una domanda fatta col solo riferimento dà alla conversazione il titolo del riferimento, non il testo per il modello.
  require(join(ROOT, 'src', 'shared', 'riferimentiChat.js'));
  const solo = L.aggiungiTurno(L.nuova({ id: 'c9', modelli: [A], ora: 1 }), { id: 't', domanda: globalThis.SN_RIFERIMENTI_CHAT.inCoda('', [r]), ora: 2 }).conv;
  assert.equal(L.riepilogo(solo).primaDomanda, '«Tempo»');
});

test('una conversazione più lunga del tetto si trascina con le ultime domande intere, e dice quante mancano', () => {
  require(join(ROOT, 'src', 'shared', 'riferimentiChat.js'));
  const Rif = globalThis.SN_RIFERIMENTI_CHAT;
  let c = L.nuova({ id: 'cl', modelli: [A], ora: 1 });
  const n = 6;
  const lunga = Math.ceil(Rif.MAX / 4);
  for (let i = 0; i < n; i += 1) {
    c = L.aggiungiTurno(c, { id: `t${i}`, domanda: `Domanda ${i}`, ora: 2 + i }).conv;
    c = L.scriviRisposta(c, `t${i}`, A.ref, { stato: 'ok', testo: `${'x'.repeat(lunga)} fine ${i}` }, 3 + i).conv;
  }
  const r = L.riferimentoDi(c);
  assert.ok(r.testo.length <= Rif.MAX, `${r.testo.length} oltre ${Rif.MAX}`);
  assert.match(r.testo, /fine 5$/);
  assert.match(r.testo, /^\[Le prime 3 domande di questa conversazione non ci stanno: qui ci sono le ultime 3\.\]/);
  assert.doesNotMatch(r.testo, /Domanda 2\n/);
  assert.equal(Rif.forma(r).testo, r.testo, 'chi lo riceve non lo taglia di nuovo');
  // Una corta resta intera, senza la riga di testa.
  assert.doesNotMatch(L.riferimentoDi(conDueTurni()).testo, /non ci st/);
});

test('una conversazione nuova nasce con la memoria solo se l\'utente gliel\'ha data prima della prima domanda', () => {
  assert.equal(L.nuova({ id: 'm1', modelli: [A], ora: 1 }).memoria, false);
  assert.equal(L.nuova({ id: 'm2', modelli: [A], ora: 1, memoria: true }).memoria, true);
  assert.equal(L.nuova({ id: 'm3', modelli: [A], ora: 1, memoria: 'sì' }).memoria, false);
});

test('la memoria di Filo arriva a un modello solo nella conversazione a cui è stata data', async () => {
  storageFinto();
  const S = require(join(ROOT, 'src', 'main', 'services', 'chatPura.js'));
  const prima = S.leggiMemoria;
  S.leggiMemoria = async () => ({ profilo: 'Si chiama Zorro', preferenze: '' });
  try {
    const chiamate = [];
    const h = async (o) => { chiamate.push(o.payload.messages); return { text: 'ok', finishReason: 'stop' }; };
    const conv = await S.crea({ modelli: [A] });
    await S.chiedi({ id: conv.id, domanda: 'Come mi chiamo?', wc: wcFinto(), handleAIRequest: h });
    await finoA(salvate(S, conv.id));
    assert.ok(!JSON.stringify(chiamate[0]).includes('Zorro'));
    assert.equal((await S.modifica(conv.id, { op: 'memoria', acceso: true })).conversazione.memoria, true);
    assert.equal((await S.elenco()).find((x) => x.id === conv.id).memoria, true);
    await S.chiedi({ id: conv.id, domanda: 'E adesso?', wc: wcFinto(), handleAIRequest: h });
    await finoA(async () => chiamate.length === 2);
    assert.equal(chiamate[1][0].role, 'system');
    assert.match(chiamate[1][0].content, /Zorro/);
    assert.deepEqual(chiamate[1].slice(1).map((m) => m.role), ['user', 'assistant', 'user']);
  } finally {
    S.leggiMemoria = prima;
  }
});

test('Ferma su un modello ferma solo lui; l\'Annulla di un Rifai ferma il nuovo e rimette il vecchio', async () => {
  storageFinto();
  const S = require(join(ROOT, 'src', 'main', 'services', 'chatPura.js'));
  const aperte = {};
  const lento = (o) => new Promise((resolve, reject) => {
    o.onText({ delta: `Metà di ${o.modelloScelto} ` });
    o.signal.addEventListener('abort', () => reject(Object.assign(new Error('fermata'), { name: 'AbortError' })));
    aperte[o.modelloScelto] = () => resolve({ text: `Tutta di ${o.modelloScelto}`, finishReason: 'stop' });
  });
  const conv = await S.crea({ modelli: [A, B] });
  const r = await S.chiedi({ id: conv.id, domanda: 'Lungo', wc: wcFinto(), handleAIRequest: lento });
  await finoA(async () => aperte[A.ref] && aperte[B.ref]);
  assert.equal(S.ferma(conv.id, r.turno, B.ref), 1);
  await finoA(async () => (await S.leggi(conv.id)).turni[0].risposte[B.ref].stato === 'fermata');
  assert.equal((await S.leggi(conv.id)).turni[0].risposte[A.ref].stato, 'attesa');
  aperte[A.ref]();
  await finoA(async () => (await S.leggi(conv.id)).turni[0].risposte[A.ref].stato === 'ok');
  assert.equal((await S.leggi(conv.id)).turni[0].risposte[A.ref].testo, `Tutta di ${A.ref}`);

  const rifai = await S.riprova({ id: conv.id, turno: r.turno, ref: A.ref, wc: wcFinto(), handleAIRequest: lento });
  assert.ok(rifai.tentativo);
  const annullato = await S.annullaRifai({ id: conv.id, turno: r.turno, ref: A.ref, tentativo: rifai.tentativo });
  assert.equal(annullato.ok, true);
  await finito();
  const dopo = (await S.leggi(conv.id)).turni[0].risposte[A.ref];
  assert.deepEqual([dopo.stato, dopo.testo, dopo.precedenti], ['ok', `Tutta di ${A.ref}`, undefined]);
});

test('capacità e prezzi della scelta sono le letture del resto di Filo', () => {
  require(join(ROOT, 'src', 'shared', 'i18n.js'));
  require(join(ROOT, 'src', 'shared', 'modelCaps.js'));
  require(join(ROOT, 'src', 'shared', 'stimaCosto.js'));
  const S = require(join(ROOT, 'src', 'main', 'services', 'chatPura.js'));
  const CP = globalThis.SN_CONST.ACTIONS.CHAT_PURA;
  // Un modello che scrive testo e immagini va bene per una funzione di testo, come nell'editor delle catene.
  assert.equal(S.capacita('openrouter', 'x/misto', { architecture: { output_modalities: ['text', 'image'] } }, CP).ok, true);
  assert.equal(S.capacita('openrouter', 'x/solo-immagini', { architecture: { output_modalities: ['image'] } }, CP).ok, false);
  // Uno che ascolta e basta non legge una conversazione, e il perché è una frase.
  const ascolta = S.capacita('openrouter', 'x/ascolta', { architecture: { input_modalities: ['audio'], output_modalities: ['text'] } }, CP);
  assert.equal(ascolta.ok, false);
  assert.match(ascolta.reason, /testo/);
  // Un prezzo vuoto resta sconosciuto, come nelle stime: non «0 $».
  assert.deepEqual(S.prezzoAlMilione({ prompt: '0.0000002', completion: '0.0000008' }), { ingresso: 0.2, uscita: 0.8 });
  assert.deepEqual(S.prezzoAlMilione({ prompt: '', completion: '' }), { ingresso: null, uscita: null });
  assert.deepEqual(S.prezzoAlMilione({ prompt: '0', completion: '0' }), { ingresso: 0, uscita: 0 });
});

test('le funzioni che vuote usano il modello della chat lo dicono anche quando si chiede che modello usano', () => {
  require(join(ROOT, 'src', 'shared', 'vociImpostazioni.js'));
  const C = globalThis.SN_CONST;
  const V = globalThis.SN_VOCI_IMPOSTAZIONI;
  const A2 = C.ACTIONS;
  const settings = {
    apiKeys: { openrouter: 'k' },
    modelRegistry: { deepseek: { provider: 'openrouter', model: 'deepseek/deepseek-v3' } },
    models: { [A2.FILO_CHAT]: 'deepseek', [A2.CHAT_PURA]: '', [A2.FILO_COMPATTAZIONE]: '', [A2.SCACCHISSIMI]: 'deepseek' },
  };
  for (const a of [A2.CHAT_PURA, A2.FILO_COMPATTAZIONE]) assert.equal(C.funzioneDelModello(settings, a), A2.FILO_CHAT, a);
  assert.equal(C.funzioneDelModello(settings, A2.SCACCHISSIMI), A2.SCACCHISSIMI);
  assert.equal(C.funzioneDelModello(settings, A2.TRANSLATE_PAGE), A2.TRANSLATE_PAGE, 'le altre funzioni non ripiegano');
  const inUso = { modelli: settings.models, scelti: {}, predefiniti: false, settings };
  assert.equal(V.modelloLeggibile(A2.CHAT_PURA, inUso), 'deepseek (quello della chat, nella tua configurazione)');
  assert.equal(V.modelloLeggibile(A2.FILO_COMPATTAZIONE, inUso), 'deepseek (quello della chat, nella tua configurazione)');
  assert.equal(V.modelloLeggibile(A2.SCACCHISSIMI, inUso), 'deepseek (nella tua configurazione)');
});
