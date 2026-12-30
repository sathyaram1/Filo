// Il rapporto di fine sessione (scripts/session-report.mjs) su un transcript
// sintetico di dieci righe: numeri attesi precisi, non «maggiore di zero».
//
// Il transcript ha la forma vera (verificata sui file di ~/.claude/projects il
// 16/09/2026): un messaggio assistant può stare su più righe con la stessa
// `usage` ripetuta — si conta una volta; una riga può non essere JSON — si
// salta e si annota.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const {
  analizzaRighe, generaRapporto, trovaTranscript, slugProgetto, chiaveSicura,
  famigliaPrezzo, rapportoVuoto, riassunto, PREZZI, sommaSottoAgente, finestraOrchestratore, eRilascio, valutaUso,
  NOTA_RIFIUTI, leggiNotaRifiuti, causaNonLetto, conNoteDeiConti,
} = await import('../../scripts/session-report.mjs');
const { registrazioniDelRapporto } = await import('../../scripts/routine-channel.mjs');
const { contoSessioni } = await import('../../scripts/manutentore.mjs');

const T = (s) => `2026-09-16T10:${s}.000Z`;
const assistant = (id, model, usage, content, ts) => JSON.stringify({
  type: 'assistant', sessionId: 'sess-1', timestamp: ts,
  message: { id, model, role: 'assistant', usage, content },
});
const result = (toolUseId, content, ts, isError) => JSON.stringify({
  type: 'user', sessionId: 'sess-1', timestamp: ts,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUseId, is_error: isError === true, content }] },
});

const RIGHE = [
  // 1. il prompt dell'utente
  JSON.stringify({ type: 'user', sessionId: 'sess-1', timestamp: T('00:00'), message: { role: 'user', content: 'fai una cosa' } }),
  // 2. primo turno (caldo per definizione: il primo è escluso dal conto dei freddi)
  assistant('m1', 'claude-opus-5', { input_tokens: 100, cache_creation_input_tokens: 30000, cache_read_input_tokens: 0, output_tokens: 50 },
    [{ type: 'tool_use', id: 'tu1', name: 'Bash', input: {} }], T('00:05')),
  // 3. risultato dopo 5 s
  result('tu1', 'ok', T('00:10')),
  // 4. secondo turno, caldo, lancia un sotto-agente
  assistant('m2', 'claude-opus-5', { input_tokens: 10, cache_creation_input_tokens: 500, cache_read_input_tokens: 30000, output_tokens: 20 },
    [{ type: 'tool_use', id: 'tu2', name: 'Agent', input: {} }], T('00:15')),
  // 5. il sotto-agente va in timeout dopo 60 s, ed è un errore
  result('tu2', 'Command timed out after 120s', T('01:15'), true),
  // 6. terzo turno: FREDDO (cache letta 0, scritta 25.000), strumento col punto nel nome
  assistant('m3', 'claude-opus-5', { input_tokens: 5, cache_creation_input_tokens: 25000, cache_read_input_tokens: 0, output_tokens: 30 },
    [{ type: 'tool_use', id: 'tu3', name: 'mcp__x__read.me', input: {} }], T('01:20')),
  // 7. risultato in forma di blocchi
  result('tu3', [{ type: 'text', text: 'letto' }], T('01:22')),
  // 8. lo STESSO messaggio m3 su una seconda riga (un blocco di testo): usage ripetuta, da non contare
  assistant('m3', 'claude-opus-5', { input_tokens: 5, cache_creation_input_tokens: 25000, cache_read_input_tokens: 0, output_tokens: 30 },
    [{ type: 'text', text: 'fatto' }], T('01:23')),
  // 9. quarto turno su un altro modello
  assistant('m4', 'claude-fable-5-1', { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 40000, output_tokens: 10 },
    [{ type: 'text', text: 'fine' }], T('01:30')),
  // 10. una riga che non è JSON
  'questa riga non è JSON',
];

test('dieci righe: turni, freddi, token, strumenti, timeout, sotto-agenti, durata', async () => {
  const rep = await analizzaRighe(RIGHE, { role: 'resolver', ticket: 'tkt-1' });
  assert.equal(rep.v, 3);
  assert.equal(rep.role, 'resolver');
  assert.equal(rep.ticket, 'tkt-1');
  assert.equal(rep.sessionId, 'sess-1');
  assert.deepEqual(rep.models, ['claude-opus-5', 'claude-fable-5-1']);
  assert.equal(rep.turns, 4, 'm3 sta su due righe e conta una volta');
  assert.equal(rep.coldTurns, 1, 'solo m3: m1 è il primo turno ed è escluso');
  assert.deepEqual(rep.tokens, { input: 116, cacheRead: 70000, cacheWrite: 55500, output: 110 });
  assert.equal(rep.tools.total, 3);
  assert.deepEqual(rep.tools.byName, { Bash: 1, Agent: 1, mcp__x__read_me: 1 });
  assert.equal(rep.tools.timeouts, 1);
  assert.equal(rep.tools.errors, 1);
  assert.equal(rep.subagents, 1);
  assert.equal(rep.longestToolS, 60);
  assert.equal(rep.startedAt, T('00:00'));
  assert.equal(rep.endedAt, T('01:30'));
  assert.equal(rep.durationS, 90);
  assert.deepEqual(rep.notes, ['1 righe del transcript non erano JSON e sono state saltate']);
});

test('lo sforzo di ogni turno, contato una volta per messaggio e unito a quello dei sotto-agenti', async () => {
  const conSforzo = (riga, effort) => JSON.stringify({ ...JSON.parse(riga), effort, perTurnEffort: effort });
  const u = { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1 };
  const righe = [
    conSforzo(assistant('a1', 'claude-opus-5', u, [{ type: 'text', text: 'pensa' }], T('00:01')), 'xhigh'),
    conSforzo(assistant('a1', 'claude-opus-5', u, [{ type: 'text', text: 'poi scrive' }], T('00:02')), 'xhigh'),
    conSforzo(assistant('a2', 'claude-opus-5', u, [], T('00:03')), 'xhigh'),
    conSforzo(assistant('a3', 'claude-opus-5', u, [], T('00:04')), 'high'),
    assistant('a4', 'claude-opus-5', u, [], T('00:05')),
  ];
  const rep = await analizzaRighe(righe);
  assert.equal(rep.turns, 4);
  assert.deepEqual(rep.effort, { xhigh: 2, high: 1 }, 'a1 sta su due righe e conta una volta; a4 non dichiara lo sforzo');
  assert.match(riassunto(rep)[1], /sforzo: xhigh 2, high 1/);
  assert.deepEqual(rapportoVuoto().effort, {});
  const sessione = await analizzaRighe(righe.slice(0, 3));
  sommaSottoAgente(sessione, rep);
  assert.deepEqual(sessione.effort, { xhigh: 4, high: 1 });
  sommaSottoAgente(sessione, { costUsd: 0, tokens: {}, tools: {} });
  assert.deepEqual(sessione.effort, { xhigh: 4, high: 1 }, 'un sotto-agente senza il campo (rapporto vecchio) non rompe la somma');
});

test('il costo somma le quattro tariffe per famiglia, cache di Fable 5.1 a 0,25 $/M', async () => {
  const rep = await analizzaRighe(RIGHE);
  // opus m1: 100·5 + 30000·6,25 + 0 + 50·25 = 189.250
  // opus m2: 10·5 + 500·6,25 + 30000·0,5 + 20·25 = 18.675
  // opus m3: 5·5 + 25000·6,25 + 0 + 30·25 = 157.025
  // fable m4: 1·10 + 0 + 40000·0,25 + 10·50 = 10.510
  // totale 375.460 / 1e6 = 0,37546 → 0,3755
  assert.equal(rep.costUsd, 0.3755);
});

test('modello sconosciuto: tariffa opus e una nota', async () => {
  const righe = [assistant('z', 'claude-nuovo-9', { input_tokens: 1000000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 }, [], T('00:00'))];
  const rep = await analizzaRighe(righe);
  assert.equal(rep.costUsd, PREZZI.opus.input);
  assert.match(rep.notes[0], /claude-nuovo-9.*Opus 5/);
  assert.equal(famigliaPrezzo('claude-fable-5').key, 'fable-5');
  assert.equal(famigliaPrezzo('claude-fable-5-1').key, 'fable');
  assert.equal(famigliaPrezzo('claude-sonnet-4-6').key, 'sonnet-4');
  assert.equal(famigliaPrezzo('claude-sonnet-5').key, 'sonnet');
  assert.equal(famigliaPrezzo('claude-haiku-4-5').key, 'haiku');
});

test('Opus 5.5 ha la sua tariffa: 4/20, lettura della cache 0,20 $/M', async () => {
  assert.equal(famigliaPrezzo('claude-opus-5-5').key, 'opus-5-5');
  assert.equal(famigliaPrezzo('claude-opus-5').key, 'opus');
  assert.equal(famigliaPrezzo('claude-opus-4-8').key, 'opus');
  const righe = [assistant('o', 'claude-opus-5-5', {
    input_tokens: 100, cache_creation_input_tokens: 1000, cache_read_input_tokens: 1000000, output_tokens: 1000,
  }, [], T('00:00'))];
  const rep = await analizzaRighe(righe);
  // 100·4 + 1000·5 + 1.000.000·0,2 + 1000·20 = 225.400 / 1e6
  assert.equal(rep.costUsd, 0.2254);
  assert.deepEqual(rep.notes, [], 'un modello conosciuto non porta la nota della tariffa di ripiego');
});

// Opus 5.5 era passato per Opus 5 senza nota: il prossimo modello di una
// famiglia nota paga la tariffa di oggi, ma il rapporto lo dice.
test('una versione che il listino non conosce per nome lascia la nota, e paga come la versione nota più vicina', async () => {
  const letture = { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 1000000, output_tokens: 0 };
  for (const [model, tariffa, costo] of [
    ['claude-opus-6', 'Opus 5.5', 0.2], ['claude-opus-5-7', 'Opus 5.5', 0.2], ['claude-opus-4-1', 'Opus 5', 0.5],
    ['claude-sonnet-6', 'Sonnet 5.5', 0.1], ['claude-sonnet-5-7', 'Sonnet 5.5', 0.1], ['claude-sonnet-3-7', 'Sonnet 4.6', 0.3],
    ['claude-fable-6', 'Fable 5.2', 0.2], ['claude-mythos-5-3', 'Fable 5.2', 0.2],
    // Senza numero di versione, o con una data al suo posto: la tariffa di sempre della famiglia.
    ['claude-opus', 'Opus 5', 0.5], ['claude-sonnet-20260101', 'Sonnet 5', 0.2], ['claude-3-opus-20240229', 'Opus 5', 0.5],
    // Una Haiku di quinta generazione o dopo: listino di 5.5, e il milione di token letti passa la soglia.
    ['claude-haiku-5', 'Haiku 5.5', 0.05], ['claude-haiku-5-6', 'Haiku 5.5', 0.05], ['claude-haiku-6', 'Haiku 5.5', 0.05],
  ]) {
    const rep = await analizzaRighe([assistant('n', model, letture, [], T('00:00'))]);
    assert.equal(rep.costUsd, costo, model);
    assert.deepEqual(rep.notes, [`modello sconosciuto «${model}»: costo calcolato a tariffa ${tariffa}`], model);
  }
  for (const model of [
    'claude-opus-5-5', 'claude-opus-5-5[1m]', 'us.anthropic.claude-opus-5-5-v1:0', 'claude-opus-5', 'claude-opus-4-8',
    'claude-opus-4-5-20251101', 'claude-sonnet-5', 'claude-sonnet-4-6', 'claude-sonnet-4-20250514', 'claude-haiku-4-5',
    'claude-fable-5', 'claude-fable-5-1', 'claude-mythos-5-1',
    'claude-haiku-5-5', 'claude-haiku-5-5[1m]', 'us.anthropic.claude-haiku-5-5-v1:0', 'claude-sonnet-5-5', 'claude-sonnet-5-5[1m]',
  ]) assert.equal(famigliaPrezzo(model).known, true, model);
});

// #3441.1: Opus 5.6 rileggeva la cache a 0,50 $/M, la tariffa di Opus 5.
test('i modelli del listino di dicembre 2026 hanno ingresso, uscita e lettura della cache loro, senza nota', async () => {
  const uso = (campo) => ({ input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0, [campo]: 1000000 });
  for (const [model, ingresso, uscita, lettura] of [
    ['claude-opus-5-6', 4, 20, 0.2], ['claude-opus-5-6[1m]', 4, 20, 0.2], ['us.anthropic.claude-opus-5-6-v1:0', 4, 20, 0.2],
    ['claude-sonnet-5-6', 2, 10, 0.1], ['claude-sonnet-5-5', 2, 10, 0.1], ['claude-sonnet-5', 2, 10, 0.2],
    ['claude-fable-5-2', 8, 40, 0.2], ['claude-mythos-5-2', 8, 40, 0.2], ['claude-fable-5-1', 10, 50, 0.25],
  ]) {
    for (const [campo, atteso] of [['input_tokens', ingresso], ['output_tokens', uscita], ['cache_read_input_tokens', lettura]]) {
      const rep = await analizzaRighe([assistant('d', model, uso(campo), [], T('00:00'))]);
      assert.equal(rep.costUsd, atteso, `${model} ${campo}`);
      assert.deepEqual(rep.notes, [], model);
    }
  }
});

// #883: un turno veloce contato a tariffa normale faceva dire al rapporto la metà del costo vero.
const UN_MILIONE = (speed) => ({
  input_tokens: 1e6, cache_creation_input_tokens: 2e6,
  cache_creation: { ephemeral_5m_input_tokens: 1e6, ephemeral_1h_input_tokens: 1e6 },
  cache_read_input_tokens: 1e6, output_tokens: 1e6, ...(speed === undefined ? {} : { speed }),
});

test('un turno in modalità veloce costa la sua tariffa: il doppio su Opus 5.6, 5.5, 5 e 4.8 e su Fable 5.2, senza nota', async () => {
  for (const [model, normale] of [['claude-opus-5-6', 37.2], ['claude-fable-5-2', 74.2], ['claude-mythos-5-2', 74.2], ['claude-opus-5-5', 37.2], ['claude-opus-5-5[1m]', 37.2], ['claude-opus-5', 46.75], ['claude-opus-4-8', 46.75]]) {
    const veloce = await analizzaRighe([assistant('v', model, UN_MILIONE('fast'), [], T('00:00'))]);
    assert.equal(veloce.costUsd, normale * 2, model);
    assert.deepEqual(veloce.notes, [], model);
    for (const speed of ['standard', undefined]) {
      const rep = await analizzaRighe([assistant('n', model, UN_MILIONE(speed), [], T('00:00'))]);
      assert.equal(rep.costUsd, normale, `${model} ${speed}`);
      assert.deepEqual(rep.notes, [], `${model} ${speed}`);
    }
  }
  const misto = await analizzaRighe([
    assistant('a', 'claude-opus-5-5', UN_MILIONE('standard'), [], T('00:00')),
    assistant('b', 'claude-opus-5-5', UN_MILIONE('fast'), [], T('00:01')),
  ]);
  assert.equal(misto.costUsd, 111.6, 'in una sessione mista raddoppia solo il turno veloce');
  assert.match(riassunto(misto)[3], /costo stimato: \$111\.6000/);
});

test('modalità veloce che il listino non conosce per quel modello: il doppio, e la nota come per un modello sconosciuto', async () => {
  for (const [model, tariffa, normale] of [
    ['claude-opus-4-7', 'Opus 5', 46.75], ['claude-sonnet-5-5', 'Sonnet 5.5', 18.6], ['claude-haiku-4-5', 'Haiku 4.5', 9.35],
    ['claude-fable-5-1', 'Fable 5.1', 92.75], ['claude-opus-5-7', 'Opus 5.5', 37.2], ['claude-opus-6', 'Opus 5.5', 37.2],
  ]) {
    const rep = await analizzaRighe([
      assistant('v', model, UN_MILIONE('fast'), [], T('00:00')),
      assistant('w', model, UN_MILIONE('fast'), [], T('00:01')),
    ]);
    assert.equal(rep.costUsd, normale * 4, model);
    assert.ok(rep.notes.includes(`velocità «fast» non a listino per «${model}»: 2 turni calcolati a 2× la tariffa ${tariffa}`), `${model}: ${JSON.stringify(rep.notes)}`);
  }
  const ignota = await analizzaRighe([assistant('t', 'claude-opus-5-5', UN_MILIONE('Turbo'), [], T('00:00'))]);
  assert.equal(ignota.costUsd, 37.2, 'una velocità che il listino non ha affatto resta a tariffa normale');
  assert.deepEqual(ignota.notes, ['velocità «turbo» non a listino per «claude-opus-5-5»: 1 turno calcolato a tariffa Opus 5.5']);
  assert.match(riassunto(ignota)[4], /note: velocità «turbo»/);
  assert.equal(valutaUso(UN_MILIONE(42), 'claude-opus-5-5').costo, 37.2, 'un campo che non è testo non è una velocità');
});

// L'orchestratore delle routine gira su Haiku 5.5: prezzato come Haiku 4.5, il suo costo usciva dieci volte tanto.
test('Haiku 5.5 e Sonnet 5.5 si riconoscono per nome, ognuno col suo listino e senza nota', async () => {
  for (const [model, key] of [
    ['claude-haiku-5-5', 'haiku-5-5'], ['claude-haiku-5-5-20261001', 'haiku-5-5'], ['anthropic.claude-haiku-5-5', 'haiku-5-5'],
    ['claude-haiku-4-5', 'haiku'], ['claude-haiku-4-5-20251001', 'haiku'], ['claude-3-5-haiku-20241022', 'haiku'],
    ['claude-sonnet-5-5', 'sonnet-5-5'], ['claude-sonnet-5', 'sonnet'], ['claude-sonnet-4-6', 'sonnet-4'],
  ]) assert.equal(famigliaPrezzo(model).key, key, model);
  const u = { input_tokens: 1000000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 };
  const sonnet = await analizzaRighe([assistant('s', 'claude-sonnet-5-5', { ...u, input_tokens: 0, cache_read_input_tokens: 1000000, output_tokens: 1000000 }, [], T('00:00'))]);
  assert.equal(sonnet.costUsd, 10.1, 'Sonnet 5.5: lettura 0,10 e output 10 $/M, nessuna soglia');
  assert.deepEqual(sonnet.notes, []);
  assert.deepEqual(sonnet.oltreSoglia, {});
  const haiku = await analizzaRighe([assistant('h', 'claude-haiku-5-5', { ...u, input_tokens: 90000, output_tokens: 10000 }, [], T('00:00'))]);
  assert.equal(haiku.costUsd, 0.014, 'Haiku 5.5 sotto soglia: 90.000 × 0,10 + 10.000 × 0,50');
  assert.deepEqual(haiku.notes, [], 'un modello conosciuto non porta la nota della tariffa di ripiego');
});

test('Haiku 5.5: sotto i 100.000 token di prompt il listino basso, sopra TUTTA la richiesta a cinque volte, cache compresa', () => {
  const vicino = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-12, `${msg}: ${a} invece di ${b}`);
  const uso = (input, cw5m, cw1h, cr, out) => ({
    input_tokens: input, cache_read_input_tokens: cr, output_tokens: out, cache_creation_input_tokens: cw5m + cw1h,
    cache_creation: { ephemeral_5m_input_tokens: cw5m, ephemeral_1h_input_tokens: cw1h },
  });
  const H55 = 'claude-haiku-5-5';
  // Sotto soglia, con cache: 1000·0,10 + 20.000·0,125 + 10.000·0,20 + 60.000·0,01 + 2000·0,50 = 6200
  let v = valutaUso(uso(1000, 20000, 10000, 60000, 2000), H55);
  vicino(v.costo, 6200 / 1e6, 'sotto soglia con cache');
  assert.equal(v.oltreSoglia, false);
  // Esattamente 100.000: ancora il listino basso. Uno in più, e cambia tutto.
  v = valutaUso(uso(0, 0, 0, 100000, 0), H55);
  vicino(v.costo, 100000 * 0.01 / 1e6, 'a 100.000 tondi');
  assert.equal(v.oltreSoglia, false);
  v = valutaUso(uso(1, 0, 0, 100000, 0), H55);
  vicino(v.costo, (1 * 0.5 + 100000 * 0.05) / 1e6, 'a 100.001');
  assert.equal(v.oltreSoglia, true);
  // Sopra soglia senza cache: 120.000·0,50 + 1000·2,50
  v = valutaUso(uso(120000, 0, 0, 0, 1000), H55);
  vicino(v.costo, 62500 / 1e6, 'sopra soglia senza cache');
  // Sopra soglia con cache: 5000·0,50 + 30.000·0,625 + 20.000·1 + 150.000·0,05 + 4000·2,50 = 58.750
  v = valutaUso(uso(5000, 30000, 20000, 150000, 4000), H55);
  vicino(v.costo, 58750 / 1e6, 'sopra soglia con cache');
  assert.equal(v.oltreSoglia, true);
  // La soglia somma le tre voci del prompt, non una sola: 40.000 + 40.000 + 30.000 la passano.
  assert.equal(valutaUso(uso(40000, 40000, 0, 30000, 0), H55).oltreSoglia, true);
  // L'output non è prompt.
  assert.equal(valutaUso(uso(1000, 0, 0, 0, 500000), H55).oltreSoglia, false);
  // Solo dove il listino la prevede: Opus 5.5, Sonnet 5.5 e Haiku 4.5 restano lineari a qualunque misura.
  for (const [model, atteso] of [['claude-opus-5-5', 500000 * 0.2], ['claude-sonnet-5-5', 500000 * 0.1], ['claude-haiku-4-5', 500000 * 0.1]]) {
    v = valutaUso(uso(0, 0, 0, 500000, 0), model);
    vicino(v.costo, atteso / 1e6, model);
    assert.equal(v.oltreSoglia, false, model);
  }
  for (const [k, p] of Object.entries(PREZZI)) {
    if (!p.oltre) continue;
    assert.ok(p.soglia > 0, `${k}: un listino alto vuole la sua soglia`);
    for (const voce of ['input', 'cacheWrite', 'cacheWrite1h', 'cacheRead', 'output']) assert.equal(typeof p.oltre[voce], 'number', `${k}.oltre.${voce}`);
  }
});

test('le richieste oltre soglia si contano per modello, si sommano coi sotto-agenti e si leggono nel riassunto', async () => {
  const sopra = { input_tokens: 0, cache_creation_input_tokens: 2000, cache_read_input_tokens: 120000, output_tokens: 100 };
  const sotto = { input_tokens: 0, cache_creation_input_tokens: 2000, cache_read_input_tokens: 50000, output_tokens: 100 };
  const righe = [
    assistant('a', 'claude-haiku-5-5', sopra, [], T('00:00')),
    assistant('b', 'claude-haiku-5-5', sotto, [], T('00:01')),
    assistant('c', 'claude-haiku-5-5', sopra, [], T('00:02')),
    assistant('d', 'claude-opus-5-5', sopra, [], T('00:03')),
  ];
  const rep = await analizzaRighe(righe);
  assert.deepEqual(rep.oltreSoglia, { 'claude-haiku-5-5': 2 }, 'Opus 5.5 non ha soglia: non si conta');
  // a, c: 120.000·0,05 + 2000·0,625 + 100·2,50 = 7500; b: 50.000·0,01 + 2000·0,125 + 100·0,50 = 800;
  // d (Opus 5.5): 120.000·0,2 + 2000·5 + 100·20 = 36.000
  assert.equal(rep.costUsd, Math.round(((7500 * 2 + 800 + 36000) / 1e6) * 10000) / 10000);
  assert.match(riassunto(rep)[3], /richieste oltre la soglia del prompt: claude-haiku-5-5 2/);
  assert.doesNotMatch(riassunto(await analizzaRighe([righe[1]]))[3], /oltre la soglia/, 'senza richieste oltre soglia la riga non cambia');
  assert.deepEqual(rapportoVuoto().oltreSoglia, {});
  const sessione = await analizzaRighe([righe[0]]);
  sommaSottoAgente(sessione, rep);
  assert.deepEqual(sessione.oltreSoglia, { 'claude-haiku-5-5': 3 });
  sommaSottoAgente(sessione, { costUsd: 0, tokens: {}, tools: {} });
  assert.deepEqual(sessione.oltreSoglia, { 'claude-haiku-5-5': 3 }, 'un sotto-agente senza il campo (rapporto vecchio) non rompe la somma');
});

test('lo slug della cartella dei transcript e le chiavi ammesse da Firestore', () => {
  assert.equal(slugProgetto('C:\\Users\\agenti AI\\Desktop\\Filo\\Filo'), 'C--Users-agenti-AI-Desktop-Filo-Filo');
  assert.equal(slugProgetto('/home/worker/filo'), '-home-worker-filo');
  assert.equal(chiaveSicura('mcp__a.b/c'), 'mcp__a_b_c');
  assert.equal(chiaveSicura(''), '_');
});

test('senza transcript: rapporto minimo con la nota, mai un errore', async () => {
  const casa = cartellaTemporanea('filo-rapporto-vuoto-');
  try {
    const rep = await generaRapporto({ role: 'verifier', ticket: 't', cwd: casa, configDir: join(casa, 'niente'), env: {} });
    const atteso = rapportoVuoto({ role: 'verifier', ticket: 't' });
    assert.deepEqual({ ...rep, notes: [] }, atteso);
    assert.equal(rep.notes.length, 1);
    assert.match(rep.notes[0], /nessuna cartella di transcript/);
    assert.equal(riassunto(rep).length, 6);
    assert.match(riassunto(rep)[5], /^contesto: risultati degli strumenti 0 token \(stima fissa\) · rewarm per causa: nessuno$/);
  } finally { togliCartella(casa); }
});

test('trova il .jsonl più recente nella cartella del progetto; --transcript e FILO_TRANSCRIPT vincono', async () => {
  const casa = cartellaTemporanea('filo-rapporto-cerca-');
  try {
    const cwd = join(casa, 'repo con spazio');
    mkdirSync(cwd, { recursive: true });
    const cartella = join(casa, 'claude', 'projects', slugProgetto(resolve(cwd)));
    mkdirSync(cartella, { recursive: true });
    const vecchio = join(cartella, 'vecchio.jsonl');
    const nuovo = join(cartella, 'nuovo.jsonl');
    writeFileSync(vecchio, `${RIGHE[1]}\n`, 'utf8');
    writeFileSync(nuovo, RIGHE.join('\n'), 'utf8');
    const t0 = Date.now() / 1000;
    utimesSync(vecchio, t0 - 3600, t0 - 3600);
    utimesSync(nuovo, t0, t0);

    assert.equal(trovaTranscript({ cwd, configDir: join(casa, 'claude'), env: {} }).file, nuovo);
    const rep = await generaRapporto({ cwd, configDir: join(casa, 'claude'), env: {} });
    assert.equal(rep.turns, 4, 'ha letto il più recente');
    assert.equal(trovaTranscript({ explicit: vecchio, cwd, configDir: join(casa, 'claude'), env: {} }).file, vecchio);
    assert.equal(trovaTranscript({ cwd, configDir: join(casa, 'claude'), env: { FILO_TRANSCRIPT: vecchio } }).file, vecchio);
    const assente = trovaTranscript({ explicit: join(casa, 'no.jsonl'), cwd, env: {} });
    assert.equal(assente.file, '');
    assert.match(assente.note, /assente/);
  } finally { togliCartella(casa); }
});

// I transcript dei sotto-agenti stanno in <sessione>/subagents/*.jsonl coi loro
// token. Le regole del repo dicono di delegare: un rapporto che li ignorava
// diceva 29 $ per una sessione in cui un solo sotto-agente su diciassette ne
// valeva 55 (giro del 14/09, verifica).
test('i sotto-agenti entrano nel conto: costo, token, turni e strumenti sommati, con la loro parte a vista', async () => {
  const casa = cartellaTemporanea('filo-rapporto-sotto-');
  try {
    const file = join(casa, 'sess-1.jsonl');
    writeFileSync(file, RIGHE.join('\n'), 'utf8');
    const sub = join(casa, 'sess-1', 'subagents');
    mkdirSync(sub, { recursive: true });
    // 100000·6,25 + 1000·25 = 650.000 / 1e6 = 0,65 $
    writeFileSync(join(sub, 'agent-a.jsonl'), `${assistant('s1', 'claude-opus-5',
      { input_tokens: 0, cache_creation_input_tokens: 100000, cache_read_input_tokens: 0, output_tokens: 1000 },
      [{ type: 'tool_use', id: 'su1', name: 'Read', input: {} }], T('00:20'))}\n`, 'utf8');
    writeFileSync(join(sub, 'agent-a.meta.json'), '{}', 'utf8');
    const solo = await analizzaRighe(RIGHE);
    const rep = await generaRapporto({ transcript: file });
    assert.equal(rep.subagentRuns, 1);
    assert.equal(rep.subagentCostUsd, 0.65);
    assert.equal(rep.costUsd, Math.round((solo.costUsd + 0.65) * 10000) / 10000, 'il costo totale comprende i sotto-agenti');
    assert.equal(rep.tokens.output, solo.tokens.output + 1000);
    assert.equal(rep.tokens.cacheWrite, solo.tokens.cacheWrite + 100000);
    assert.equal(rep.tools.total, solo.tools.total + 1);
    assert.equal(rep.tools.byName.Read, 1);
    assert.equal(rep.turns, solo.turns + 1);
    assert.equal(rep.durationS, solo.durationS, 'la durata resta quella della sessione madre');
    assert.match(riassunto(rep)[4], /sotto-agenti letti: 1, il loro costo \$0\.6500/);
    // Senza sotto-agenti il rapporto è quello di prima, con i due contatori a zero.
    const senza = await generaRapporto({ transcript: join(casa, 'altra.jsonl') });
    assert.equal(senza.subagentRuns, 0);
    assert.equal(senza.subagentCostUsd, 0);
  } finally { togliCartella(casa); }
});

// #2553: il rilascio confronta i turni del worker con la decisione del server, e dice se l'ambiente forza il modello.
test('rapporto del worker: modello e sforzo fuori dalla decisione del server finiscono nelle note, i figli non contano', async () => {
  const casa = cartellaTemporanea('filo-rapporto-decisione-');
  try {
    const { registraDecisione } = await import('../../scripts/lib/orchestratore-cieco.mjs');
    const biglietto = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';
    const sub = join(casa, 'sess', 'subagents');
    mkdirSync(sub, { recursive: true });
    const turno = (id, model, effort, ts) => JSON.stringify({ type: 'assistant', sessionId: 'sess', timestamp: ts, effort,
      message: { id, model, role: 'assistant', usage: { input_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 5 }, content: [] } });
    const worker = join(sub, 'agent-w.jsonl');
    writeFileSync(worker, [turno('w1', 'claude-opus-5-5', 'high', T('00:10')), turno('w2', 'claude-opus-5-5', 'high', T('00:20'))].join('\n'), 'utf8');
    // Un lettore lanciato dal worker: Haiku a medium per definizione, non è il worker.
    writeFileSync(join(sub, 'agent-l.jsonl'), turno('l1', 'claude-haiku-5-5', 'medium', T('00:15')), 'utf8');
    writeFileSync(join(sub, 'agent-l.meta.json'), JSON.stringify({ parentAgentId: 'w' }), 'utf8');
    const config = join(casa, 'claude');
    const decidi = (model, effort) => assert.equal(registraDecisione({ ticket: biglietto, role: 'fixer', model, effort }, { dir: config }).ok, true);
    const rapporto = (env) => generaRapporto({ transcript: worker, ticket: biglietto, role: 'fixer', configDir: config, env });

    decidi('opus', 'high');
    const pulito = await rapporto({});
    assert.equal(pulito.notes.filter((n) => /deciso dal server|forzato/.test(n)).length, 0, pulito.notes.join(' | '));
    assert.ok(pulito.models.includes('claude-haiku-5-5'), 'i turni del lettore restano nel conto');

    decidi('haiku', 'medium');
    const forzato = await rapporto({ CLAUDE_CODE_SUBAGENT_MODEL_FORCE: '1', CLAUDE_CODE_SUBAGENT_MODEL: 'opus' });
    assert.ok(forzato.notes.some((n) => /^modello dei sotto-agenti forzato a opus /.test(n)), forzato.notes.join(' | '));
    assert.ok(forzato.notes.includes('modello deciso dal server haiku, turni del worker su claude-opus-5-5'), forzato.notes.join(' | '));
    assert.ok(forzato.notes.includes('sforzo deciso dal server medium, turni del worker high 2'), forzato.notes.join(' | '));
    assert.match(riassunto(forzato)[4], /forzato a opus/, 'chi rilascia lo vede nel riassunto');
    assert.equal(registrazioniDelRapporto(forzato).report.notes, forzato.notes, 'le note viaggiano col rilascio');

    const senzaBiglietto = await generaRapporto({ transcript: worker, configDir: config, env: {} });
    assert.equal(senzaBiglietto.notes.filter((n) => /deciso dal server/.test(n)).length, 0, 'fuori dalle routine niente confronto');
  } finally { togliCartella(casa); }
});

// ─── Giro 2 della verifica (16/09/2026) ──────────────────────────────────────
// Tre porte trovate lì: la prima riga di un messaggio su più righe porta un
// output parziale; chi rilascia nelle routine è un SOTTO-AGENTE
// dell'orchestratore, col transcript in <sessione>/subagents/; da una
// cartella di lavoro separata (worktree) i transcript stanno nella cartella
// del checkout principale.

const turnoDi = (id, ts, cw, out, sessionId, model = 'claude-opus-5') => JSON.stringify({
  type: 'assistant', timestamp: ts, sessionId,
  message: { id, model, usage: { input_tokens: 10, cache_creation_input_tokens: cw, cache_read_input_tokens: 0, output_tokens: out }, content: [{ type: 'text', text: id }] },
});

test('un messaggio su più righe: vale l\'ULTIMA usage, perché l\'output della prima riga è parziale', async () => {
  const primo = { input_tokens: 2, cache_creation_input_tokens: 32076, cache_read_input_tokens: 29159, output_tokens: 5 };
  const ultimo = { ...primo, output_tokens: 163, output_tokens_details: { thinking_tokens: 13 } };
  const righe = [
    JSON.stringify({ type: 'assistant', timestamp: T('00:00'), sessionId: 's', message: { id: 'm1', model: 'claude-opus-5', usage: primo, content: [{ type: 'text', text: 'penso' }] } }),
    JSON.stringify({ type: 'assistant', timestamp: T('00:01'), sessionId: 's', message: { id: 'm1', model: 'claude-opus-5', usage: ultimo, content: [{ type: 'tool_use', id: 't1', name: 'Bash' }] } }),
  ];
  const rep = await analizzaRighe(righe, {});
  assert.equal(rep.turns, 1);
  assert.equal(rep.tokens.output, 163);
  assert.equal(rep.tokens.cacheWrite, 32076);
  assert.equal(rep.tools.total, 1);
  assert.ok(Math.abs(rep.costUsd - (2 * 5 + 32076 * 6.25 + 29159 * 0.5 + 163 * 25) / 1e6) < 1e-4);
});

test('chi rilascia è un sotto-agente: il rapporto è il suo, non la sessione madre con tutti i sotto-agenti', async () => {
  const base = cartellaTemporanea('filo-rapporto-sotto-');
  try {
    const progetto = join(base, 'repo');
    mkdirSync(progetto);
    const config = join(base, 'config');
    const dir = join(config, 'projects', slugProgetto(progetto));
    const sub = join(dir, 'orch', 'subagents');
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(dir, 'orch.jsonl'), [turnoDi('o1', T('00:00'), 30000, 50, 'orch'), turnoDi('o2', T('01:00'), 1000, 50, 'orch')].join('\n') + '\n');
    writeFileSync(join(sub, 'agent-w1.jsonl'), [turnoDi('a1', T('02:00'), 100000, 500, 'w1'), turnoDi('a2', T('10:00'), 1000, 500, 'w1')].join('\n') + '\n');
    writeFileSync(join(sub, 'agent-w2.jsonl'), [turnoDi('b1', T('20:00'), 40000, 100, 'w2'), turnoDi('b2', T('25:00'), 1000, 100, 'w2')].join('\n') + '\n');
    const t = Date.now() / 1000;
    utimesSync(join(dir, 'orch.jsonl'), t - 3600, t - 3600);
    utimesSync(join(sub, 'agent-w1.jsonl'), t - 2400, t - 2400);
    utimesSync(join(sub, 'agent-w2.jsonl'), t, t);
    // Il worker 2 sta rilasciando: il suo transcript è l'ultimo scritto.
    const rep = await generaRapporto({ role: 'verifier', cwd: progetto, configDir: config });
    assert.equal(rep.sessionId, 'w2');
    assert.equal(rep.turns, 2);
    assert.equal(rep.durationS, 300);
    assert.equal(rep.tokens.cacheWrite, 41000);
    assert.equal(rep.subagentRuns, 0);
    assert.ok(rep.notes.some((n) => /sotto-agente della sessione orch/.test(n)), rep.notes.join(' | '));
    // La sessione madre riceve righe di servizio anche mentre aspetta: il suo
    // file può essere scritto DOPO quello del sotto-agente, ma senza un
    // messaggio dell'assistente più recente non è lei che sta rilasciando.
    writeFileSync(join(dir, 'orch.jsonl'), JSON.stringify({ type: 'queue-operation', timestamp: T('26:00'), sessionId: 'orch' }) + '\n', { flag: 'a' });
    utimesSync(join(dir, 'orch.jsonl'), t + 1, t + 1);
    assert.equal((await generaRapporto({ cwd: progetto, configDir: config })).sessionId, 'w2');
    // L'orchestratore che rilascia il biglietto di un worker morto: il suo
    // messaggio dell'assistente è l'ultimo, e la finestra del biglietto
    // (`since`) lascia fuori il worker 1. I turni dell'orchestratore partono
    // invece dalla fine del worker di prima: qui nessuna chiamata Agent, quindi
    // dall'inizio della sessione (nessun altro rapporto li porta).
    writeFileSync(join(dir, 'orch.jsonl'), turnoDi('o3', T('30:00'), 1000, 50, 'orch') + '\n', { flag: 'a' });
    const orch = await generaRapporto({ role: 'orchestrator', cwd: progetto, configDir: config, since: T('15:00') });
    assert.equal(orch.sessionId, 'orch');
    assert.equal(orch.subagentRuns, 2, 'i due file dei sotto-agenti si leggono…');
    assert.equal(orch.turns, 5, '…ma del worker 1 non entra niente: o1, o2, o3 e i due turni del worker 2');
    assert.equal(orch.tokens.cacheWrite, 73000);
    // Senza finestra, la sessione madre resta la somma di tutto (era così prima).
    const tutto = await generaRapporto({ cwd: progetto, configDir: config });
    assert.equal(tutto.turns, 7);
  } finally { togliCartella(base); }
});

test('da una cartella di lavoro separata (worktree) si trova la cartella dei transcript del checkout principale', async () => {
  const base = cartellaTemporanea('filo-rapporto-worktree-');
  try {
    const repo = join(base, 'repo');
    const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    mkdirSync(repo);
    g(repo, 'init', '-q');
    writeFileSync(join(repo, 'a.txt'), 'a\n');
    g(repo, 'add', '-A');
    g(repo, 'commit', '-q', '-m', 'base');
    mkdirSync(join(repo, '.claude', 'worktrees'), { recursive: true });
    const wt = join(repo, '.claude', 'worktrees', 'lavoro');
    g(repo, 'worktree', 'add', '-q', wt, '-b', 'claude/lavoro');
    const config = join(base, 'config');
    const dir = join(config, 'projects', slugProgetto(repo));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'sess.jsonl'), turnoDi('m1', T('00:00'), 30000, 50, 'sess') + '\n');
    const rep = await generaRapporto({ cwd: wt, configDir: config });
    assert.equal(rep.sessionId, 'sess', rep.notes.join(' | '));
    assert.equal(rep.turns, 1);
    // Dal checkout principale, come prima.
    assert.equal((await generaRapporto({ cwd: repo, configDir: config })).sessionId, 'sess');
  } finally { togliCartella(base); }
});

// ─── Giro del 14/09, terza verifica: due forme vere dei transcript ───────────

test('le parole «timed out» nel testo di un file letto non sono un timeout: conta il risultato in errore che comincia così', async () => {
  const uso = { input_tokens: 10, cache_creation_input_tokens: 30000, cache_read_input_tokens: 0, output_tokens: 40 };
  const righe = [
    assistant('m1', 'claude-opus-5', uso, [{ type: 'tool_use', id: 'tu1', name: 'Read', input: {} }], T('00:00')),
    result('tu1', "12\tif (/timed out/i.test(testo)) n += 1; // 'Command timed out after 2m 0s'", T('00:01')),
    assistant('m2', 'claude-opus-5', uso, [{ type: 'tool_use', id: 'tu2', name: 'Bash', input: {} }], T('00:02')),
    result('tu2', 'Command timed out after 2m 0s\nnpm run finish:check', T('02:02'), true),
  ];
  const rep = await analizzaRighe(righe, {});
  assert.equal(rep.tools.total, 2);
  assert.equal(rep.tools.timeouts, 1);
  assert.equal(rep.tools.errors, 1);
});

test('una riga col modello «<synthetic>» (zero token) non è un turno e non lascia la nota del modello sconosciuto', async () => {
  const zero = { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 };
  const uso = { input_tokens: 10, cache_creation_input_tokens: 30000, cache_read_input_tokens: 0, output_tokens: 40 };
  const righe = [
    assistant('m1', 'claude-opus-5', uso, [{ type: 'text', text: 'ciao' }], T('00:00')),
    assistant('sint-1', '<synthetic>', zero, [{ type: 'text', text: 'Request interrupted' }], T('00:05')),
    assistant('m2', 'claude-opus-5', uso, [{ type: 'text', text: 'fine' }], T('01:00')),
  ];
  const rep = await analizzaRighe(righe, {});
  assert.equal(rep.turns, 2);
  assert.deepEqual(rep.models, ['claude-opus-5']);
  assert.deepEqual(rep.notes, []);
});

// ─── Giro 4 della verifica (16/09/2026): la cache a un'ora costa il doppio ──
test('una scrittura in cache a un\'ora è prezzata a 2× l\'input, quella a cinque minuti a 1,25×; senza dettaglio vale cinque minuti', async () => {
  const soloUnOra = [assistant('u1', 'claude-opus-5', {
    input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 100000,
    cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 100000 },
  }, [], T('00:00'))];
  const a = await analizzaRighe(soloUnOra);
  assert.equal(a.costUsd, 1.0, '100.000 token a un\'ora, Opus: 10 $/M → 1,00 $ (non 0,625)');
  assert.equal(a.tokens.cacheWrite, 100000);

  const miste = [assistant('u2', 'claude-fable-5-1', {
    input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 200000,
    cache_creation: { ephemeral_5m_input_tokens: 100000, ephemeral_1h_input_tokens: 100000 },
  }, [], T('00:00'))];
  const b = await analizzaRighe(miste);
  // Fable 5.1: 100.000 × 12,5 + 100.000 × 20 = 3,25 $
  assert.equal(b.costUsd, 3.25);

  const senzaDettaglio = [assistant('u3', 'claude-opus-5', {
    input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 100000,
  }, [], T('00:00'))];
  const c = await analizzaRighe(senzaDettaglio);
  assert.equal(c.costUsd, 0.625, 'un transcript senza il dettaglio per durata: tutto a cinque minuti, come prima');

  // Il dettaglio che non torna col totale: la differenza si conta a cinque minuti.
  const storto = [assistant('u4', 'claude-opus-5', {
    input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 100000,
    cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 40000 },
  }, [], T('00:00'))];
  const d = await analizzaRighe(storto);
  assert.equal(d.costUsd, Math.round((40000 * 10 + 60000 * 6.25) / 1e6 * 10000) / 10000);
  assert.equal(d.tokens.cacheWrite, 100000);
  for (const k of Object.keys(PREZZI)) {
    assert.equal(PREZZI[k].cacheWrite1h, PREZZI[k].input * 2, `${k}: la scrittura a un'ora è 2× l'input`);
    if (PREZZI[k].oltre) assert.equal(PREZZI[k].oltre.cacheWrite1h, PREZZI[k].oltre.input * 2, `${k}: anche oltre la soglia`);
  }
});

// Un sotto-agente che lancia sotto-agenti suoi: Claude Code li scrive ACCANTO
// a lui, nella stessa cartella subagents/ della sessione madre, senza un
// puntatore al lanciatore (verificato dal vivo il 16/09/2026). Nelle routine il
// worker è un sotto-agente e delega le letture grosse: il suo rapporto deve
// comprenderli, e li riconosce dal tempo (cominciano fra la sua chiamata
// Agent e il risultato). Un fratello di un altro giro resta fuori.
test('i sotto-agenti di un sotto-agente stanno accanto a lui: nel suo rapporto entrano quelli cominciati dentro le sue chiamate Agent', async () => {
  const base = cartellaTemporanea('filo-rapporto-nipoti-');
  try {
    const progetto = join(base, 'repo');
    mkdirSync(progetto);
    const config = join(base, 'config');
    const dir = join(config, 'projects', slugProgetto(progetto));
    const sub = join(dir, 'orch', 'subagents');
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(dir, 'orch.jsonl'), turnoDi('o1', T('00:00'), 30000, 50, 'orch') + '\n');
    // Un worker di un giro PRIMA: fuori da ogni finestra del worker che rilascia.
    writeFileSync(join(sub, 'agent-prima.jsonl'), turnoDi('p1', T('01:00'), 100000, 500, 'orch') + '\n');
    // Il worker che rilascia: chiama Agent alle 10:00, riceve il risultato alle 12:00, chiude alle 13:00.
    writeFileSync(join(sub, 'agent-worker.jsonl'), [
      assistant('w1', 'claude-opus-5', { input_tokens: 1000, output_tokens: 100 }, [{ type: 'tool_use', id: 'tA', name: 'Agent', input: {} }], T('10:00')),
      result('tA', 'fatto', T('12:00')),
      turnoDi('w2', T('13:00'), 1000, 100, 'orch'),
    ].join('\n') + '\n');
    // Il figlio: comincia alle 10:01, un milione di token (5 $ a tariffa opus).
    writeFileSync(join(sub, 'agent-figlio.jsonl'), [
      JSON.stringify({ type: 'user', timestamp: T('10:01'), sessionId: 'orch', message: { role: 'user', content: 'leggi tutto' } }),
      assistant('f1', 'claude-opus-5', { input_tokens: 1000000, output_tokens: 10 }, [], T('11:00')),
    ].join('\n') + '\n');
    // Un fratello di DOPO (un worker successivo): fuori dalla finestra.
    writeFileSync(join(sub, 'agent-dopo.jsonl'), turnoDi('d1', T('20:00'), 100000, 500, 'orch') + '\n');

    const rep = await generaRapporto({ transcript: join(sub, 'agent-worker.jsonl'), cwd: progetto, configDir: config, role: 'resolver' });
    assert.equal(rep.subagents, 1, 'la chiamata Agent del worker');
    assert.equal(rep.subagentRuns, 1, 'solo il figlio, non i fratelli degli altri giri');
    assert.equal(rep.turns, 3);
    assert.ok(rep.subagentCostUsd > 5 && rep.subagentCostUsd < 5.01, String(rep.subagentCostUsd));
    assert.ok(rep.costUsd > 5, String(rep.costUsd));
    // Senza una chiamata Agent nel transcript nessun fratello entra (era il caso del giro 2).
    const prima = await generaRapporto({ transcript: join(sub, 'agent-prima.jsonl'), cwd: progetto, configDir: config });
    assert.equal(prima.subagentRuns, 0);
  } finally { togliCartella(base); }
});

test('giro 6: il legame figlio → lanciatore si legge dal meta; il tempo resta un ripiego dichiarato; senza transcript indicato si risale al lanciatore', async () => {
  const base = cartellaTemporanea('filo-rapporto-meta-');
  try {
    const progetto = join(base, 'repo');
    mkdirSync(progetto);
    const config = join(base, 'config');
    const dir = join(config, 'projects', slugProgetto(progetto));
    const sub = join(dir, 'orch', 'subagents');
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(dir, 'orch.jsonl'), turnoDi('o1', T('00:00'), 30000, 50, 'orch') + '\n');
    // Il worker: chiama Agent alle 10:00, la risposta immediata «avviato» arriva alle 10:00:02, chiude alle 13:00.
    writeFileSync(join(sub, 'agent-worker.jsonl'), [
      assistant('w1', 'claude-opus-5', { input_tokens: 1000, output_tokens: 100 }, [{ type: 'tool_use', id: 'tA', name: 'Agent', input: {} }], T('00:00')),
      result('tA', 'Async agent launched successfully.', '2026-09-16T10:00:02.000Z'),
      turnoDi('w2', T('13:00'), 1000, 100, 'orch'),
    ].join('\n') + '\n');
    writeFileSync(join(sub, 'agent-worker.meta.json'), JSON.stringify({ agentType: 'routine-worker', toolUseId: 'toolu_w' }));
    // Il figlio in sottofondo: comincia DOPO la risposta immediata, e resta vivo dopo la chiusura del worker.
    writeFileSync(join(sub, 'agent-figlio.jsonl'), [
      JSON.stringify({ type: 'user', timestamp: '2026-09-16T10:00:03.000Z', sessionId: 'orch', message: { role: 'user', content: 'leggi tutto' } }),
      assistant('f1', 'claude-opus-5', { input_tokens: 1000000, output_tokens: 10 }, [], T('11:00')),
      turnoDi('f2', T('14:00'), 10, 10, 'orch'),
    ].join('\n') + '\n');
    writeFileSync(join(sub, 'agent-figlio.meta.json'), JSON.stringify({ agentType: 'Explore', toolUseId: 'tA', parentAgentId: 'worker' }));
    // Un nipote: figlio del figlio, fuori da ogni finestra del worker.
    writeFileSync(join(sub, 'agent-nipote.jsonl'), turnoDi('n1', T('20:00'), 200000, 10, 'orch') + '\n');
    writeFileSync(join(sub, 'agent-nipote.meta.json'), JSON.stringify({ parentAgentId: 'figlio' }));
    // Un fratello di un altro giro col meta: punta a un altro lanciatore, dentro la finestra o no non conta.
    writeFileSync(join(sub, 'agent-altro.jsonl'), [
      JSON.stringify({ type: 'user', timestamp: '2026-09-16T10:00:01.000Z', sessionId: 'orch', message: { role: 'user', content: 'altro giro' } }),
      turnoDi('a1', T('10:30'), 100000, 10, 'orch'),
    ].join('\n') + '\n');
    writeFileSync(join(sub, 'agent-altro.meta.json'), JSON.stringify({ parentAgentId: 'worker-di-prima' }));

    const rep = await generaRapporto({ transcript: join(sub, 'agent-worker.jsonl'), cwd: progetto, configDir: config, role: 'resolver' });
    assert.equal(rep.subagentRuns, 2, 'figlio e nipote dal meta; il fratello di un altro giro no');
    assert.ok(rep.subagentCostUsd > 5, String(rep.subagentCostUsd));
    assert.ok(!rep.notes.some((n) => /senza meta/.test(n)), 'col meta nessun ripiego dichiarato');

    // Senza transcript indicato: il più recente è il figlio (14:00), ma il rapporto è del lanciatore.
    const scelto = trovaTranscript({ cwd: progetto, configDir: config, env: {} });
    assert.equal(resolve(scelto.file), resolve(join(sub, 'agent-worker.jsonl')));

    // Ripiego dal tempo: un figlio SENZA meta dentro la finestra entra, e il rapporto lo dice.
    writeFileSync(join(sub, 'agent-orfano.jsonl'), [
      JSON.stringify({ type: 'user', timestamp: '2026-09-16T10:00:01.000Z', sessionId: 'orch', message: { role: 'user', content: 'senza meta' } }),
      turnoDi('x1', T('10:10'), 1000, 10, 'orch'),
    ].join('\n') + '\n');
    const conOrfano = await generaRapporto({ transcript: join(sub, 'agent-worker.jsonl'), cwd: progetto, configDir: config, role: 'resolver' });
    assert.equal(conOrfano.subagentRuns, 3);
    assert.ok(conOrfano.notes.some((n) => /agent-orfano\.jsonl senza meta/.test(n) && /tempo/.test(n)), conOrfano.notes.join(' | '));
  } finally { togliCartella(base); }
});

test('giro 6: la data della prima riga si trova anche oltre i 64 KB di compito', async () => {
  const base = cartellaTemporanea('filo-rapporto-lungo-');
  try {
    const { primoTimestampMs } = await import('../../scripts/session-report.mjs');
    const p = join(base, 'agent-x.jsonl');
    writeFileSync(p, JSON.stringify({ type: 'user', message: { role: 'user', content: 'x'.repeat(200_000) }, timestamp: T('05:00') }) + '\n');
    assert.equal(primoTimestampMs(p), Date.parse(T('05:00')));
    const senza = join(base, 'agent-y.jsonl');
    writeFileSync(senza, 'niente\n{"type":"user"}\n');
    assert.ok(Number.isNaN(primoTimestampMs(senza)));
  } finally { togliCartella(base); }
});

// Il thread principale di una routine: due worker chiusi, un rilascio fatto
// dall'orchestratore per un worker morto, il worker che sta rilasciando adesso.
const H = (s) => `2026-10-07T${s}.000Z`;
const orch = (id, ts, { cw = 0, cr = 0, out = 10, tool = null } = {}) => JSON.stringify({
  type: 'assistant', timestamp: ts, sessionId: 'orch',
  message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 0, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: out }, content: tool ? [tool] : [{ type: 'text', text: id }] },
});
const fine = (id, ts) => JSON.stringify({ type: 'user', timestamp: ts, sessionId: 'orch', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'fatto' }] } });
const PRINCIPALE = [
  orch('o1', H('09:00:00'), { cw: 30000 }),
  orch('o2', H('09:01:00'), { cr: 30000, tool: { type: 'tool_use', id: 'ag1', name: 'Agent', input: {} } }),
  fine('ag1', H('09:30:00')),
  orch('o3', H('09:30:10'), { cr: 31000, cw: 2000 }),
  orch('o4', H('09:31:00'), { cr: 33000, tool: { type: 'tool_use', id: 'ag2', name: 'Agent', input: {} } }),
  fine('ag2', H('11:00:00')),
  // il worker 2 è morto: rilascia l'orchestratore, e quel turno sta nel rapporto di allora
  orch('o5', H('11:00:30'), { cw: 34000, tool: { type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'node scripts/routine-channel.mjs release abc --role orchestrator' } } }),
  fine('b1', H('11:01:00')),
  orch('o6', H('11:02:00'), { cr: 34000, cw: 1000 }),
  orch('o7', H('11:03:00'), { cr: 35000, tool: { type: 'tool_use', id: 'ag3', name: 'Agent', input: {} } }),
];

test('finestra dell\'orchestratore: dal rilascio (o dalla fine del worker) di prima alla chiamata Agent aperta', () => {
  const f = finestraOrchestratore(PRINCIPALE);
  const ids = f.righe.map((l) => JSON.parse(l).message.id).filter(Boolean);
  assert.deepEqual(ids, ['o6', 'o7']);
  assert.equal(f.attesaPrimaS, 90, 'da o5 a o6');
  // Primo worker della sessione: tutto dall'inizio fino alla sua chiamata.
  const primo = finestraOrchestratore(PRINCIPALE.slice(0, 2));
  assert.deepEqual(primo.righe.map((l) => JSON.parse(l).message.id), ['o1', 'o2']);
  // Secondo worker: dopo la fine del primo, col turno che riscalda la cache dopo 29 minuti.
  const secondo = finestraOrchestratore(PRINCIPALE.slice(0, 5));
  assert.deepEqual(secondo.righe.map((l) => JSON.parse(l).message.id).filter(Boolean), ['o3', 'o4']);
  assert.equal(secondo.attesaPrimaS, 1750);
});

test('il rilascio dell\'orchestratore chiude la finestra comunque sia scritto il comando', () => {
  const ids = (righe) => finestraOrchestratore(righe).righe.map((l) => JSON.parse(l).message.id).filter(Boolean);
  const conComando = (command) => PRINCIPALE.map((l) => {
    const e = JSON.parse(l);
    if (e.message && e.message.id === 'o5') e.message.content[0].input.command = command;
    return JSON.stringify(e);
  });
  // In cloud il preflight consegna gli strumenti col percorso intero fra virgolette (#1116, giro 4).
  for (const c of [
    'node "/tmp/filo tools/scripts/routine-channel.mjs" release abc --role orchestrator',
    "FILO_ROUTINE=1 node '/tmp/t/scripts/routine-channel.mjs' release abc --role orchestrator",
    'cd /repo && node C:\\filo\\scripts\\routine-channel.mjs release abc',
  ]) {
    assert.ok(eRilascio(c), c);
    assert.deepEqual(ids(conComando(c)), ['o6', 'o7'], c);
  }
  for (const c of ['node scripts/routine-channel.mjs ticket x --json', 'grep -n "routine-channel.mjs release" x.md', 'node scripts/routine-channel.mjs.bak release abc']) {
    assert.equal(eRilascio(c), false, c);
  }
});

test('il rapporto del worker porta a parte i turni dell\'orchestratore, e la cache riscaldata', async () => {
  const base = cartellaTemporanea('filo-rapporto-orch-');
  try {
    const progetto = join(base, 'repo');
    mkdirSync(progetto);
    const config = join(base, 'config');
    const dir = join(config, 'projects', slugProgetto(progetto));
    const sub = join(dir, 'orch', 'subagents');
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(dir, 'orch.jsonl'), PRINCIPALE.join('\n') + '\n');
    // Il worker: un comando lungo fa scadere la cache a 5 minuti e il terzo turno riscrive quasi tutto.
    const w = (id, ts, cw, cr) => JSON.stringify({ type: 'assistant', timestamp: ts, sessionId: 'w3', message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 0, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: 100 }, content: [{ type: 'text', text: id }] } });
    writeFileSync(join(sub, 'agent-w3.jsonl'), [w('a1', H('11:03:10'), 40000, 0), w('a2', H('11:04:00'), 1000, 40000), w('a3', H('11:20:00'), 38000, 3000)].join('\n') + '\n');
    const t = Date.now() / 1000;
    utimesSync(join(dir, 'orch.jsonl'), t - 60, t - 60);
    const rep = await generaRapporto({ role: 'verifier', cwd: progetto, configDir: config });
    assert.equal(rep.sessionId, 'w3');
    assert.equal(rep.rewarmTurns, 1, 'a3 scrive 38.000 e ne legge 3.000');
    assert.equal(rep.rewarmTokens, 38000);
    assert.equal(rep.coldTurns, 0, 'la definizione vecchia (lettura zero) non lo vedeva');
    assert.equal(rep.maxContextTokens, 41000);
    const o = rep.orchestrator;
    assert.equal(o.turns, 2);
    assert.deepEqual(o.tokens, { input: 0, cacheRead: 69000, cacheWrite: 1000, output: 20 });
    assert.equal(o.costUsd, Math.round(((69000 * 0.2 + 1000 * 5 + 20 * 20) / 1e6) * 10000) / 10000);
    assert.equal(o.attesaPrimaS, 90);
    assert.equal(o.maxContextTokens, 35000);
    assert.equal(rep.costUsd, 0.4096, 'costUsd resta quello del worker, senza l’orchestratore');
    assert.match(riassunto(rep)[3], /orchestratore \$/);
    assert.doesNotMatch(riassunto(rep)[3], /oltre/, 'tutto Opus 5.5: nessuna soglia');
  } finally { togliCartella(base); }
});

test('orchestratore su Haiku 5.5: prezzato col suo listino, e le sue richieste oltre soglia a parte da quelle del worker', async () => {
  const base = cartellaTemporanea('filo-rapporto-orch-haiku-');
  try {
    const progetto = join(base, 'repo');
    mkdirSync(progetto);
    const config = join(base, 'config');
    const dir = join(config, 'projects', slugProgetto(progetto));
    const sub = join(dir, 'orch', 'subagents');
    mkdirSync(sub, { recursive: true });
    const riga = (id, model, ts, { cw = 0, cr = 0, out = 10, tool = null } = {}) => JSON.stringify({
      type: 'assistant', timestamp: ts, sessionId: id.startsWith('h') ? 'orch' : 'w4',
      message: { id, model, usage: { input_tokens: 0, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: out }, content: tool ? [tool] : [{ type: 'text', text: id }] },
    });
    const H55 = 'claude-haiku-5-5';
    writeFileSync(join(dir, 'orch.jsonl'), [
      riga('h1', H55, H('09:00:00'), { cw: 30000 }),
      riga('h2', H55, H('09:01:00'), { cr: 30000, tool: { type: 'tool_use', id: 'ag1', name: 'Agent', input: {} } }),
      fine('ag1', H('09:30:00')),
      riga('h3', H55, H('09:30:10'), { cr: 120000, cw: 2000 }),
      riga('h4', H55, H('09:31:00'), { cr: 40000, tool: { type: 'tool_use', id: 'ag2', name: 'Agent', input: {} } }),
    ].join('\n') + '\n');
    writeFileSync(join(sub, 'agent-w4.jsonl'), [
      riga('w1', H55, H('09:32:00'), { cw: 110000 }),
      riga('w2', 'claude-sonnet-5-5', H('09:33:00'), { cr: 150000 }),
    ].join('\n') + '\n');
    const t = Date.now() / 1000;
    utimesSync(join(dir, 'orch.jsonl'), t - 60, t - 60);
    const rep = await generaRapporto({ role: 'resolver', cwd: progetto, configDir: config });
    assert.equal(rep.sessionId, 'w4');
    const o = rep.orchestrator;
    assert.equal(o.turns, 2, 'h3 e h4: la finestra dalla fine del worker di prima');
    // h3 passa la soglia (122.000): 120.000·0,05 + 2000·0,625 + 10·2,50 = 7275; h4 no: 40.000·0,01 + 10·0,50 = 405.
    // A tariffa Haiku 4.5 sarebbe uscito 0,0186.
    assert.equal(o.costUsd, 0.0077);
    assert.deepEqual(o.oltreSoglia, { 'claude-haiku-5-5': 1 });
    // w1: 110.000·0,625 + 10·2,50 = 68.775; w2 (Sonnet 5.5, lineare): 150.000·0,1 + 10·10 = 15.100.
    assert.equal(rep.costUsd, Math.round(((68775 + 15100) / 1e6) * 10000) / 10000);
    assert.deepEqual(rep.oltreSoglia, { 'claude-haiku-5-5': 1 });
    assert.ok(!rep.notes.some((n) => /sconosciuto/.test(n)), JSON.stringify(rep.notes));
    assert.match(riassunto(rep)[3], /orchestratore \$0\.0077 \([^)]*oltre soglia: claude-haiku-5-5 1\)/);
    assert.match(riassunto(rep)[3], /richieste oltre la soglia del prompt: claude-haiku-5-5 1$/);
  } finally { togliCartella(base); }
});

test('orchestratore in modalità veloce: costa la sua tariffa, e la nota di una tariffa di ripiego arriva nel rapporto del worker', async () => {
  const base = cartellaTemporanea('filo-rapporto-orch-veloce-');
  try {
    const progetto = join(base, 'repo');
    mkdirSync(progetto);
    const config = join(base, 'config');
    const dir = join(config, 'projects', slugProgetto(progetto));
    const sub = join(dir, 'orch', 'subagents');
    mkdirSync(sub, { recursive: true });
    const riga = (id, model, ts, tool = null) => JSON.stringify({
      type: 'assistant', timestamp: ts, sessionId: id.startsWith('o') ? 'orch' : 'w5',
      message: { id, model, usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1000000, speed: 'fast' }, content: tool ? [tool] : [{ type: 'text', text: id }] },
    });
    writeFileSync(join(dir, 'orch.jsonl'), [
      riga('o1', 'claude-sonnet-5-5', H('09:00:00')),
      riga('o2', 'claude-opus-5-5', H('09:01:00'), { type: 'tool_use', id: 'ag1', name: 'Agent', input: {} }),
    ].join('\n') + '\n');
    writeFileSync(join(sub, 'agent-w5.jsonl'), riga('w1', 'claude-opus-5-5', H('09:02:00')) + '\n');
    const t = Date.now() / 1000;
    utimesSync(join(dir, 'orch.jsonl'), t - 60, t - 60);
    const rep = await generaRapporto({ role: 'resolver', cwd: progetto, configDir: config });
    assert.equal(rep.sessionId, 'w5');
    assert.equal(rep.costUsd, 40, 'un milione in uscita su Opus 5.5 veloce: 40 $');
    assert.equal(rep.orchestrator.costUsd, 60, 'Sonnet 5.5 veloce, non a listino, al doppio (20 $) più Opus 5.5 veloce (40 $)');
    assert.deepEqual(rep.notes.filter((n) => /velocità/.test(n)),
      ['orchestratore: velocità «fast» non a listino per «claude-sonnet-5-5»: 1 turno calcolato a 2× la tariffa Sonnet 5.5']);
    assert.match(riassunto(rep)[4], /note: .*orchestratore: velocità «fast»/);
    // Il rapporto non dice i modelli dell'orchestratore: la sua divisione arriva al conto del mattino solo dalla nota (#2123.1).
    assert.ok(rep.notes.includes('orchestratore: spesa per modello: claude-sonnet-5-5 20.0000 $ in 1 turni; claude-opus-5-5 40.0000 $ in 1 turni'), JSON.stringify(rep.notes));
    const spedito = JSON.parse(JSON.stringify(registrazioniDelRapporto(rep).report));
    const c = contoSessioni([{ ticket: 'tkt', role: 'resolver', report: spedito }]);
    assert.deepEqual(c.perModello, [
      { modello: 'claude-opus-5-5', usd: 80, biglietti: 1 },
      { modello: 'claude-sonnet-5-5', usd: 20, biglietti: 1 },
    ]);
    assert.deepEqual(c.senzaDettaglio, { usd: 0, parti: 0 }, 'niente spesa dell’orchestratore sotto «senza la divisione per modello»');
  } finally { togliCartella(base); }
});

// Worker in sottofondo (il default di Claude Code): la chiamata riceve subito
// «Async agent launched», la fine arriva come notifica in più forme.
const lanciato = (id, ts) => JSON.stringify({ type: 'user', timestamp: ts, sessionId: 'orch', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text: 'Async agent launched successfully.\nagentId: x' }] }] } });
const notifica = (id) => `<task-notification>\n<task-id>x</task-id>\n<tool-use-id>${id}</tool-use-id>\n<status>completed</status>\n</task-notification>`;
const SOTTOFONDO = [
  orch('s1', H('10:00:00'), { cw: 30000 }),
  orch('s2', H('10:00:50'), { cr: 30000, tool: { type: 'tool_use', id: 'bg1', name: 'Agent', input: {} } }),
  lanciato('bg1', H('10:00:53')),
  orch('s3', H('10:01:00'), { cr: 30500 }),
  JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: H('11:31:05'), content: notifica('bg1') }),
  JSON.stringify({ type: 'attachment', timestamp: H('11:31:05'), attachment: { type: 'queued_command', prompt: notifica('bg1') } }),
  JSON.stringify({ type: 'user', timestamp: H('11:31:06'), message: { role: 'user', content: notifica('bg1') } }),
  orch('s4', H('11:31:10'), { cw: 32000 }),
  orch('s5', H('11:31:20'), { cr: 32000 }),
  orch('s6', H('11:31:50'), { cr: 32500, tool: { type: 'tool_use', id: 'bg2', name: 'Agent', input: {} } }),
  lanciato('bg2', H('11:31:53')),
  orch('s7', H('11:32:00'), { cr: 33000 }),
];

test('worker in sottofondo: la finestra va dalla notifica del worker di prima a adesso, con l\'attesa vera e la cache riscritta', async () => {
  const ids = (f) => f.righe.map((l) => JSON.parse(l)).filter((e) => e.type === 'assistant').map((e) => e.message.id);
  const primo = finestraOrchestratore(SOTTOFONDO.slice(0, 4));
  assert.deepEqual(ids(primo), ['s1', 's2', 's3'], 'il turno d\'attesa dopo il lancio è del primo worker');
  const secondo = finestraOrchestratore(SOTTOFONDO);
  assert.deepEqual(ids(secondo), ['s4', 's5', 's6', 's7']);
  assert.equal(secondo.attesaPrimaS, 5410, 'da s3 a s4: un\'ora e mezza ferma, la cache a un\'ora è scaduta');
  assert.equal(secondo.contestoPrima, 30500, 'il contesto di s3');
  const r = await analizzaRighe(secondo.righe, { role: 'orchestrator', contestoPrima: secondo.contestoPrima });
  assert.equal(r.rewarmTurns, 1, 's4 riscrive la cache');
  // Il lancio in primo piano, a parità di passi, dà la stessa finestra.
  const primoPiano = SOTTOFONDO.filter((l) => !l.includes('Async agent') && !l.includes('task-notification'));
  primoPiano.splice(3, 0, fine('bg1', H('11:31:05')));
  assert.deepEqual(ids(finestraOrchestratore(primoPiano.slice(0, -1))), ['s4', 's5', 's6']);
});

test('worker in sottofondo: la notifica si riconosce anche dal solo task-id; una che non lo nomina non lo chiude', () => {
  const ids = (f) => f.righe.map((l) => JSON.parse(l)).filter((e) => e.type === 'assistant').map((e) => e.message.id);
  const soloTask = SOTTOFONDO.map((l) => l.split('<tool-use-id>bg1</tool-use-id>').join(''));
  assert.deepEqual(ids(finestraOrchestratore(soloTask)), ['s4', 's5', 's6', 's7'], 'agentId: x del lancio = task-id della notifica');
  // Mentre il primo worker lavora arrivano notifiche d'altri: un comando (col suo tool-use-id), l'evento di un
  // Monitor (solo il suo task-id), la fine di un artefatto osservato (nessun id), e un turno che nomina le notifiche.
  const altrui = [
    JSON.stringify({ type: 'user', timestamp: H('10:30:00'), message: { role: 'user', content: '<task-notification>\n<tool-use-id>toolu_bash</tool-use-id>\n</task-notification>' } }),
    JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: H('10:40:00'), content: '<task-notification>\n<task-id>bmonitor1</task-id>\n<summary>Monitor event: "finish"</summary>\n<event>EXIT 1</event>\n</task-notification>' }),
    JSON.stringify({ type: 'attachment', timestamp: H('10:50:00'), attachment: { type: 'queued_command', prompt: '<task-notification>\n<task-type>artifact-watch-lifecycle</task-type>\n<summary>Stopped watching</summary>\n</task-notification>' } }),
    orch('s3b', H('11:00:00'), { cr: 31000 }).replace('"content":[', '"content":[{"type":"text","text":"aspetto la <task-notification> del worker"},'),
  ];
  const conAltrui = SOTTOFONDO.slice(0, 4).concat(altrui);
  assert.deepEqual(ids(finestraOrchestratore(conAltrui)), ['s1', 's2', 's3', 's3b'], 'il primo worker è ancora al lavoro');
  const tutte = SOTTOFONDO.slice(0, 4).concat(altrui, SOTTOFONDO.slice(4));
  const f = finestraOrchestratore(tutte);
  assert.deepEqual(ids(f), ['s4', 's5', 's6', 's7']);
  // Lo stesso con le notifiche d'altri mentre lavora il SECONDO worker: i turni prima del suo lancio restano suoi.
  const dopo = SOTTOFONDO.concat(altrui.slice(1, 3));
  assert.deepEqual(ids(finestraOrchestratore(dopo)), ['s4', 's5', 's6', 's7']);
  assert.equal(finestraOrchestratore(dopo).attesaPrimaS, 5410);
});

test('una notifica citata nel risultato di uno strumento, o un id nel rapporto riportato, non chiude il worker', () => {
  const ids = (f) => f.righe.map((l) => JSON.parse(l)).filter((e) => e.type === 'assistant').map((e) => e.message.id);
  const citata = JSON.stringify({ type: 'user', timestamp: H('10:30:00'), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_read', content: notifica('bg1') }] } });
  const riportato = JSON.stringify({ type: 'queue-operation', operation: 'enqueue', timestamp: H('10:40:00'), content: '<task-notification>\n<task-id>altro</task-id>\n<tool-use-id>toolu_altro</tool-use-id>\n<summary>Agent finished</summary>\n<result>ho visto <tool-use-id>bg1</tool-use-id></result>\n</task-notification>' });
  const righe = SOTTOFONDO.slice(0, 4).concat(citata, riportato, orch('s3b', H('11:00:00'), { cr: 31000 }));
  assert.deepEqual(ids(finestraOrchestratore(righe)), ['s1', 's2', 's3', 's3b']);
});

test('una richiesta fallita («<synthetic>») dopo la fine del worker non accorcia l\'attesa: la cache l\'ha toccata solo il turno vero', () => {
  const sintetico = JSON.stringify({ type: 'assistant', timestamp: H('11:31:08'), sessionId: 'orch', message: { id: 'syn', model: '<synthetic>', usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text: 'API Error' }] } });
  const righe = SOTTOFONDO.slice(0, 7).concat(sintetico, orch('s4', H('12:20:00'), { cw: 32000 }));
  assert.equal(finestraOrchestratore(righe).attesaPrimaS, 8340, 'da s3 alle 10:01 a s4 alle 12:20, non fino alla richiesta fallita');
});

test('il turno che rilascia e chiama anche altro, su più righe, resta tutto nella finestra di prima', () => {
  const riga = (ts, tool) => JSON.parse(orch('o5', ts, { cw: 34000, tool }));
  const righe = PRINCIPALE.slice(0, 6).concat(
    JSON.stringify(riga(H('11:00:30'), { type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'node scripts/routine-channel.mjs release abc --role orchestrator' } })),
    JSON.stringify(riga(H('11:00:31'), { type: 'tool_use', id: 'b2', name: 'Bash', input: { command: 'node scripts/dispatch.mjs --linea-principale' } })),
    fine('b1', H('11:01:00')), fine('b2', H('11:01:01')),
    PRINCIPALE[8], PRINCIPALE[9],
  );
  const f = finestraOrchestratore(righe);
  assert.deepEqual(f.righe.map((l) => JSON.parse(l).message.id).filter(Boolean), ['o6', 'o7']);
  assert.equal(f.attesaPrimaS, 89, 'dall\'ultima riga di o5 a o6');
});

test('worker morto: il rilascio dell\'orchestratore parte dalla fine del worker di prima, non dal biglietto', async () => {
  const base = cartellaTemporanea('filo-rapporto-morto-');
  try {
    const file = join(base, 'orch.jsonl');
    const righe = SOTTOFONDO.slice(0, 7).concat(
      orch('s4', H('11:31:10'), { cw: 32000 }),
      // il biglietto del worker che morirà
      orch('s5', H('11:31:30'), { cr: 32000, tool: { type: 'tool_use', id: 'tk', name: 'Bash', input: { command: 'node scripts/routine-channel.mjs ticket x --json' } } }),
      orch('s6', H('11:31:50'), { cr: 32500, tool: { type: 'tool_use', id: 'bg2', name: 'Agent', input: {} } }),
      lanciato('bg2', H('11:31:53')),
      orch('s7', H('11:32:00'), { cr: 33000 }),
      JSON.stringify({ type: 'user', timestamp: H('11:40:00'), message: { role: 'user', content: notifica('bg2') } }),
      orch('s8', H('11:40:05'), { cr: 33000, tool: { type: 'tool_use', id: 'rel', name: 'Bash', input: { command: 'node scripts/routine-channel.mjs release tkt --role orchestrator' } } }),
    );
    writeFileSync(file, righe.join('\n') + '\n');
    const rep = await generaRapporto({ transcript: file, role: 'orchestrator', since: H('11:31:30') });
    assert.equal(rep.turns, 5, 's4 (fra la fine del worker di prima e il biglietto), s5, s6, s7, s8');
    assert.equal(rep.rewarmTurns, 1, 's4 riscrive la cache dopo l\'attesa');
    // Un ruolo che non è l'orchestratore resta dal biglietto.
    const worker = await generaRapporto({ transcript: file, role: 'verifier', since: H('11:31:30') });
    assert.equal(worker.turns, 4);
  } finally { togliCartella(base); }
});

test('worker morto prima di dispatch: il rilascio dell\'orchestratore conta dal suo biglietto, non dal marcatore del worker di prima', async () => {
  const base = cartellaTemporanea('filo-rapporto-marcatore-');
  try {
    const sess = join(base, 'orch.jsonl');
    const sub = join(base, 'orch', 'subagents');
    mkdirSync(sub, { recursive: true });
    const righe = SOTTOFONDO.slice(0, 7).concat(
      orch('s4', H('11:31:10'), { cw: 32000 }),
      orch('s5', H('11:31:30'), { cr: 32000, tool: { type: 'tool_use', id: 'tk', name: 'Bash', input: { command: 'node scripts/routine-channel.mjs ticket x --json' } } }),
      JSON.stringify({ type: 'user', timestamp: H('11:31:31'), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tk', content: '{"ticket":"tkt-due","role":"verifier"}' }] } }),
      orch('s6', H('11:31:50'), { cr: 32500, tool: { type: 'tool_use', id: 'bg2', name: 'Agent', input: {} } }),
      lanciato('bg2', H('11:31:53')),
      JSON.stringify({ type: 'user', timestamp: H('11:32:10'), message: { role: 'user', content: notifica('bg2') } }),
      orch('s8', H('11:32:20'), { cr: 33000, tool: { type: 'tool_use', id: 'rel', name: 'Bash', input: { command: 'node scripts/routine-channel.mjs release tkt-due --role orchestrator' } } }),
    );
    writeFileSync(sess, righe.join('\n') + '\n');
    // Il worker 1 ha preso il suo biglietto alle 10:01 (marcatore di dispatch) e il suo costo è già nel suo rilascio.
    writeFileSync(join(sub, 'agent-w1.jsonl'), [orch('w1a', H('10:01:10'), { cw: 25000 }), orch('w1b', H('11:30:00'), { cr: 25000, out: 1000 })].join('\n') + '\n');
    const rep = await generaRapporto({ transcript: sess, role: 'orchestrator', ticket: 'tkt-due', since: H('10:01:05') });
    assert.equal(rep.turns, 4, 's4, s5, s6, s8: né s1–s3 né i turni del worker 1, già nel rapporto del suo biglietto');
    assert.equal(rep.subagentCostUsd, 0);
    assert.equal(rep.rewarmTurns, 1, 's4 riscrive la cache dopo l\'attesa');
    // Senza il momento del biglietto, dall'ultimo confine e con la nota: mai dall'inizio della sessione.
    const senza = await generaRapporto({ transcript: sess, role: 'orchestrator', ticket: 'altro', since: '' });
    assert.equal(senza.turns, 1);
    assert.ok(senza.notes.some((n) => /momento del biglietto non trovato/.test(n)), senza.notes.join(' | '));
  } finally { togliCartella(base); }
});

test('il marcatore di un altro biglietto non dà il momento del rilascio', async () => {
  const { readTicketSince } = await import('../../scripts/lib/routine-ticket.mjs');
  const base = cartellaTemporanea('filo-marcatore-altro-');
  try {
    mkdirSync(join(base, '.claude'), { recursive: true });
    const since = new Date(Date.now() - 60000).toISOString();
    writeFileSync(join(base, '.claude', 'routine-ticket.json'), JSON.stringify({ ticket: 'uno', since }));
    assert.equal(readTicketSince(base, { ticket: 'uno' }), since);
    assert.equal(readTicketSince(base, { ticket: 'due' }), '');
    assert.equal(readTicketSince(base), since);
  } finally { togliCartella(base); }
});

// #882: chi confronta costi di prima e di dopo un cambio di prezzi deve vedere dove sta il salto.
test('ogni rapporto porta la versione del listino, e un prezzo cambiato senza nuova versione è rosso', async () => {
  const { LISTINO, VERSIONI, VELOCE, VELOCE_RIPIEGO } = await import('../../scripts/session-report.mjs');
  const { createHash } = await import('node:crypto');
  // Cambiando PREZZI, VERSIONI o i moltiplicatori della modalità veloce: LISTINO va alla data del nuovo listino, e qui si aggiunge la sua impronta.
  const IMPRONTE = { '2026-10-06': '13fddb51dfc48202', '2026-12-10': '1b7e98a0125b66a9', '2026-12-27': 'c0860170b0893072' };
  const impronta = createHash('sha256').update(JSON.stringify({ p: PREZZI, v: VERSIONI, f: VELOCE, fr: VELOCE_RIPIEGO })).digest('hex').slice(0, 16);
  assert.equal(IMPRONTE[LISTINO], impronta, `listino cambiato (impronta ${impronta}) senza una versione nuova in LISTINO`);
  assert.equal(rapportoVuoto().listino, LISTINO);
  const rep = await analizzaRighe([assistant('a', 'claude-opus-5-5', { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 }, [], T('00:00'))], { role: 'resolver' });
  assert.equal(rep.listino, LISTINO, 'anche il rapporto di una sessione vera');
  assert.match(riassunto(rep)[3], new RegExp(`listino ${LISTINO}`));
  const senza = await generaRapporto({ transcript: join(cartellaTemporanea(), 'non-esiste.jsonl'), role: 'resolver' });
  assert.equal(senza.listino, LISTINO, 'anche il rapporto minimo, senza transcript');
});

test('una sessione partita sopra i cloni: il transcript si trova dall’id della sessione (#1761)', () => {
  const casa = cartellaTemporanea('filo-rapporto-sopra-');
  try {
    const config = join(casa, 'claude');
    const lavoro = join(casa, 'lavoro');
    mkdirSync(lavoro, { recursive: true });
    const cartella = join(config, 'projects', slugProgetto(resolve(join(casa, 'sopra'))));
    mkdirSync(cartella, { recursive: true });
    const id = '44c316b4-5439-5fcd-9342-9194c06de00c';
    const file = join(cartella, `${id}.jsonl`);
    writeFileSync(file, RIGHE.join('\n'), 'utf8');
    assert.equal(trovaTranscript({ cwd: lavoro, configDir: config, env: {} }).file, '', 'dalla cartella di lavoro sola non si vede');
    assert.equal(trovaTranscript({ cwd: lavoro, configDir: config, env: { CLAUDE_CODE_SESSION_ID: id } }).file, file);
    for (const strano of ['../sopra', 'a/b', ' ', `${id}.jsonl`]) {
      assert.equal(trovaTranscript({ cwd: lavoro, configDir: config, env: { CLAUDE_CODE_SESSION_ID: strano } }).file, '', strano);
    }
  } finally { togliCartella(casa); }
});

// ─── SPEC-MANUTENTORE § 6: strumenti falliti e attese, dal transcript ─────────

const { ELENCO_MAX_BYTE, rigaErrore, rigaPulita, stringiElenchi } = await import('../../scripts/session-report.mjs');
const U1 = { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1 };
const chiama = (id, ts, name, input) => assistant(`m-${id}`, 'claude-opus-5-5', U1, [{ type: 'tool_use', id, name, input }], ts);
// Una stringa finta con la forma di un biglietto (43 caratteri senza spazi).
const FINTO_BIGLIETTO = 'FINTObigliettoPerLaProva_0000000000000000000';

test('i falliti dicono strumento, errore in una riga e cosa è successo dopo; le attese sopra 30 s cosa e quanto', async () => {
  const unit = { command: 'npm run test:unit', description: 'Run unit tests' };
  const rep = await analizzaRighe([
    chiama('a1', T('00:00'), 'Bash', unit),
    result('a1', `Exit code 1\n\nnot ok 3 - il biglietto ${FINTO_BIGLIETTO} scaduto\nseconda riga`, T('00:40'), true),
    chiama('a2', T('00:41'), 'Bash', unit),
    result('a2', 'ok', T('04:41')),
    chiama('a3', T('04:42'), 'Read', { file_path: '/x/manca.js' }),
    result('a3', '<tool_use_error>File does not exist.</tool_use_error>', T('04:43'), true),
    chiama('a4', T('04:44'), 'Bash', { command: 'ls', description: 'List files' }),
    result('a4', 'ok', T('04:45')),
    chiama('a5', T('04:46'), 'Bash', { command: 'git push' }),
    result('a5', 'Permission denied', T('04:47'), true),
  ], { role: 'resolver' });
  assert.deepEqual(rep.falliti, [
    { strumento: 'Bash', cosa: 'Run unit tests', errore: 'exit 1: not ok 3 - il biglietto […] scaduto', dopo: 'riprovato uguale' },
    { strumento: 'Read', errore: 'File does not exist.', dopo: 'Bash: List files' },
    { strumento: 'Bash', cosa: 'git push', errore: 'Permission denied', dopo: 'niente: la sessione finisce lì' },
  ]);
  assert.deepEqual(rep.attese, [
    { strumento: 'Bash', cosa: 'Run unit tests', s: 240 },
    { strumento: 'Bash', cosa: 'Run unit tests', s: 40 },
  ], 'dalla più lunga; quelle da un secondo non ci sono');
  assert.equal(rep.atteseOltre30, 2);
  assert.equal(rep.tools.errors, 3);
  assert.deepEqual(rep.notes, [], 'niente tagliato, niente nota');
  assert.match(riassunto(rep)[4], /attese oltre 30 s 2/);
  // Un comando ripetuto con altre parole è un'altra strada, e lo si dice.
  const diverso = await analizzaRighe([
    chiama('b1', T('00:00'), 'Bash', unit),
    result('b1', 'Exit code 2', T('00:01'), true),
    chiama('b2', T('00:02'), 'Bash', { command: 'npm run test:unit -- --solo x', description: 'Run one unit test' }),
  ]);
  assert.deepEqual(diverso.falliti, [{ strumento: 'Bash', cosa: 'Run unit tests', errore: 'exit 2', dopo: 'riprovato diverso: Run one unit test' }]);
});

test('gli elenchi stanno nel budget e il taglio si dice coi conti interi; i sotto-agenti si sommano', async () => {
  const righe = [];
  for (let i = 0; i < 260; i++) {
    const ora = `2026-09-16T1${Math.floor(i / 60)}:${String(i % 60).padStart(2, '0')}`;
    righe.push(chiama(`f${i}`, `${ora}:00.000Z`, 'Bash', { command: `x${i}`, description: `passo ${i}` }));
    righe.push(result(`f${i}`, `errore numero ${i} ${'parola '.repeat(40)}`, `${ora}:${String(31 + (i % 28)).padStart(2, '0')}.000Z`, true));
  }
  const rep = await analizzaRighe(righe);
  assert.equal(rep.tools.errors, 260);
  assert.equal(rep.atteseOltre30, 260);
  assert.equal(rep.falliti.length, 200, 'il tetto del server, non uno più stretto');
  assert.ok(Buffer.byteLength(JSON.stringify(rep.falliti)) <= ELENCO_MAX_BYTE);
  assert.ok(Buffer.byteLength(JSON.stringify(rep.attese)) <= ELENCO_MAX_BYTE);
  assert.ok(rep.falliti.every((f) => f.errore.length <= 120), 'un errore resta una riga corta');
  assert.equal(rep.falliti[0].errore.startsWith('errore numero 0 '), true, 'i falliti in ordine di tempo');
  assert.equal(rep.attese[0].s, 58, 'le attese dalla più lunga');
  assert.ok(rep.notes.includes(`strumenti falliti 260, elencati i primi ${rep.falliti.length}`));
  assert.ok(rep.notes.includes(`attese oltre 30 s 260, elencate le ${rep.attese.length} più lunghe`));

  const madre = rapportoVuoto();
  madre.attese = [{ strumento: 'Bash', cosa: 'corta', s: 31 }];
  madre.atteseOltre30 = 1;
  sommaSottoAgente(madre, rep);
  assert.equal(madre.atteseOltre30, 261);
  assert.equal(madre.attese[0].s, 58);
  assert.equal(madre.notes.filter((n) => /^attese oltre/.test(n)).length, 1, 'una nota sola, coi conti sommati');
  assert.ok(madre.notes.includes(`attese oltre 30 s 261, elencate le ${madre.attese.length} più lunghe`));
  assert.equal(madre.notes.some((n) => /^sotto-agente: (strumenti falliti|attese oltre)/.test(n)), false);
});

// #2303: un worker fermo su un limite di frequenza del fornitore non chiama strumenti; l'attesa che Claude Code dichiara
// prima di ritentare sta fra le attese, e arriva al biglietto come le altre.
test('le attese dichiarate dal fornitore sopra 30 s stanno fra le attese, e arrivano al biglietto', async () => {
  const errore = (ts, retryInMs, retryAttempt) => JSON.stringify({ type: 'system', subtype: 'api_error', level: 'error', timestamp: ts, retryInMs, retryAttempt, maxRetries: 10 });
  const rep = await analizzaRighe([
    chiama('f1', T('00:00'), 'Bash', { command: 'ls', description: 'List files' }),
    result('f1', 'ok', T('00:01')),
    errore(T('00:02'), 5000, 1),
    errore(T('00:08'), 1_200_000, 2),
    JSON.stringify({ type: 'system', subtype: 'api_error', timestamp: T('00:09') }),
  ], { role: 'compito' });
  assert.deepEqual(rep.attese, [{ strumento: 'API', cosa: 'attesa dichiarata dal fornitore, tentativo 2 di 10', s: 1200 }]);
  assert.equal(rep.atteseOltre30, 1);
  assert.match(riassunto(rep)[4], /attese oltre 30 s 1/);
  const { registrazioniDelRapporto } = await import('../../scripts/routine-channel.mjs');
  assert.deepEqual(registrazioniDelRapporto(rep).attese, [{ cosa: 'API: attesa dichiarata dal fornitore, tentativo 2 di 10', secondi: 1200 }]);
});

test('una riga del rapporto: niente a capo, niente stringhe lunghe come un biglietto, tetto di lunghezza', () => {
  assert.equal(rigaPulita('a\n\tb\u0007c', 50), 'a b c');
  assert.equal(rigaPulita(`chiave ${FINTO_BIGLIETTO} fine`, 80), 'chiave […] fine');
  assert.equal(rigaPulita(`${'x'.repeat(10)} ${'y'.repeat(20)}`, 12), 'xxxxxxxxxx …');
  assert.equal(rigaErrore(''), '(senza testo)');
  assert.equal(rigaErrore([{ type: 'text', text: 'Exit code 127\nnode: not found' }]), 'exit 127: node: not found');
  const vuoto = stringiElenchi(rapportoVuoto());
  assert.deepEqual([vuoto.falliti, vuoto.attese, vuoto.atteseOltre30, vuoto.notes], [[], [], 0, []]);
});

test('la riga d\'errore è quella del fallimento: mai una prova passata che si chiama «errore», mai la posizione nel sorgente', () => {
  const npm = 'Exit code 1\n\n> filo@0.9.0 test:unit\n> node scripts/run-unit-tests.mjs\n\nTAP version 13\n# Subtest: senza transcript: mai un errore\nok 1 - senza transcript: mai un errore\n# Subtest: la somma\nnot ok 2 - la somma\n  error: |-\n    Expected values to be strictly equal:';
  assert.equal(rigaErrore(npm), 'exit 1: not ok 2 - la somma');
  assert.equal(rigaErrore('Exit code 1\n✔ il rilascio non perde errore (0.9ms)\n✖ la somma (1.2ms)\n  AssertionError [ERR_ASSERTION]: Expected'), 'exit 1: ✖ la somma (1.2ms)');
  assert.equal(rigaErrore('Exit code 1\n[eval]:1\nx()\n^\n\nReferenceError: x is not defined\n    at [eval]:1:1'), 'exit 1: ReferenceError: x is not defined');
  assert.equal(rigaErrore("Exit code 1\n/tmp/x.mjs:3\n  throw new Error('boom');\n  ^\n\nError: boom\n    at file:///tmp/x.mjs:3:9"), 'exit 1: Error: boom');
  assert.equal(rigaErrore('Exit code 1\nTo https://github.com/o/r.git\n ! [rejected]        claude/x -> claude/x (non-fast-forward)\nerror: failed to push some refs'), 'exit 1: ! [rejected] claude/x -> claude/x (non-fast-forward)');
  assert.equal(rigaErrore('Exit code 1\n  ✓  1 tests/a.spec.mjs:3:1 › apre (1s)\n  ✘  2 tests/b.spec.mjs:22:3 › salva (5s)'), 'exit 1: ✘ 2 tests/b.spec.mjs:22:3 › salva (5s)');
});

// #2121: i dollari della cache li scrive il rapporto, ogni richiesta col suo listino; il conto della cache a un'ora li
// legge e non riprezza i token al primo modello.
test('la cache in dollari: ogni richiesta col suo modello, la soglia di Haiku, le scritture già a un ora, i sotto-agenti', async () => {
  const vicino = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} contro ${b}`);
  const opus = await analizzaRighe([
    assistant('a', 'claude-opus-5-5', { input_tokens: 0, cache_creation_input_tokens: 1000000, cache_read_input_tokens: 0, output_tokens: 0 }, [], T('00:00')),
    // Il secondo turno riscrive: rewarm, a 5 minuti.
    assistant('b', 'claude-opus-5-5', { input_tokens: 0, cache_creation_input_tokens: 500000, cache_read_input_tokens: 0, output_tokens: 0 }, [], T('00:10')),
    // Una scrittura già a un'ora: niente sovrapprezzo né risparmio dall'ora.
    assistant('c', 'claude-opus-5-5', { input_tokens: 0, cache_creation_input_tokens: 100000, cache_creation: { ephemeral_1h_input_tokens: 100000, ephemeral_5m_input_tokens: 0 }, cache_read_input_tokens: 1500000, output_tokens: 0 }, [], T('00:20')),
  ]);
  // Opus 5.5: 5 $/M a cinque minuti, 8 $/M a un'ora, lettura 0,2 $/M.
  vicino(opus.cache.scrittaUsd, 1.5 * 5 + 0.1 * 8);
  vicino(opus.cache.rewarmUsd, 0.5 * 5);
  vicino(opus.cache.sovrapprezzoOraUsd, 1.5 * 3);
  vicino(opus.cache.risparmioOraUsd, 0.5 * 4.8);
  vicino(opus.cache.risparmioSeTuttoUsd, 1.5 * 4.8);

  // Un sotto-agente Haiku 5.5 oltre la soglia del prompt: la sua tariffa alta, non quella di Opus.
  const haiku = await analizzaRighe([
    assistant('h', 'claude-haiku-5-5', { input_tokens: 0, cache_creation_input_tokens: 200000, cache_read_input_tokens: 0, output_tokens: 0 }, [], T('00:00')),
  ]);
  vicino(haiku.cache.scrittaUsd, 0.2 * 0.625);
  sommaSottoAgente(opus, haiku);
  vicino(opus.cache.scrittaUsd, 1.5 * 5 + 0.1 * 8 + 0.2 * 0.625);
  vicino(opus.cache.sovrapprezzoOraUsd, 1.5 * 3 + 0.2 * 0.375);
  // Un sotto-agente da un rapporto vecchio, senza il campo: non rompe la somma.
  sommaSottoAgente(opus, { costUsd: 0, tokens: {}, tools: {} });
  vicino(opus.cache.rewarmUsd, 2.5);
  assert.deepEqual(rapportoVuoto().cache, { scrittaUsd: 0, rewarmUsd: 0, sovrapprezzoOraUsd: 0, risparmioOraUsd: 0, risparmioSeTuttoUsd: 0 });
});

// #2188: gli Edit e i Write rifiutati si contano con la causa, e il conto arriva al server nella nota (un campo nuovo
// il server lo rifiuterebbe, e col rapporto intero).
const NON_LETTO = '<tool_use_error>File has not been read yet. Read it first before writing to it.</tool_use_error>';
const MODIFICATO = '<tool_use_error>File has been modified since read, either by the user or by a linter. Read it again before attempting to write it.</tool_use_error>';
const USO = { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 1000, output_tokens: 5 };
function sessioneConRifiuti(prefisso = '') {
  let n = 0;
  const chiama = (name, input, risposta, errore) => {
    n += 1;
    const id = `${prefisso}r${n}`;
    return [assistant(`${prefisso}m${n}`, 'claude-opus-5-5', USO, [{ type: 'tool_use', id, name, input }], T(`${String(n).padStart(2, '0')}:00`)),
      result(id, risposta, T(`${String(n).padStart(2, '0')}:01`), errore)];
  };
  const clone = '/tmp/filo-lavori/1';
  return [
    // letto dalla shell, poi modificato
    ...chiama('Bash', { command: `cd "${clone}" && sed -n 1,40p scripts/a.mjs` }, 'righe'),
    ...chiama('Edit', { file_path: `${clone}/scripts/a.mjs`, old_string: 'x', new_string: 'y' }, NON_LETTO, true),
    // letto nella cartella della sessione, modificato nel clone
    ...chiama('Read', { file_path: '/home/user/Filo/scripts/b.mjs' }, 'righe'),
    ...chiama('Edit', { file_path: `${clone}/scripts/b.mjs`, old_string: 'x', new_string: 'y' }, NON_LETTO, true),
    // letto allo stesso percorso, poi dimenticato (una compattazione)
    ...chiama('Read', { file_path: `${clone}/scripts/c.mjs`, offset: 10, limit: 20 }, 'righe'),
    ...chiama('Edit', { file_path: `${clone}/scripts/c.mjs`, old_string: 'x', new_string: 'y' }, NON_LETTO, true),
    // un Write su un file mai visto, che c'era già
    ...chiama('Write', { file_path: `${clone}/scripts/d.mjs`, content: 'z' }, NON_LETTO, true),
    // una lettura fallita non vale: il rifiuto dopo è «mai letto»
    ...chiama('Read', { file_path: `${clone}/scripts/e.mjs` }, 'File content exceeds maximum allowed tokens', true),
    ...chiama('Edit', { file_path: `${clone}/scripts/e.mjs`, old_string: 'x', new_string: 'y' }, NON_LETTO, true),
    // letto, poi un comando che lo riscrive, poi modificato
    ...chiama('Read', { file_path: `${clone}/scripts/f.mjs` }, 'righe'),
    ...chiama('Bash', { command: 'git rebase origin/main' }, 'fatto'),
    ...chiama('Edit', { file_path: `${clone}/scripts/f.mjs`, old_string: 'x', new_string: 'y' }, MODIFICATO, true),
    // letto e modificato con niente in mezzo: l'ha cambiato qualcun altro
    ...chiama('Read', { file_path: `${clone}/scripts/g.mjs` }, 'righe'),
    ...chiama('Edit', { file_path: `${clone}/scripts/g.mjs`, old_string: 'x', new_string: 'y' }, 'ok'),
    ...chiama('Edit', { file_path: `${clone}/scripts/g.mjs`, old_string: 'y', new_string: 'w' }, MODIFICATO, true),
    // un errore d'altro tipo su un file letto non è un rifiuto
    ...chiama('Edit', { file_path: `${clone}/scripts/g.mjs`, old_string: 'q', new_string: 'w' }, '<tool_use_error>String to replace not found in file.</tool_use_error>', true),
  ];
}

test('rifiuti di scrittura: non letto e modificato dopo la lettura, ognuno con la sua causa, nella nota del rapporto', async () => {
  const rep = await analizzaRighe(sessioneConRifiuti());
  assert.equal(rep.tools.errors, 9);
  assert.deepEqual(rep.rifiutiScrittura, { nonLetto: { prima: 1, altraCartella: 1, shell: 1, mai: 2 }, modificato: { shell: 1, senzaShell: 1 } });
  const nota = rep.notes.find((n) => n.startsWith(NOTA_RIFIUTI));
  assert.equal(nota, 'rifiuti di scrittura: non letto 5 (letto prima 1, letto in un\'altra cartella 1, solo dalla shell 1, mai letto 2), modificato dopo la lettura 2 (shell in mezzo 1, senza shell in mezzo 1)');
  assert.deepEqual(leggiNotaRifiuti(nota), rep.rifiutiScrittura);
  // Il conto non esce dal processo come campo: il rilascio manda solo la nota, senza una copia nel JSON.
  const { report } = registrazioniDelRapporto(rep);
  assert.equal(JSON.stringify(report).includes('rifiutiScrittura'), false);
  assert.ok(report.notes.includes(nota));
  // Una sessione senza rifiuti non ha la nota.
  const pulita = await analizzaRighe(RIGHE);
  assert.equal(pulita.notes.some((n) => n.startsWith(NOTA_RIFIUTI)), false);
});

test('rifiuti di scrittura: i sotto-agenti si sommano in una nota sola, anche da un rapporto passato per JSON', async () => {
  const rep = await analizzaRighe(sessioneConRifiuti('a'));
  sommaSottoAgente(rep, await analizzaRighe(sessioneConRifiuti('b')));
  sommaSottoAgente(rep, JSON.parse(JSON.stringify(await analizzaRighe(sessioneConRifiuti('c')))));
  assert.deepEqual(rep.rifiutiScrittura, { nonLetto: { prima: 3, altraCartella: 3, shell: 3, mai: 6 }, modificato: { shell: 3, senzaShell: 3 } });
  const note = rep.notes.filter((n) => n.includes(NOTA_RIFIUTI));
  assert.deepEqual(note, ['rifiuti di scrittura: non letto 15 (letto prima 3, letto in un\'altra cartella 3, solo dalla shell 3, mai letto 6), modificato dopo la lettura 6 (shell in mezzo 3, senza shell in mezzo 3)']);
  assert.equal(leggiNotaRifiuti('altro: non letto 3'), null);
  assert.equal(causaNonLetto('', new Set(), []), 'mai');
});

// ─── #2869: cosa riempie il contesto, e cosa ha preceduto ogni rewarm ───────
const {
  etichettaChiamata, taraturaContesto, tokImmagine, causaDelTratto, TOK_PER_CARATTERE, REWARM_MAX_VOCI, SCADENZA_CACHE_S,
} = await import('../../scripts/session-report.mjs');

const png = (w, h) => {
  const b = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(b);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return { type: 'image', source: { type: 'base64', media_type: 'image/png', data: `${b.toString('base64')}AAAA` } };
};
const uso = (cw, cr, out = 10) => ({ input_tokens: 0, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: out });
const OPUS = 'claude-opus-5-5';
const usa = (id, nome, input) => ({ type: 'tool_use', id, name: nome, input });
const H2869 = (s) => `2026-12-05T10:${s}.000Z`;

test('#2869 contesto: token dei risultati per strumento al rapporto misurato nella sessione, la shell per comando, i cinque più lunghi', async () => {
  const comando = 'cd "/tmp/filo-lavori/1" && npm run test:unit';
  const righe = [
    assistant('c1', OPUS, uso(30000, 0, 100), [usa('t1', 'Bash', { command: comando, description: 'unit' })], H2869('00:00')),
    result('t1', 'x'.repeat(10000), H2869('00:10')),
    // Contesto cresciuto dell'output di prima (100) più 5000 token per 10.000 caratteri: mezzo token a carattere.
    assistant('c2', OPUS, uso(5100, 30000, 50), [usa('t2', 'Read', { file_path: '/tmp/filo-lavori/1/scripts/session-report.mjs' })], H2869('00:20')),
    result('t2', [{ type: 'text', text: 'y'.repeat(4000) }], H2869('00:21')),
    assistant('c3', OPUS, uso(2050, 35100, 10), [usa('t3', 'Bash', { command: comando }), usa('t4', 'Read', { file_path: '/tmp/shots/schermata.png' })], H2869('00:30')),
    result('t3', 'z'.repeat(2000), H2869('00:31')),
    // Un'immagine non entra nella taratura: i suoi token si leggono dalle misure del PNG (800×600 / 750).
    result('t4', [png(800, 600)], H2869('00:32')),
    assistant('c4', OPUS, uso(3000, 37000, 10), [{ type: 'text', text: 'fine' }], H2869('00:40')),
  ];
  const rep = await analizzaRighe(righe);
  const c = rep.contesto;
  assert.equal(c.misurata, true);
  assert.equal(c.tokPerCar, 0.5);
  assert.deepEqual(c.perStrumento, { Bash: { n: 2, tok: 6000 }, Read: { n: 2, tok: 2640 } });
  assert.equal(c.tok, 8640);
  // Il `cd` d'apertura non mangia la riga: i due lanci uguali si sommano sotto il comando vero.
  assert.deepEqual(c.bash, [{ cosa: 'npm run test:unit', n: 2, tok: 6000 }]);
  assert.deepEqual(c.risultati, [
    { strumento: 'Bash', cosa: 'npm run test:unit', tok: 5000 },
    { strumento: 'Read', cosa: '1/scripts/session-report.mjs', tok: 2000 },
    { strumento: 'Bash', cosa: 'npm run test:unit', tok: 1000 },
    { strumento: 'Read', cosa: 'tmp/shots/schermata.png', tok: 640 },
  ]);
  assert.match(riassunto(rep)[5], /^contesto: risultati degli strumenti 8640 token \(Bash 6000, Read 2640\) · rewarm per causa: nessuno$/);
  // Il rapporto li porta al server così come sono: non sono elenchi del biglietto.
  const { report } = registrazioniDelRapporto(rep);
  assert.deepEqual(report.contesto, c);
  assert.deepEqual(report.rewarm, { perCausa: {}, voci: [] });
});

test('#2869 contesto: senza abbastanza caratteri misurati vale il rapporto fisso, e lo dice', async () => {
  assert.deepEqual(taraturaContesto([{ car: 4000, token: 2000 }]), { tokPerCar: TOK_PER_CARATTERE, misurata: false });
  // I tratti corti sono rumore (l'output del turno prima pesa più dei risultati) e non entrano.
  assert.deepEqual(taraturaContesto([{ car: 999, token: 99999 }, { car: 6000, token: 1800 }]), { tokPerCar: 0.3, misurata: true });
  // Una misura assurda (contesto crollato, una compattazione) non vince sul rapporto fisso.
  assert.equal(taraturaContesto([{ car: 6000, token: 60000 }]).misurata, false);
  const rep = await analizzaRighe([
    assistant('d1', OPUS, uso(30000, 0), [usa('e1', 'Grep', { pattern: 'rewarm' })], H2869('00:00')),
    result('e1', 'r'.repeat(1000), H2869('00:01')),
    assistant('d2', OPUS, uso(500, 30000), [{ type: 'text', text: 'ok' }], H2869('00:02')),
  ]);
  assert.equal(rep.contesto.misurata, false);
  assert.deepEqual(rep.contesto.perStrumento, { Grep: { n: 1, tok: Math.round(1000 * TOK_PER_CARATTERE) } });
  assert.match(riassunto(rep)[5], /\(stima fissa\)/);
});

test('#2869 le etichette delle chiamate e i token delle immagini', () => {
  assert.equal(etichettaChiamata({ command: 'cd /x && cd "a b" ; git status\nseconda riga' }), 'git status');
  assert.equal(etichettaChiamata({ file_path: 'C:\\Users\\agenti AI\\Filo\\src\\main\\menu.js' }), 'src/main/menu.js');
  assert.equal(etichettaChiamata({ pattern: 'rewarm', path: '/x' }), 'rewarm');
  assert.equal(etichettaChiamata({ description: 'cerca le chiamate', prompt: 'lungo' }), 'cerca le chiamate');
  assert.equal(etichettaChiamata({ command: `echo ${'k'.repeat(40)}` }), 'echo […]', 'una stringa che può essere un segreto non arriva al server');
  assert.equal(etichettaChiamata({ command: 'a'.repeat(5) + ' '.repeat(1) + 'b '.repeat(60) }).length, 80);
  assert.equal(etichettaChiamata(null), '');
  assert.equal(tokImmagine(png(800, 600)), 640);
  assert.equal(tokImmagine(png(3000, 2000)), 1600, 'ridotta a 1568 px di lato, e mai oltre il massimo');
  assert.equal(tokImmagine({ type: 'image', source: { data: '/9j/4AAQSkZJRg==' } }), 1600, 'un JPEG, di cui non si leggono le misure, vale il massimo');
  assert.equal(tokImmagine({}), 1600);
});

test('#2869 rewarm: per ogni turno riscaldato cosa ha preceduto l\'attesa, quanto è durata, e se ha passato la scadenza', async () => {
  const notifica = '<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n<summary>Background command "npm test" completed (exit code 0)</summary>\n</task-notification>';
  const righe = [
    assistant('r1', OPUS, uso(30000, 0), [usa('b1', 'Bash', { command: 'cd "/tmp/filo-lavori/1" && npm run finish:check', run_in_background: false })], H2869('00:00')),
    result('b1', 'verde', H2869('07:00')),
    // Sette minuti di comando: la cache è scaduta.
    assistant('r2', OPUS, uso(31000, 0), [{ type: 'text', text: 'aspetto' }], H2869('07:05')),
    JSON.stringify({ type: 'user', sessionId: 'sess-1', timestamp: H2869('13:00'), message: { role: 'user', content: notifica } }),
    assistant('r3', OPUS, uso(32000, 0), [usa('g1', 'Agent', { description: 'cerca chi legge il rapporto', prompt: 'x' })], H2869('13:02')),
    result('g1', 'trovato', H2869('13:30')),
    // Non è scaduta: il contesto è cresciuto in un colpo più di quanto se ne leggeva, e non è un rewarm.
    assistant('r4', OPUS, uso(40000, 32000), [{ type: 'text', text: 'scrivo' }], H2869('13:31')),
    JSON.stringify({ type: 'system', subtype: 'compact_boundary', sessionId: 'sess-1', timestamp: H2869('14:00') }),
    assistant('r5', OPUS, uso(25000, 0), [{ type: 'text', text: 'riassunto' }], H2869('14:01')),
    JSON.stringify({ type: 'user', sessionId: 'sess-1', timestamp: H2869('25:00'), message: { role: 'user', content: 'continua' } }),
    assistant('r6', OPUS, uso(26000, 0), [{ type: 'text', text: 'riprendo' }], H2869('25:05')),
  ];
  const rep = await analizzaRighe(righe);
  assert.equal(rep.rewarmTurns, 4);
  const per = rep.rewarm.perCausa;
  // Opus 5.5: scrittura della cache a 5 $/M, sui soli token che il turno prima aveva già.
  assert.deepEqual(per.Bash, { turni: 1, tok: 30000, usd: 0.15, s: 420, scaduti: 1, scadutiUsd: 0.15 });
  assert.deepEqual(per.notifica, { turni: 1, tok: 31000, usd: 0.155, s: 355, scaduti: 1, scadutiUsd: 0.155 });
  assert.equal(per.Agent, undefined);
  assert.deepEqual(per.compattazione, { turni: 1, tok: 25000, usd: 0.125, s: 29, scaduti: 0, scadutiUsd: 0 });
  assert.deepEqual(per.messaggio, { turni: 1, tok: 25000, usd: 0.125, s: 659, scaduti: 1, scadutiUsd: 0.125 });
  const somma = Object.values(per).reduce((t, g) => t + g.turni, 0);
  assert.equal(somma, rep.rewarmTurns, 'il conto per causa copre ogni rewarm');
  // Le voci dalla più cara, col comando senza il `cd` e il sommario della notifica.
  assert.deepEqual(rep.rewarm.voci, [
    { strumento: 'notifica', cosa: 'Background command "npm test" completed (exit code 0)', s: 355, tok: 31000, usd: 0.155 },
    { strumento: 'Bash', cosa: 'npm run finish:check', s: 420, tok: 30000, usd: 0.15 },
    { strumento: 'compattazione', s: 29, tok: 25000, usd: 0.125 },
    { strumento: 'messaggio', s: 659, tok: 25000, usd: 0.125 },
  ]);
  assert.match(riassunto(rep)[5], /rewarm per causa: notifica 1 \(\$0\.1[56], 355s\), Bash 1 \(\$0\.15, 420s\), compattazione 1 \([^)]*\), messaggio 1/);
  assert.equal(SCADENZA_CACHE_S, 300);
});

test('#3507 la prima lettura di un testo lungo non è un rewarm; il contesto riscritto dopo otto minuti sì, senza il testo nuovo', async () => {
  const righe = [
    assistant('p1', OPUS, uso(3000, 17000), [usa('l1', 'Read', { file_path: '/x/ruolo.md' })], H2869('00:00')),
    result('l1', 'il ruolo', H2869('00:01')),
    assistant('p2', OPUS, uso(50000, 20000), [usa('l2', 'Bash', { command: 'npm run test:unit' })], H2869('00:05')),
    result('l2', 'verde', H2869('08:05')),
    // Resta il prefisso comune (17.000): 53.000 sono riscritti, 10.000 sono nuovi.
    assistant('p3', OPUS, uso(63000, 17000), [{ type: 'text', text: 'fatto' }], H2869('08:06')),
  ];
  const prima = await analizzaRighe(righe.slice(0, 3));
  assert.equal(prima.rewarmTurns, 0);
  assert.equal(prima.cache.rewarmUsd, 0);
  const rep = await analizzaRighe(righe);
  assert.equal(rep.rewarmTurns, 1);
  assert.deepEqual(rep.rewarm.voci, [{ strumento: 'Bash', cosa: 'npm run test:unit', s: 481, tok: 53000, usd: 0.265 }]);
  assert.equal(rep.rewarmTokens, 53000);
  // Opus 5.5: scritta a 5 $/M, letta a 0,2 $/M.
  assert.equal(rep.cache.rewarmUsd, 0.265);
  assert.equal(rep.cache.risparmioOraUsd, 0.2544);
});

test('#2869 rewarm: lo strumento più lento fra quelli in parallelo, l\'attesa del fornitore, il tratto vuoto', () => {
  assert.deepEqual(causaDelTratto({ risultati: [{ nome: 'Read', cosa: 'a', s: 1 }, { nome: 'Agent', cosa: 'b', s: 400 }, { nome: 'Bash', cosa: 'c', s: 3 }] }), { strumento: 'Agent', cosa: 'b' });
  assert.deepEqual(causaDelTratto({ risultati: [{ nome: 'Bash', cosa: 'c', s: 3 }], compattazione: true }), { strumento: 'compattazione', cosa: '' });
  assert.deepEqual(causaDelTratto({ risultati: [], api: true, messaggio: true }), { strumento: 'API', cosa: 'attesa dichiarata dal fornitore' });
  assert.deepEqual(causaDelTratto({ risultati: [] }), { strumento: '_', cosa: '' });
  assert.deepEqual(causaDelTratto(undefined), { strumento: '_', cosa: '' });
});

test('#2869 i rewarm dei sotto-agenti si sommano per causa e si segnano; il contesto resta quello del filo principale', () => {
  const madre = rapportoVuoto();
  madre.rewarm.perCausa.Bash = { turni: 1, tok: 30000, usd: 0.15, s: 400, scaduti: 1, scadutiUsd: 0.15 };
  madre.rewarm.voci = [{ strumento: 'Bash', cosa: 'npm test', s: 400, tok: 30000, usd: 0.15 }];
  madre.contesto.perStrumento = { Read: { n: 3, tok: 9000 } };
  const figlio = rapportoVuoto();
  figlio.rewarm.perCausa = { Bash: { turni: 2, tok: 50000, usd: 0.25, s: 700, scaduti: 2, scadutiUsd: 0.25 }, notifica: { turni: 1, tok: 20000, usd: 0.1, s: 310, scaduti: 1, scadutiUsd: 0.1 } };
  figlio.rewarm.voci = [{ strumento: 'Bash', s: 350, tok: 25000, usd: 0.125 }, { strumento: 'notifica', s: 310, tok: 20000, usd: 0.1 }];
  figlio.contesto.perStrumento = { Bash: { n: 1, tok: 70000 } };
  sommaSottoAgente(madre, figlio);
  assert.deepEqual(madre.rewarm.perCausa, {
    Bash: { turni: 3, tok: 80000, usd: 0.4, s: 1100, scaduti: 3, scadutiUsd: 0.4 },
    notifica: { turni: 1, tok: 20000, usd: 0.1, s: 310, scaduti: 1, scadutiUsd: 0.1 },
  });
  assert.deepEqual(madre.rewarm.voci.map((v) => [v.strumento, v.usd, v.sotto === true]), [['Bash', 0.15, false], ['Bash', 0.125, true], ['notifica', 0.1, true]]);
  assert.deepEqual(madre.contesto.perStrumento, { Read: { n: 3, tok: 9000 } });
});

test('#2869 le voci dei rewarm stanno nel budget dalla più cara, e la nota dice quante sono in tutto', () => {
  const rep = rapportoVuoto();
  for (let i = 0; i < REWARM_MAX_VOCI + 10; i++) rep.rewarm.voci.push({ strumento: 'Bash', cosa: `comando ${i}`, s: 400, tok: 20000 + i, usd: i / 1000 });
  rep.rewarm.perCausa.Bash = { turni: REWARM_MAX_VOCI + 10, tok: 0, usd: 0, s: 0, scaduti: 0, scadutiUsd: 0 };
  stringiElenchi(rep);
  assert.equal(rep.rewarm.voci.length, REWARM_MAX_VOCI);
  assert.equal(rep.rewarm.voci[0].cosa, `comando ${REWARM_MAX_VOCI + 9}`);
  assert.deepEqual(rep.notes, [`rewarm elencati ${REWARM_MAX_VOCI} su ${REWARM_MAX_VOCI + 10}, dai più cari`]);
  // Rifatta due volte (un sotto-agente sommato dopo), la nota non si ripete.
  stringiElenchi(rep);
  assert.equal(rep.notes.length, 1);
  // Il rapporto pieno resta molto sotto il tetto del server (64 KB).
  assert.ok(Buffer.byteLength(JSON.stringify(rep), 'utf8') < 16 * 1024);
});

// #2793: una chiamata in primo piano che arriva al suo timeout Claude Code la sposta in sottofondo; il rapporto lo dice,
// così il manutentore distingue i «500 s» di un timeout scelto dal worker da un comando che dura davvero tanto.
test('#2793 un comando spostato in sottofondo al timeout porta il segno nell’attesa e nella causa del rewarm, dentro la riga', async () => {
  const u = (cw, cr) => ({ input_tokens: 10, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: 10 });
  const lungo = `npx playwright test tests/verifica/2555 ${'--grep x '.repeat(20)}`;
  const righe = [
    assistant('a', 'claude-opus-5-5', u(100000, 0), [{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: lungo, description: lungo } }], T('00:05')),
    result('b1', 'Command did not complete within its 500s timeout and was moved to the background with ID: abc. Output is being written to: /tmp/x.output', T('08:26')),
    assistant('b', 'claude-opus-5-5', u(100500, 0), [{ type: 'tool_use', id: 'b2', name: 'Bash', input: { command: 'npm run test:unit' } }], T('08:30')),
    result('b2', 'ok, 40 s', T('09:10')),
    assistant('c', 'claude-opus-5-5', u(500, 100500), [], T('09:12')),
  ];
  const rep = await analizzaRighe(righe);
  const { SEGNO_SPOSTATA } = await import('../../scripts/session-report.mjs');
  assert.equal(rep.attese.length, 2);
  const spostata = rep.attese.find((a) => a.s === 501);
  assert.ok(spostata.cosa.endsWith(SEGNO_SPOSTATA), spostata.cosa);
  assert.ok(spostata.cosa.startsWith('npx playwright test tests/verifica/2555'));
  assert.ok(spostata.cosa.length <= 60, 'la riga resta nel suo tetto');
  assert.ok(!rep.attese.find((a) => a.s === 40).cosa.includes(SEGNO_SPOSTATA), 'un comando finito non porta il segno');
  assert.equal(rep.rewarm.voci.length, 1);
  assert.equal(rep.rewarm.voci[0].s, 501);
  assert.ok(rep.rewarm.voci[0].cosa.endsWith(SEGNO_SPOSTATA), rep.rewarm.voci[0].cosa);
  // Il segno arriva fino al biglietto, dove il manutentore legge le attese.
  const { attese } = registrazioniDelRapporto(rep);
  assert.ok(attese.some((a) => a.secondi === 501 && a.cosa.endsWith(SEGNO_SPOSTATA)));
});

// #3247: la riga tagliata a 60 caratteri si fermava prima del secondo aspetta, e 401 s sembravano un'attesa sola.
test('#3247 un\'attesa con più aspetta in una chiamata porta il loro numero nella riga, prima del segno di spostata', async () => {
  const u = (cw, cr) => ({ input_tokens: 10, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: 10 });
  const asp = 'node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" aspetta abc 2>&1 | tail -5';
  const righe = [
    assistant('a', 'claude-opus-5-5', u(100000, 0), [{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: [asp, asp, asp, asp].join(' || '), description: 'Wait for finish:check' } }], T('00:05')),
    result('b1', 'Nessun processo al lavoro.', T('06:46')),
    assistant('b', 'claude-opus-5-5', u(100500, 0), [{ type: 'tool_use', id: 'b2', name: 'Bash', input: { command: `${asp}; ${asp}`, description: 'Wait '.repeat(20) } }], T('06:50')),
    result('b2', 'Command did not complete within its 120s timeout and was moved to the background with ID: abc.', T('08:51')),
    assistant('c', 'claude-opus-5-5', u(500, 100500), [{ type: 'tool_use', id: 'b3', name: 'Bash', input: { command: asp, description: 'Wait for specs' } }], T('08:55')),
    result('b3', 'Nessun processo al lavoro.', T('10:35')),
    assistant('d', 'claude-opus-5-5', u(500, 101000), [], T('10:40')),
  ];
  const rep = await analizzaRighe(righe);
  const { SEGNO_SPOSTATA, segnoAspetta } = await import('../../scripts/session-report.mjs');
  const quattro = rep.attese.find((a) => a.s === 401);
  assert.equal(quattro.cosa, `Wait for finish:check${segnoAspetta(4)}`);
  assert.match(quattro.cosa, /aspetta ×4/);
  const spostata = rep.attese.find((a) => a.s === 121);
  assert.ok(spostata.cosa.endsWith(`${segnoAspetta(2)}${SEGNO_SPOSTATA}`), spostata.cosa);
  assert.ok(spostata.cosa.length <= 60, 'la riga resta nel suo tetto');
  assert.equal(rep.attese.find((a) => a.s === 100).cosa, 'Wait for specs', 'un aspetta da solo non porta segni');
  assert.ok(rep.rewarm.voci.some((v) => /aspetta ×4/.test(v.cosa)), JSON.stringify(rep.rewarm.voci));
  const { attese } = registrazioniDelRapporto(rep);
  assert.ok(attese.some((a) => a.secondi === 401 && /aspetta ×4/.test(a.cosa)), 'il numero arriva fino al biglietto');
});

// #3262: quattro aspetta paralleli nello stesso messaggio girano uno dopo l'altro, 100 s ciascuno. Misurati
// dall'inizio del messaggio uscivano 100, 200, 300 e 400 s: 1.000 s di attese in una sessione di 400.
const USO_3262 = (cw, cr) => ({ input_tokens: 10, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: 10 });
const ASP_3262 = 'cd /tmp/filo-lavori/1 && node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" aspetta abc';
const usoAspetta = (msg, id, ts) => assistant(msg, 'claude-opus-5-5', USO_3262(0, 90000), [{ type: 'tool_use', id, name: 'Bash', input: { command: ASP_3262, description: `Wait ${id}` } }], ts);
const RIGHE_3262 = [
  assistant('m0', 'claude-opus-5-5', USO_3262(90000, 0), [{ type: 'text', text: 'aspetto' }], T('00:00')),
  usoAspetta('m1', 'w1', T('00:05')), usoAspetta('m1', 'w2', T('00:05')), usoAspetta('m1', 'w3', T('00:06')), usoAspetta('m1', 'w4', T('00:06')),
  result('w1', 'Lavorano ancora.', T('01:45')),
  result('w2', 'Lavorano ancora.', T('03:25')),
  result('w3', 'Lavorano ancora.', T('05:05')),
  result('w4', 'Nessun processo al lavoro.', T('06:45')),
  assistant('m2', 'claude-opus-5-5', USO_3262(90000, 0), [{ type: 'text', text: 'fatto' }], T('06:50')),
];

test('#3262 quattro aspetta nello stesso messaggio: quattro attese da 100 s e il fermo del messaggio da 400 s a parte', async () => {
  const rep = await analizzaRighe(RIGHE_3262);
  const mie = rep.attese.filter((a) => /^Wait w/.test(a.cosa)).map((a) => a.s);
  assert.equal(mie.length, 4, JSON.stringify(rep.attese));
  for (const s of mie) assert.ok(s >= 99 && s <= 101, `ogni attesa conta dalla fine della prima: ${mie}`);
  const somma = rep.attese.reduce((t, a) => t + a.s, 0);
  assert.ok(somma <= rep.durationS, `la somma delle attese (${somma} s) non supera la sessione (${rep.durationS} s)`);
  assert.equal(rep.longestToolS, 100);
  assert.deepEqual(rep.blocchiMessaggio, [{ cosa: 'aspetta ×4 nello stesso messaggio', chiamate: 4, aspetta: 4, s: 400 }]);
  assert.match(riassunto(rep).join('\n'), /messaggi fermi 1 \(il più lungo 400s, aspetta ×4 nello stesso messaggio\)/);
  // Il fermo resta nel rapporto, fuori dalle attese del biglietto: lì sommato alle quattro contava lo stesso tempo due volte.
  const corpo = registrazioniDelRapporto(rep);
  assert.equal(corpo.report.blocchiMessaggio[0].s, 400);
  assert.ok(!corpo.attese.some((a) => a.secondi >= 200), JSON.stringify(corpo.attese));
});

test('#3262 nessun fermo di messaggio dove nessuna attesa si è sommata: una chiamata lunga e una breve, o due in parallelo', async () => {
  const rep = await analizzaRighe([
    assistant('p1', 'claude-opus-5-5', USO_3262(90000, 0), [{ type: 'tool_use', id: 'r1', name: 'Read', input: { file_path: '/x' } }], T('00:00')),
    assistant('p1', 'claude-opus-5-5', USO_3262(90000, 0), [{ type: 'tool_use', id: 'c1', name: 'Bash', input: { command: ASP_3262, description: 'Wait solo' } }], T('00:00')),
    result('r1', 'testo', T('00:01')),
    result('c1', 'Nessun processo al lavoro.', T('01:41')),
    assistant('p2', 'claude-opus-5-5', USO_3262(0, 90000), [{ type: 'tool_use', id: 'g1', name: 'Agent', input: { description: 'Leggi A' } }], T('01:45')),
    assistant('p2', 'claude-opus-5-5', USO_3262(0, 90000), [{ type: 'tool_use', id: 'g2', name: 'Agent', input: { description: 'Leggi B' } }], T('01:45')),
    result('g1', 'A', T('03:00')),
    result('g2', 'B', T('03:10')),
    assistant('p3', 'claude-opus-5-5', USO_3262(0, 90000), [{ type: 'text', text: 'fine' }], T('03:15')),
  ]);
  assert.deepEqual(rep.blocchiMessaggio, []);
  assert.equal(rep.attese.find((a) => a.cosa === 'Wait solo').s, 100, 'la chiamata lunga dopo una breve conta dalla fine di quella');
  assert.doesNotMatch(riassunto(rep).join('\n'), /messaggi fermi/);
});

// #2123: la spesa per modello e il contesto iniziale, che `manutentore rapporti --sessioni` somma sull'insieme.
const USO_DI = (input, cw, cr, out) => ({ input_tokens: input, cache_creation_input_tokens: cw, cache_read_input_tokens: cr, output_tokens: out });
const RIGHE_RUOLO = [
  assistant('r1', 'claude-opus-5-5', USO_DI(10, 20000, 0, 10), [{ type: 'tool_use', id: 'd1', name: 'Bash', input: { command: 'node dispatch.mjs' } }], T('00:01')),
  result('d1', '{"role":"resolver","instructions":"Il ruolo sta nel file: leggilo"}', T('00:02')),
  assistant('r2', 'claude-opus-5-5', USO_DI(5, 500, 20000, 20), [{ type: 'tool_use', id: 'd2', name: 'Read', input: { file_path: '/tmp/x/00-ruolo.md' } }], T('00:03')),
  result('d2', '     1\t## La tua cartella\n     2\t\n    13\t# Ruolo: resolver — risolvi un feedback', T('00:04')),
  assistant('r3', 'claude-opus-5-5', USO_DI(5, 15000, 20500, 30), [{ type: 'tool_use', id: 'd3', name: 'Agent', input: {} }], T('00:05')),
  result('d3', 'trovato', T('00:06')),
  assistant('r4', 'claude-haiku-5-5', USO_DI(3, 0, 36000, 40), [{ type: 'text', text: 'fine' }], T('00:07')),
];

test('#2123 il rapporto divide il costo per modello e misura la prima richiesta e quella dopo le istruzioni del ruolo', async () => {
  const rep = await analizzaRighe(RIGHE_RUOLO);
  const costo = (u, m) => valutaUso(u, m).costo;
  const opus = costo(USO_DI(10, 20000, 0, 10), 'claude-opus-5-5') + costo(USO_DI(5, 500, 20000, 20), 'claude-opus-5-5') + costo(USO_DI(5, 15000, 20500, 30), 'claude-opus-5-5');
  assert.deepEqual(Object.keys(rep.perModello).sort(), ['claude-haiku-5-5', 'claude-opus-5-5']);
  assert.equal(rep.perModello['claude-opus-5-5'].turni, 3);
  assert.ok(Math.abs(rep.perModello['claude-opus-5-5'].usd - opus) < 1e-4, `${rep.perModello['claude-opus-5-5'].usd} contro ${opus}`);
  assert.equal(rep.perModello['claude-haiku-5-5'].turni, 1);
  const somma = Object.values(rep.perModello).reduce((t, g) => t + g.usd, 0);
  assert.ok(Math.abs(somma - rep.costUsd) < 1e-3, 'le parti fanno il costo della sessione');
  assert.deepEqual(rep.contestoIniziale, { primo: 20010, ruolo: 35505 });
});

test('#2123 le istruzioni del ruolo si riconoscono anche dentro la stampa JSON di dispatch, non a metà di una riga', async () => {
  const conRuolo = (testo) => [
    assistant('j1', 'claude-opus-5-5', USO_DI(1, 1000, 0, 1), [{ type: 'tool_use', id: 'k1', name: 'Bash', input: {} }], T('00:01')),
    result('k1', testo, T('00:02')),
    assistant('j2', 'claude-opus-5-5', USO_DI(1, 2000, 1000, 1), [{ type: 'text', text: 'ok' }], T('00:03')),
  ];
  assert.equal((await analizzaRighe(conRuolo('{"instructions":"## Cartella\\n\\n# Ruolo: verifier — verifica"}'))).contestoIniziale.ruolo, 3001);
  assert.equal((await analizzaRighe(conRuolo('# Ruolo: compito — esegui'))).contestoIniziale.ruolo, 3001);
  assert.equal((await analizzaRighe(conRuolo('routines/roles/compito.md:1:# Ruolo: compito'))).contestoIniziale.ruolo, 0, 'un grep sui ruoli non è il ruolo');
  // Una finestra che continua una sessione non parte da capo: la sua prima richiesta non è un contesto iniziale.
  assert.equal((await analizzaRighe(conRuolo('ok'), { contestoPrima: 900 })).contestoIniziale.primo, 0);
});

test('#2123 i sotto-agenti sommano la loro spesa per modello; il contesto iniziale resta quello del filo principale', () => {
  const madre = rapportoVuoto();
  madre.perModello = { 'claude-opus-5-5': { usd: 2, turni: 10 } };
  madre.contestoIniziale = { primo: 40000, ruolo: 60000 };
  const figlio = rapportoVuoto();
  figlio.costUsd = 0.75;
  figlio.perModello = { 'claude-opus-5-5': { usd: 0.5, turni: 4 }, 'claude-haiku-5-5': { usd: 0.25, turni: 6 } };
  figlio.contestoIniziale = { primo: 9000, ruolo: 0 };
  sommaSottoAgente(madre, figlio);
  assert.deepEqual(madre.perModello, { 'claude-opus-5-5': { usd: 2.5, turni: 14 }, 'claude-haiku-5-5': { usd: 0.25, turni: 6 } });
  assert.deepEqual(madre.contestoIniziale, { primo: 40000, ruolo: 60000 });
  assert.deepEqual(conNoteDeiConti(madre).notes, [
    'spesa per modello: claude-opus-5-5 2.5000 $ in 14 turni; claude-haiku-5-5 0.2500 $ in 6 turni',
    'contesto iniziale: prima richiesta 40000, dopo il ruolo 60000',
  ]);
});

// Il rilascio conta dal biglietto, che dispatch scrive DOPO la prima richiesta (quella che lo chiede).
const RIGHE_DAL_BIGLIETTO = (risultatoDispatch) => [
  JSON.stringify({ type: 'user', sessionId: 's', timestamp: T('00:00'), message: { role: 'user', content: 'lancia dispatch' } }),
  assistant('b1', 'claude-opus-5-5', USO_DI(10, 30000, 0, 5), [{ type: 'tool_use', id: 'k1', name: 'Bash', input: {} }], T('00:01')),
  result('k1', risultatoDispatch, T('00:03')),
  assistant('b2', 'claude-opus-5-5', USO_DI(5, 15000, 30010, 5), [{ type: 'text', text: 'ok' }], T('00:04')),
];

test('#2123 la prima richiesta è quella che apre la sessione anche quando il rapporto conta dal biglietto', async () => {
  const conRuolo = await analizzaRighe(RIGHE_DAL_BIGLIETTO('{"instructions":"## Cartella\\n\\n# Ruolo: verifier — verifica"}'), { since: T('00:02') });
  assert.deepEqual(conRuolo.contestoIniziale, { primo: 30010, ruolo: 45015 });
  const senzaRuolo = await analizzaRighe(RIGHE_DAL_BIGLIETTO('{"istruzioniFile":"/tmp/x/00-ruolo.md"}'), { since: T('00:02') });
  assert.equal(senzaRuolo.contestoIniziale.primo, 30010);
  // Una sessione che prima del biglietto aveva già il ruolo di un altro biglietto non riparte da capo.
  const altro = [
    assistant('p1', 'claude-opus-5-5', USO_DI(10, 30000, 0, 5), [{ type: 'tool_use', id: 'p2', name: 'Bash', input: {} }], T('00:00')),
    result('p2', '# Ruolo: resolver — risolvi', T('00:01')),
    ...RIGHE_DAL_BIGLIETTO('{"instructions":"## Cartella\\n\\n# Ruolo: verifier — verifica"}').slice(1).map((r) => r.replace(/"b(\d)"/g, '"q$1"')),
  ];
  assert.deepEqual((await analizzaRighe(altro, { since: T('00:02') })).contestoIniziale, { primo: 0, ruolo: 45015 });
});

test('#2123 spesa per modello e contesto iniziale arrivano al conto delle sessioni nelle note, non come campi che il server non conosce', async () => {
  const dir = cartellaTemporanea('sr-2123-');
  let rep;
  try {
    const file = join(dir, 'sessione.jsonl');
    writeFileSync(file, RIGHE_RUOLO.join('\n') + '\n', 'utf8');
    rep = await generaRapporto({ transcript: file, role: 'resolver', ticket: 't', cwd: dir, env: {}, configDir: dir });
  } finally {
    togliCartella(dir);
  }
  const corpo = JSON.parse(JSON.stringify(registrazioniDelRapporto(rep)));
  assert.equal('perModello' in corpo.report, false);
  assert.equal('contestoIniziale' in corpo.report, false);
  assert.ok(corpo.report.notes.some((n) => n.startsWith('spesa per modello: claude-opus-5-5 ')), corpo.report.notes.join(' | '));
  assert.ok(corpo.report.notes.includes('contesto iniziale: prima richiesta 20010, dopo il ruolo 35505'), corpo.report.notes.join(' | '));
  const c = contoSessioni([{ ticket: 't', role: 'resolver', ...corpo }]);
  assert.deepEqual(c.perModello.map((x) => x.modello), ['claude-opus-5-5', 'claude-haiku-5-5']);
  assert.ok(Math.abs(c.perModello.reduce((t, x) => t + x.usd, 0) - rep.costUsd) < 1e-3);
  assert.deepEqual(c.contestoIniziale, [{ ruolo: 'resolver', primo: { n: 1, media: 20010 }, conIlRuolo: { n: 1, media: 35505 } }]);
});
