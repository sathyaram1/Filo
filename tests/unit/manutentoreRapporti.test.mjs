// `npm run manutentore -- rapporti` (#2083): il costo di un feedback e di una finestra chiesto al server, le pagine col
// cursore, il conto per area dalle schede locali, la cache per ruolo (#2121). La rete è finta (fetch sostituito); il server vero ha le sue prove.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const M = await import('../../scripts/manutentore.mjs');
const { comandoComune } = await import('../../scripts/lib/manutentore-spesa.mjs');
const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHIAVE = { env: { FILO_MANUTENTORE_KEY: 'chiave-di-prova' }, root: RADICE };
const NOW = Date.parse('2026-11-04T12:00:00Z');

function serverFinto(t, risposte) {
  const corpi = [];
  const prima = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    corpi.push(b);
    const r = typeof risposte[b.op] === 'function' ? risposte[b.op](b, corpi) : risposte[b.op];
    const [status, body] = r || [400, { ok: false, reason: 'malformed', detail: `op ${b.op}` }];
    return { status, ok: status < 300, text: async () => JSON.stringify(body) };
  };
  const out = []; const err = [];
  const [l, e] = [console.log, console.error];
  console.log = (...a) => out.push(a.join(' ')); console.error = (...a) => err.push(a.join(' '));
  t.after(() => { globalThis.fetch = prima; console.log = l; console.error = e; });
  return { corpi, out, err };
}

test('la richiesta: numero, sotto-numeri, finestra per date o per giorni, pagine', () => {
  assert.deepEqual(M.richiestaRapporti(['rapporti'], NOW), { ok: true, dati: {}, tutte: false, cache: false, rifiuti: false, sessioni: false, spesa: false, json: false });
  assert.deepEqual(M.richiestaRapporti(['rapporti', '#1790', '--sottonumeri', '--somma'], NOW).dati, { numero: '1790', sottonumeri: true, somma: true });
  assert.deepEqual(M.richiestaRapporti(['rapporti', '--giorni', '7', '--somma'], NOW).dati, { da: '2026-10-28T12:00:00.000Z', somma: true });
  assert.deepEqual(M.richiestaRapporti(['rapporti', '--giorni=2', '--a', '2026-11-01'], NOW).dati, { da: '2026-10-30T00:00:00.000Z', a: '2026-11-01' });
  assert.deepEqual(M.richiestaRapporti(['rapporti', '--da', '2026-10-28', '--a', '2026-11-04T08:00Z', '--limite', '200', '--cursore', 'ab12', '--tutte'], NOW),
    { ok: true, dati: { da: '2026-10-28', a: '2026-11-04T08:00Z', cursore: 'ab12', limite: 200, tutte: true }, tutte: true, cache: false, rifiuti: false, sessioni: false, spesa: false, json: false });
});

test('le richieste storte si fermano prima del server, col perché', async (t) => {
  const storte = [
    [['rapporti', 'boh'], /non è un numero/],
    [['rapporti', '812', '815'], /di troppo/],
    [['rapporti', '--da', 'ieri'], /non è una data/],
    [['rapporti', '--a', '2026-11-01'], /--a vuole l'inizio/],
    [['rapporti', '--da', '2026-11-01', '--giorni', '7'], /o --da o --giorni/],
    [['rapporti', '--giorni', '0'], /da 1 in su/],
    [['rapporti', '--limite', '0'], /da 1 in su/],
    [['rapporti', '--sottonumeri'], /vuole il numero/],
    [['rapporti', '--somma', '--tutte'], /--tutte non serve/],
  ];
  for (const [argv, motivo] of storte) assert.match(M.controlliLocali('rapporti', argv), motivo, argv.join(' '));
  assert.equal(M.controlliLocali('rapporti', ['rapporti', '1790', '--sottonumeri']), '');
  const s = serverFinto(t, {});
  assert.equal(await M.main(['rapporti', '--limite', '0'], CHIAVE), 1);
  assert.deepEqual(s.corpi, [], 'il server non è stato chiamato');
});

test('il tetto della pagina lo decide il server: una pagina più grande arriva a lui, e il suo rifiuto col numero torna com è', async (t) => {
  assert.deepEqual(M.richiestaRapporti(['rapporti', '--limite', '500'], NOW).dati, { limite: 500 });
  assert.equal(M.controlliLocali('rapporti', ['rapporti', '--limite', '500', '--cursore', 'x.y']), '');
  const s = serverFinto(t, { rapporti: () => [200, { ok: false, reason: 'malformed', detail: 'limite è un intero da 1 a 200 (chiesto 500)' }] });
  assert.equal(await M.main(['rapporti', '--limite', '500'], CHIAVE), 4);
  assert.deepEqual(s.corpi.map((c) => c.dati), [{ limite: 500 }]);
  assert.match(s.err.join('\n'), /da 1 a 200 \(chiesto 500\)/);
});

test('il conto di una settimana per area, per ruolo e per numero, con le aree delle schede locali', async (t) => {
  const schede = cartellaTemporanea('filo-schede-costi-');
  writeFileSync(join(schede, '1790.json'), JSON.stringify({ numero: '1790', area: 'routine-strumenti', titolo_breve: 'x' }));
  writeFileSync(join(schede, '2001.json'), JSON.stringify({ numero: '2001', area: 'browser-schede', titolo_breve: 'y' }));
  const risposta = {
    ok: true, finestra: { daMs: NOW - 7 * 864e5, aMs: NOW, da: '2026-10-28T12:00:00.000Z', a: '2026-11-04T12:00:00.000Z' },
    costo: { usd: 160.5, biglietti: 13, conRapporto: 12 },
    perNumero: [
      { num: '#1790', usd: 79.5, biglietti: 7, conRapporto: 6 }, { num: '#2001', usd: 40, biglietti: 3, conRapporto: 3 },
      { num: 'cmp-1', usd: 31, biglietti: 2, conRapporto: 2 }, { num: '#1999', usd: 10, biglietti: 1, conRapporto: 1 },
    ],
    perRuolo: [{ ruolo: 'resolver', usd: 120, biglietti: 8, conRapporto: 8 }, { ruolo: 'compito', usd: 40.5, biglietti: 5, conRapporto: 4 }],
  };
  const s = serverFinto(t, { rapporti: [200, risposta] });
  assert.equal(await M.main(['rapporti', '--giorni', '7', '--somma', '--cartella', schede], CHIAVE), 0);
  assert.equal(s.corpi[0].op, 'rapporti');
  assert.equal(s.corpi[0].dati.somma, true);
  assert.ok(Date.parse(s.corpi[0].dati.da) > 0);
  const testo = s.out.join('\n');
  assert.match(testo, /^Finestra dal 2026-10-28T12:00:00\.000Z al 2026-11-04T12:00:00\.000Z: 160\.50 \$ su 13 biglietti \(12 col rapporto\)/);
  assert.match(testo, /Per area:\n {2}routine-strumenti: 79\.50 \$ su 7 biglietti[^\n]*\n {2}browser-schede: 40\.00 \$[^\n]*\n {2}\(senza feedback[^\n]*: 31\.00 \$[^\n]*\n {2}\?: 10\.00 \$/);
  assert.match(testo, /Per ruolo:\n {2}resolver: 120\.00 \$/);
  assert.match(testo, /#1790 \[routine-strumenti\]: 79\.50 \$ su 7 biglietti \(6 col rapporto\)/);
});

test('oltre le righe per numero la somma dice quanti ne restano e quanto valgono', () => {
  const perNumero = Array.from({ length: M.COSTO_RIGHE_MAX + 3 }, (_, i) => ({ num: `#${100 + i}`, usd: 1, biglietti: 1, conRapporto: 1 }));
  const righe = M.righeCosto({ costo: { usd: perNumero.length, biglietti: perNumero.length, conRapporto: perNumero.length }, perNumero });
  assert.equal(righe.at(-1), '  e altri 3 numeri per 3.00 $: --json per l\'elenco intero');
  assert.match(righe.join('\n'), /Per area \(nessuna scheda locale: tutto in «\?»\):/);
});

test('un feedback a pagine: --tutte segue il cursore fino all ultima e stampa tutto, col conto', async (t) => {
  const pagine = {
    '': { ok: true, numero: '#1790', costo: { usd: 79.5, biglietti: 3, conRapporto: 3 }, rapporti: [{ ticket: 'c' }, { ticket: 'b' }], cursore: 'b' },
    b: { ok: true, numero: '#1790', costo: { usd: 79.5, biglietti: 3, conRapporto: 3 }, rapporti: [{ ticket: 'a' }], cursore: null },
  };
  const s = serverFinto(t, { rapporti: (b) => [200, pagine[b.dati.cursore || '']] });
  assert.equal(await M.main(['rapporti', '1790', '--limite', '2', '--tutte'], CHIAVE), 0);
  assert.deepEqual(s.corpi.map((c) => c.dati), [{ numero: '1790', limite: 2, tutte: true }, { numero: '1790', limite: 2, tutte: true, cursore: 'b' }]);
  const stampato = JSON.parse(s.out.join('\n'));
  assert.deepEqual(stampato.rapporti.map((r) => r.ticket), ['c', 'b', 'a']);
  assert.deepEqual(stampato.costo, { usd: 79.5, biglietti: 3, conRapporto: 3 });
  assert.equal(stampato.pagine, 2);
  assert.equal(stampato.cursore, null);
});

test('un rifiuto del server a metà delle pagine arriva com è, e un cursore che non finisce si ferma col numero', async () => {
  const rifiuto = await M.tutteLePagine(async (d) => (d.cursore ? { ok: false, reason: 'malformed', detail: 'cursore' } : { ok: true, rapporti: [{}], cursore: 'x' }), {});
  assert.deepEqual(rifiuto, { ok: false, reason: 'malformed', detail: 'cursore' });
  const giro = await M.tutteLePagine(async () => ({ ok: true, rapporti: [], cursore: 'sempre' }), {});
  assert.equal(giro.reason, 'troppe_pagine');
  assert.match(giro.detail, new RegExp(`oltre ${M.RAPPORTI_PAGINE_MAX} pagine`));
});

// #3103: `rapporti --giorni 7 --cache` passava il tetto di chiamate del biglietto e moriva su «biglietto non vivo».
test('rapporti --cache chiede la finestra a pagine piene e, sul tetto di chiamate, aspetta quanto dice il server e riprende dalla stessa pagina', async (t) => {
  const finestra = { da: '2026-10-28T12:00:00.000Z', a: '2026-11-04T12:00:00.000Z' };
  const pagine = {
    '': { ok: true, finestra, rapporti: BIGLIETTI_CACHE.slice(0, 2), cursore: 'p2' },
    p2: { ok: true, finestra, rapporti: BIGLIETTI_CACHE.slice(2), cursore: null },
  };
  const tetto = { ok: false, reason: 'rate_limited', detail: 'oltre 30 chiamate al minuto con questo biglietto: riprova fra 12 s', riprovaFraMs: 12000 };
  let rifiutate = 0;
  const s = serverFinto(t, { rapporti: (b) => (b.dati.cursore === 'p2' && rifiutate++ < 1 ? [429, tetto] : [200, pagine[b.dati.cursore || '']]) });
  const attese = [];
  const prima = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...a) => { attese.push(ms); return prima(fn, 0, ...a); };
  t.after(() => { globalThis.setTimeout = prima; });
  assert.equal(await M.main(['rapporti', '--giorni', '7', '--cache'], CHIAVE), 0);
  globalThis.setTimeout = prima;
  assert.deepEqual(s.corpi.map((c) => [c.dati.tutte, c.dati.cursore]), [[true, undefined], [true, 'p2'], [true, 'p2']]);
  assert.ok(attese.includes(13000), `pause: ${attese.join(', ')}`);
  assert.match(s.err.join('\n'), /Pausa di 13 s alla pagina 2: oltre 30 chiamate al minuto con questo biglietto/);
  assert.match(s.out.join('\n'), /\n {2}TOTALE: 3 biglietti/);
});

test('un tetto che non passa dopo le pause torna col suo numero; senza attesa dal server si aspetta il minuto intero', async () => {
  const pause = [];
  const avvisi = [];
  const tetto = { ok: false, reason: 'rate_limited', detail: 'oltre 30 chiamate al minuto con questo biglietto: riprova fra 40 s', riprovaFraMs: 40000 };
  let chiamate = 0;
  const r = await M.tutteLePagine(async () => { chiamate += 1; return tetto; }, {}, { aspetta: async (ms) => pause.push(ms), avvisa: (x) => avvisi.push(x) });
  assert.deepEqual(r, tetto);
  assert.equal(chiamate, 4);
  assert.deepEqual(pause, [41000, 41000, 41000]);
  assert.equal(avvisi.length, 3);
  const P = await import('../../scripts/lib/rapporti-pagine.mjs');
  assert.equal(P.pausaDelTetto({ reason: 'rate_limited', detail: 'oltre 120 chiamate al minuto' }), 60000);
  assert.equal(P.pausaDelTetto({ riprovaFraMs: 10 * 60 * 1000 }), 121000, 'un’attesa fuori misura non ferma il comando per dieci minuti');
  // Un rifiuto che non è il tetto non aspetta.
  const altro = await M.tutteLePagine(async () => ({ ok: false, reason: 'dead_ticket', detail: 'biglietto non vivo: rilasciato' }), {}, { aspetta: async () => assert.fail('ha aspettato') });
  assert.equal(altro.reason, 'dead_ticket');
});

// #2121: la misura della cache dei sotto-agenti deve costare un comando, perché il confronto si rifà ogni settimana.
const BIGLIETTI_CACHE = [
  {
    ticket: 'v1', ruolo: 'verifier', attese: [{ cosa: 'Bash: unit', secondi: 424 }, { cosa: 'Bash: x', secondi: 299 }, { cosa: 'Bash: y', secondi: 300 }],
    report: { role: 'verifier', models: ['claude-opus-5-5'], costUsd: 20, turns: 50, rewarmTurns: 2, rewarmTokens: 100000, tokens: { cacheWrite: 1000000 } },
  },
  { ticket: 'v2', ruolo: 'verifier', attese: [{ cosa: 'Bash: suite', secondi: 600 }] },
  { ticket: 'm1', report: { role: 'manutentore', models: ['claude-fable-5-1'], costUsd: 4, turns: 10, rewarmTurns: 0, rewarmTokens: 0, tokens: { cacheWrite: 100000 } } },
];

test('rapporti --cache: per ruolo la cache scritta, i rewarm, le attese oltre i 5 minuti e il saldo dell ora ai prezzi del listino', () => {
  const c = M.contoCache(BIGLIETTI_CACHE);
  const v = c.perRuolo.find((g) => g.ruolo === 'verifier');
  const m = c.perRuolo.find((g) => g.ruolo === 'manutentore');
  assert.deepEqual(c.perRuolo.map((g) => g.ruolo), ['verifier', 'manutentore']);
  assert.equal(v.biglietti, 2);
  assert.equal(v.conRapporto, 1);
  // Le attese dal biglietto, da 300 s in su: anche quelle di un biglietto senza rapporto.
  assert.equal(v.attese, 3);
  assert.equal(v.bigliettiConAttese, 2);
  // Opus 5.5: scrittura 5 $/M, a un'ora 8 $/M, lettura 0,2 $/M.
  const vicino = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} contro ${b}`);
  vicino(v.cacheUsd, 5); vicino(v.sovrapprezzo, 3); vicino(v.risparmioMax, 0.48); vicino(v.saldo, -2.52); vicino(v.soglia, 0.625);
  vicino(v.rewarmUsd, 0.5);
  // Fable 5.1: 12,5 → 20 $/M, il ruolo letto dal rapporto quando il biglietto non lo porta.
  vicino(m.cacheUsd, 1.25); vicino(m.sovrapprezzo, 0.75); vicino(m.risparmioMax, 0);
  assert.equal(c.totale.biglietti, 3);
  vicino(c.totale.usd, 24); vicino(c.totale.saldo, 0.48 - 3.75);
});

test('rapporti --cache legge tutte le pagine della finestra e stampa una riga per ruolo col totale; --json dà i numeri', async (t) => {
  assert.equal(M.richiestaRapporti(['rapporti', '--giorni', '7', '--cache'], NOW).tutte, true);
  assert.match(M.controlliLocali('rapporti', ['rapporti', '--cache', '--somma']), /--cache le legge tutte/);
  assert.match(M.controlliLocali('rapporti', ['rapporti', '--cache', '--cursore', 'x']), /il cursore non serve/);
  const finestra = { da: '2026-10-28T12:00:00.000Z', a: '2026-11-04T12:00:00.000Z' };
  const pagine = {
    '': { ok: true, finestra, rapporti: BIGLIETTI_CACHE.slice(0, 2), cursore: 'p2' },
    p2: { ok: true, finestra, rapporti: BIGLIETTI_CACHE.slice(2), cursore: null },
  };
  const s = serverFinto(t, { rapporti: (b) => [200, pagine[b.dati.cursore || '']] });
  assert.equal(await M.main(['rapporti', '--giorni', '7', '--cache'], CHIAVE), 0);
  assert.equal(s.corpi.length, 2);
  assert.equal(s.corpi[0].dati.somma, undefined);
  const testo = s.out.join('\n');
  assert.match(testo, /^Cache dei sotto-agenti dal 2026-10-28T12:00:00\.000Z al 2026-11-04T12:00:00\.000Z/);
  assert.match(testo, /\n {2}verifier: 2 biglietti \(1 col rapporto\) · 20\.00 \$ · cache scritta 1\.00 M tok = 5\.00 \$ \(25\.0 % del costo\) · rewarm 2 su 50 turni, 0\.10 M tok = 0\.50 \$ \(10\.0 % della cache scritta\) · attese ≥300 s: 3 su 2 biglietti · ora: sovrapprezzo 3\.00 \$, risparmio max 0\.48 \$, saldo −2\.52 \$ \(conviene sopra il 62\.5 % di rewarm\)/);
  assert.match(testo, /\n {2}manutentore: 1 biglietti/);
  assert.match(testo, /\n {2}TOTALE: 3 biglietti \(2 col rapporto\) · 24\.00 \$[^\n]*saldo −3\.27 \$/);

  const j = serverFinto(t, { rapporti: (b) => [200, pagine[b.dati.cursore || '']] });
  assert.equal(await M.main(['rapporti', '--giorni', '7', '--cache', '--json'], CHIAVE), 0);
  const o = JSON.parse(j.out.join('\n'));
  assert.deepEqual(o.finestra, finestra);
  assert.equal(o.totale.biglietti, 3);
  assert.equal(o.perRuolo[0].ruolo, 'verifier');
});

test('rapporti --cache: i dollari scritti dal rapporto vincono sulla stima al primo modello, e i rapporti stimati si contano', () => {
  const cache = { scrittaUsd: 2, rewarmUsd: 0.4, sovrapprezzoOraUsd: 1.1, risparmioOraUsd: 0.3, risparmioSeTuttoUsd: 1.9 };
  const c = M.contoCache([
    // Opus col sotto-agente Haiku: la stima al primo modello direbbe 5 $ di cache scritta.
    { ruolo: 'verifier', report: { role: 'verifier', models: ['claude-opus-5-5', 'claude-haiku-5-5'], costUsd: 10, turns: 9, rewarmTokens: 100000, tokens: { cacheWrite: 1000000 }, cache } },
    ...BIGLIETTI_CACHE,
  ]);
  const v = c.perRuolo.find((g) => g.ruolo === 'verifier');
  const vicino = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} contro ${b}`);
  vicino(v.cacheUsd, 2 + 5); vicino(v.rewarmUsd, 0.4 + 0.5); vicino(v.sovrapprezzo, 1.1 + 3); vicino(v.risparmioMax, 0.3 + 0.48);
  assert.equal(v.stimati, 1);
  assert.equal(c.totale.stimati, 2);
  assert.match(M.righeCache(c).join('\n'), /\n2 rapporti senza i dollari della cache/);
  assert.doesNotMatch(M.righeCache(M.contoCache([{ report: { cache, tokens: {} } }])).join('\n'), /senza i dollari/);
});

// #2869: sotto ogni ruolo, cosa riempie il contesto e cosa ha preceduto i rewarm, sommati sui rapporti che li portano.
test('rapporti --cache somma per ruolo i token dei risultati per strumento e i rewarm per causa, e li stampa sotto la riga del ruolo', () => {
  const report = (perStrumento, perCausa) => ({
    role: 'resolver', models: ['claude-opus-5-5'], costUsd: 50, turns: 300, rewarmTurns: 3, rewarmTokens: 300000, tokens: { cacheWrite: 2000000 },
    contesto: { tokPerCar: 0.5, misurata: true, tok: 0, perStrumento, bash: [], risultati: [] },
    rewarm: { perCausa, voci: [] },
  });
  const c = M.contoCache([
    { ruolo: 'resolver', report: report({ Bash: { n: 10, tok: 300000 }, Read: { n: 4, tok: 100000 } }, { Agent: { turni: 2, tok: 200000, usd: 1, s: 900, scaduti: 2, scadutiUsd: 1 } }) },
    { ruolo: 'resolver', report: report({ Bash: { n: 5, tok: 100000 } }, { Agent: { turni: 1, tok: 100000, usd: 0.5, s: 30, scaduti: 0, scadutiUsd: 0 }, Bash: { turni: 1, tok: 50000, usd: 2, s: 400, scaduti: 1, scadutiUsd: 2 } }) },
    // Un rapporto nato prima dei due campi conta nel resto, non qui.
    { ruolo: 'resolver', report: { role: 'resolver', costUsd: 5, turns: 10, tokens: { cacheWrite: 1 } } },
    { ruolo: 'verifier', report: { role: 'verifier', costUsd: 1, turns: 5, tokens: { cacheWrite: 1 } } },
  ]);
  const r = c.perRuolo.find((g) => g.ruolo === 'resolver');
  assert.equal(r.biglietti, 3);
  assert.equal(r.conContesto, 2);
  assert.deepEqual(r.contesto, { Bash: { n: 15, tok: 400000 }, Read: { n: 4, tok: 100000 } });
  assert.equal(r.conCause, 2);
  assert.deepEqual(r.cause, {
    Agent: { turni: 3, tok: 300000, usd: 1.5, s: 930, scaduti: 2, scadutiUsd: 1 },
    Bash: { turni: 1, tok: 50000, usd: 2, s: 400, scaduti: 1, scadutiUsd: 2 },
  });
  assert.deepEqual(c.totale.cause, r.cause);
  const testo = M.righeCache(c).join('\n');
  assert.match(testo, /\n {2}resolver: 3 biglietti[^\n]*\n {4}contesto, token dei risultati \(2 rapporti\): 0\.50 M tok · Bash 0\.40 M tok \(80\.0 %, 15 risultati\), Read 0\.10 M tok \(20\.0 %, 4 risultati\)\n {4}rewarm per causa \(2 rapporti\): Bash 1 = 2\.00 \$ \(attesa media 400 s, 1 oltre 300 s = 2\.00 \$\), Agent 3 = 1\.50 \$ \(attesa media 310 s, 2 oltre 300 s = 1\.00 \$\)\n {4}rewarm dopo un'attesa oltre 270 s, per comando \(2 rapporti, voci elencate\): nessuno\n {2}verifier/);
  // Un ruolo senza rapporti nuovi non ha righe di dettaglio; il totale sì.
  assert.match(testo, /\n {2}verifier: [^\n]*\n {2}TOTALE: [^\n]*\n {4}contesto, token dei risultati \(2 rapporti\)/);
});

// #2793: quali comandi di prova tengono il ruolo fermo oltre i 4 minuti e mezzo, e quanto costa la riscrittura che segue.
test('rapporti --cache divide per comando di prova i rewarm dopo un’attesa oltre 270 s, e conta quelle spostate in sottofondo', () => {
  const voce = (strumento, cosa, s, usd) => ({ strumento, cosa, s, tok: 100000, usd });
  const report = (voci) => ({ role: 'verifier', costUsd: 30, turns: 100, tokens: { cacheWrite: 1 }, rewarm: { perCausa: {}, voci } });
  const c = M.contoCache([
    { ruolo: 'verifier', report: report([
      voce('Bash', 'npx playwright test tests/verifica/2555 (spostata)', 501, 1.2),
      voce('Bash', 'npx playwright test tests/verifica/2555', 300, 1),
      voce('Bash', 'npm run finish:check', 280, 2),
      // Sotto il tetto non si conta: la cache non era a rischio.
      voce('Bash', 'npm run test:unit', 200, 3),
    ]) },
    { ruolo: 'resolver', report: report([
      voce('Bash', 'npm run test:unit', 400, 1.5),
      voce('Bash', 'node "/tmp/filo-strumenti-1/scripts/spec-su-main.mjs" tests/x.spec.mjs', 330, 1),
      voce('Bash', 'npx playwright test tests/x.spec.mjs --workers 2', 290, 0.5),
      voce('Agent', 'Lettura del diff', 600, 1),
      voce('notifica', 'Background command finished', 900, 2),
      voce('Bash', 'git log', 280, 0.1),
    ]) },
  ]);
  const v = c.perRuolo.find((g) => g.ruolo === 'verifier');
  assert.equal(v.conVoci, 1);
  assert.deepEqual(v.oltre, {
    'prove del giro': { turni: 2, s: 801, usd: 2.2, spostate: 1 },
    'finish:check': { turni: 1, s: 280, usd: 2, spostate: 0 },
  });
  const r = c.perRuolo.find((g) => g.ruolo === 'resolver');
  assert.deepEqual(Object.keys(r.oltre).sort(), ['altro comando', 'notifica', 'sotto-agente', 'spec mirati', 'spec-su-main', 'unit']);
  assert.equal(c.totale.conVoci, 2);
  const testo = M.righeCache(c).join('\n');
  assert.match(testo, /\n {2}verifier: [^\n]*\n {4}rewarm per causa[^\n]*\n {4}rewarm dopo un'attesa oltre 270 s, per comando \(1 rapporti, voci elencate\): prove del giro 2 = 2\.20 \$ \(attesa media 401 s, 1 spostate in sottofondo al timeout\), finish:check 1 = 2\.00 \$ \(attesa media 280 s\)\n/);
  assert.match(testo, /TOTALE: [^\n]*(\n {4}[^\n]*)*\n {4}rewarm dopo un'attesa oltre 270 s, per comando \(2 rapporti, voci elencate\): prove del giro 2 = 2\.20 \$/);
});

test('ogni comando di prova che i ruoli nominano ha la sua famiglia nel conto delle attese', () => {
  const f = (cosa) => M.famigliaAttesa({ strumento: 'Bash', cosa });
  assert.equal(f('npm run finish:check'), 'finish:check');
  assert.equal(f('npm run test:importanti'), 'prove importanti');
  assert.equal(f('npm run test:unit -- tests/unit/x.test.mjs'), 'unit');
  assert.equal(f('npx playwright test tests/verifica/2793'), 'prove del giro');
  assert.equal(f('node "/tmp/filo-strumenti-1/scripts/spec-su-main.mjs" tests/a.spec.mjs'), 'spec-su-main');
  assert.equal(f('node "/tmp/filo-strumenti-1/scripts/prova-test-nuovi.mjs"'), 'prova-test-nuovi');
  assert.equal(f('node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" deliver status --status done'), 'consegna');
  assert.equal(f('npm run test:prova -- --compito "x"'), 'test:prova');
  assert.equal(f('FILO_TEST_SCALE=1.25 npx playwright test tests/a.spec.mjs'), 'spec mirati');
  assert.equal(f('git status'), 'altro comando');
  assert.equal(M.famigliaAttesa({ strumento: 'Task' }), 'sotto-agente');
  assert.equal(M.famigliaAttesa({ strumento: 'compattazione' }), 'compattazione');
});

// #2188: i rifiuti di Edit si misurano prima e dopo con un comando, dalla nota del rapporto o, per i rapporti nati
// prima della nota, dagli strumenti falliti del biglietto.
const NOTA_NUOVA = 'rifiuti di scrittura: non letto 4 (letto prima 1, letto in un\'altra cartella 0, solo dalla shell 2, mai letto 1), modificato dopo la lettura 1 (shell in mezzo 1, senza shell in mezzo 0)';
const BIGLIETTI_RIFIUTI = [
  { ticket: 'v1', ruolo: 'verifier', report: { role: 'verifier', notes: ['altro', NOTA_NUOVA] },
    // La nota vince sull'elenco, che è a budget: le stesse voci non si contano due volte.
    strumentiFalliti: [{ nome: 'Edit', errore: 'File has not been read yet. Read it first before writing to it.' }] },
  { ticket: 'v2', ruolo: 'verifier', report: { role: 'verifier', notes: [] },
    strumentiFalliti: [
      { nome: 'Edit', errore: 'File has not been read yet. Read it first before writing to it.', poi: 'Read' },
      { nome: 'Write', errore: 'File has not been read yet. Read it first before writing to it.' },
      { nome: 'Edit', errore: 'File has been modified since read, either by the user or by a linter. Read it again before attempting to write it.' },
      { nome: 'Bash: unit', errore: 'exit 1: File has not been read yet' },
    ] },
  { ticket: 'n1', ruolo: 'new-work', report: { role: 'new-work', notes: [] } },
];

test('rapporti --rifiuti: per ruolo i rifiuti per file non letto e modificato, con la causa dalla nota, e al giorno', () => {
  const finestra = { da: '2026-10-28T12:00:00.000Z', a: '2026-11-04T12:00:00.000Z' };
  const c = M.contoRifiuti(BIGLIETTI_RIFIUTI, finestra);
  const v = c.perRuolo.find((g) => g.ruolo === 'verifier');
  assert.deepEqual(c.perRuolo.map((g) => g.ruolo), ['verifier', 'new-work']);
  assert.deepEqual(v.nonLetto, { prima: 1, altraCartella: 0, shell: 2, mai: 1, senzaCausa: 2 });
  assert.deepEqual(v.modificato, { shell: 1, senzaShell: 0, senzaCausa: 1 });
  assert.equal(v.nonLettoTot, 6);
  assert.equal(v.conRifiuti, 2);
  assert.equal(c.totale.biglietti, 3);
  assert.equal(c.totale.dalSoloElenco, 1);
  assert.equal(c.totale.nonLettoAlGiorno, 6 / 7);
  const testo = M.righeRifiuti(c, finestra).join('\n');
  assert.match(testo, /^Edit e Write rifiutati dal 2026-10-28T12:00:00\.000Z al 2026-11-04T12:00:00\.000Z, per ruolo:/);
  assert.match(testo, /\n {2}verifier: 2 biglietti \(2 con rifiuti\) · non letto 6 \(letto prima 1, solo dalla shell 2, mai letto 1, senza causa 2\) · modificato dopo la lettura 2 \(shell in mezzo 1, senza causa 1\)/);
  assert.match(testo, /\n {2}new-work: 1 biglietti \(0 con rifiuti\) · non letto 0 · modificato dopo la lettura 0/);
  assert.match(testo, /\nNon letto: 0\.9 al giorno su 7\.0 giorni\./);
  assert.match(testo, /\n1 rapporti senza la nota dei rifiuti/);
});

test('rapporti --rifiuti legge tutte le pagine e stampa il conto; non va con --cache, --somma o un cursore', async (t) => {
  assert.equal(M.richiestaRapporti(['rapporti', '--giorni', '7', '--rifiuti'], NOW).tutte, true);
  assert.match(M.controlliLocali('rapporti', ['rapporti', '--rifiuti', '--cache']), /un conto per volta/);
  assert.match(M.controlliLocali('rapporti', ['rapporti', '--rifiuti', '--somma']), /--rifiuti le legge tutte/);
  assert.match(M.controlliLocali('rapporti', ['rapporti', '--rifiuti', '--cursore', 'x']), /--rifiuti legge la finestra intera/);
  const finestra = { da: '2026-11-03T12:00:00.000Z', a: '2026-11-04T12:00:00.000Z' };
  const pagine = {
    '': { ok: true, finestra, rapporti: BIGLIETTI_RIFIUTI.slice(0, 1), cursore: 'p2' },
    p2: { ok: true, finestra, rapporti: BIGLIETTI_RIFIUTI.slice(1), cursore: null },
  };
  const s = serverFinto(t, { rapporti: (b) => [200, pagine[b.dati.cursore || '']] });
  assert.equal(await M.main(['rapporti', '--giorni', '1', '--rifiuti'], CHIAVE), 0);
  assert.equal(s.corpi.length, 2);
  assert.match(s.out.join('\n'), /\n {2}TOTALE: 3 biglietti \(2 con rifiuti\) · non letto 6 [^\n]*\nNon letto: 6\.0 al giorno su 1\.0 giorni\./);
  const j = serverFinto(t, { rapporti: (b) => [200, pagine[b.dati.cursore || '']] });
  assert.equal(await M.main(['rapporti', '--giorni', '1', '--rifiuti', '--json'], CHIAVE), 0);
  const o = JSON.parse(j.out.join('\n'));
  assert.equal(o.totale.nonLettoTot, 6);
  assert.equal(o.totale.modificatoTot, 2);
});

// #2123: l'insieme delle sessioni, su rapporti finti come li dà il server (una riga per biglietto).
const BIGLIETTI_SESSIONI = [
  {
    ticket: 'a', role: 'resolver', num: '#100', createdAtMs: 1,
    report: {
      // Come arriva dal rilascio: la spesa per modello e il contesto iniziale stanno nelle note.
      role: 'resolver', costUsd: 10, models: ['claude-opus-5-5', 'claude-haiku-5-5'],
      orchestrator: { costUsd: 1 },
      tools: { errors: 3 },
      notes: [
        'spesa per modello: claude-opus-5-5 8.0000 $ in 30 turni; claude-haiku-5-5 2.0000 $ in 20 turni',
        'contesto iniziale: prima richiesta 40000, dopo il ruolo 60000',
        'orchestratore: spesa per modello: claude-opus-5-5 1.0000 $ in 3 turni',
      ],
    },
    strumentiFalliti: [
      { nome: 'Bash: npm run test:unit', errore: 'npm ERR! code ENOENT at /tmp/filo-lavori/1/package.json' },
      { nome: 'Edit', errore: 'File has not been read yet. Read it first before writing to it.' },
      { nome: 'Bash: npm ci', errore: 'npm ERR! code ENOENT at /tmp/filo-lavori/2/package.json' },
    ],
    attese: [{ cosa: 'Bash: npm run finish:check', secondi: 2463 }, { cosa: 'API: attesa dichiarata dal fornitore', secondi: 5000 }],
  },
  {
    ticket: 'b', role: 'verifier', num: '#101', createdAtMs: 2,
    report: { costUsd: 4, models: ['claude-sonnet-5'], tools: { errors: 2 }, contestoIniziale: { primo: 30000, ruolo: 0 } },
    strumentiFalliti: [{ nome: 'Bash: npm ci', errore: 'npm ERR! code ENOENT at /tmp/filo-lavori/3/package.json' }],
    attese: [{ cosa: 'Grep', secondi: 45 }],
  },
  // Un server che conservasse i due campi: valgono come le note.
  { ticket: 'c', role: 'resolver', num: '#102', createdAtMs: 3,
    report: { costUsd: 3, models: ['claude-opus-5-5'], perModello: { 'claude-opus-5-5': { usd: 3, turni: 9 } }, contestoIniziale: { primo: 50000, ruolo: 80000 } } },
  // Nato prima del campo, con più modelli: la sua spesa non si divide, e si dice quanta è.
  { ticket: 'd', role: 'resolver', num: '#103', createdAtMs: 4, report: { costUsd: 2, models: ['claude-opus-5-5', 'claude-haiku-5-5'], contestoIniziale: { primo: 42000, ruolo: 62000 } } },
  { ticket: 'e', role: 'resolver', num: '#104', createdAtMs: 5, report: { costUsd: 0, contestoIniziale: { primo: 60000, ruolo: 90000 } } },
  { ticket: 'f', role: 'verifier', num: '#105', createdAtMs: 6, nonFidato: true },
];

test('rapporti --sessioni: spesa per modello dalle note o dai campi, falliti per causa e strumento, le più lente, contesto iniziale per ruolo', () => {
  const c = M.contoSessioni(BIGLIETTI_SESSIONI);
  assert.equal(c.biglietti, 6);
  assert.equal(c.conRapporto, 5);
  assert.equal(c.nonFidati, 1);
  assert.equal(c.usd, 20);
  assert.deepEqual(c.perModello, [
    { modello: 'claude-opus-5-5', usd: 12, biglietti: 2 },
    { modello: 'claude-sonnet-5', usd: 4, biglietti: 1 },
    { modello: 'claude-haiku-5-5', usd: 2, biglietti: 1 },
  ]);
  assert.deepEqual(c.senzaDettaglio, { usd: 2, parti: 1 });
  // Lo stesso errore da cartelle diverse e strumenti diversi è una causa sola.
  assert.deepEqual(c.falliti.perCausa.map((x) => [x.strumento, x.causa, x.n, x.biglietti, x.ruoli]), [
    ['Bash', 'npm ERR! code ENOENT at …', 3, 2, ['resolver', 'verifier']],
    ['Edit', 'File has not been read yet. Read it first before writing to it.', 1, 1, ['resolver']],
  ]);
  assert.deepEqual(c.falliti.perStrumento.map((x) => [x.strumento, x.n]), [['Bash', 3], ['Edit', 1]]);
  assert.deepEqual([c.falliti.elencati, c.falliti.dichiarati, c.falliti.biglietti], [4, 5, 2]);
  // L'attesa del fornitore non è una chiamata.
  assert.deepEqual(c.lente.map((x) => [x.secondi, x.ruolo, x.num, x.cosa]), [[2463, 'resolver', '#100', 'Bash: npm run finish:check'], [45, 'verifier', '#101', 'Grep']]);
  assert.equal(c.attese, 3);
  assert.deepEqual(c.contestoIniziale, [
    { ruolo: 'resolver', primo: { n: 4, media: 48000, primaMeta: 45000, secondaMeta: 51000 }, conIlRuolo: { n: 4, media: 73000, primaMeta: 70000, secondaMeta: 76000 } },
    { ruolo: 'verifier', primo: { n: 1, media: 30000 }, conIlRuolo: null },
  ]);

  const testo = M.righeSessioni(c, { da: '2026-10-28', a: '2026-11-04' }).join('\n');
  assert.match(testo, /^Sessioni dal 2026-10-28 al 2026-11-04: 6 biglietti \(5 col rapporto, 1 non fidati: solo numeri/);
  assert.match(testo, /\nSpesa per modello, 20\.00 \$ in tutto:\n {2}claude-opus-5-5 \(Opus 5\.5\): 12\.00 \$ \(60\.0 %\) in 2 biglietti\n {2}claude-sonnet-5 \(Sonnet 5\): 4\.00 \$/);
  assert.match(testo, /\n {2}senza la divisione per modello[^\n]*: 2\.00 \$ \(10\.0 %\) in 1 parti/);
  assert.match(testo, /\nChiamate fallite per causa, 4 in 2 biglietti; i rapporti ne dichiarano 5[^\n]*\n {2}Bash · npm ERR! code ENOENT at …: 3 \(75\.0 %\) in 2 biglietti \(resolver, verifier\)/);
  assert.match(testo, /\n {2}41 min 3 s · resolver #100 · Bash: npm run finish:check\n {2}45 s · verifier #101 · Grep/);
  assert.match(testo, /\n {2}resolver: prima richiesta 48\.0k su 4 \(45\.0k → 51\.0k\) · dopo le istruzioni del ruolo 73\.0k su 4 \(70\.0k → 76\.0k\)/);
  assert.match(testo, /\n {2}verifier: prima richiesta 30\.0k su 1 · dopo le istruzioni del ruolo -/);
});

// #3502: quale Opus gira dietro «opus» lo decide il Claude Code installato, e una macchina ferma indietro non si vedeva.
test('rapporti --sessioni: una riga dice quanti worker hanno girato su un Opus più vecchio dell\'ultimo a listino', () => {
  const riga = (biglietti) => M.righeSessioni(M.contoSessioni(biglietti)).filter((r) => /Opus più vecchio/.test(r));
  assert.deepEqual(riga(BIGLIETTI_SESSIONI), ['  worker su un Opus più vecchio di 5.6: 3 biglietti (Opus 5.5 in 3)']);
  assert.deepEqual(riga([
    { ticket: 'a', role: 'resolver', report: { costUsd: 1, models: ['claude-opus-5-5', 'claude-opus-5'] } },
    { ticket: 'b', role: 'verifier', report: { costUsd: 1, models: [], notes: ['spesa per modello: claude-opus-5-5 1.0000 $ in 3 turni'] } },
  ]), ['  worker su un Opus più vecchio di 5.6: 2 biglietti (Opus 5.5 in 2, Opus 5 in 1)']);
  // L'ultima, una più nuova, un'altra famiglia, e l'orchestratore, che non è un worker.
  assert.deepEqual(riga([
    { ticket: 'c', role: 'resolver', report: { costUsd: 1, models: ['claude-opus-5-6', 'claude-opus-5-7', 'claude-haiku-4-5'],
      orchestrator: { costUsd: 1, models: ['claude-opus-5-5'] }, notes: ['orchestratore: spesa per modello: claude-opus-5-5 1.0000 $ in 3 turni'] } },
  ]), []);
});

test('rapporti --sessioni senza niente da contare dice «nessuna» in ogni voce, e oltre dieci cause conta le altre', () => {
  const vuoto = M.righeSessioni(M.contoSessioni([]));
  assert.equal(vuoto.filter((r) => /^ {2}nessun/.test(r)).length, 6, vuoto.join('\n'));
  const tante = Array.from({ length: 12 }, (_, i) => ({ ticket: `t${i}`, role: 'resolver', strumentiFalliti: [{ nome: `Strumento${String.fromCharCode(65 + i)}`, errore: 'rotto' }] }));
  const testo = M.righeSessioni(M.contoSessioni(tante)).join('\n');
  assert.match(testo, /\n {2}e altre 2 cause: --json per l'elenco intero/);
  assert.match(testo, /\n {2}e altre 2 voci: --json per l'elenco intero/);
});

// #4028: una ripartenza scusata non lascia un guasto, e si conta lo stesso; quella spiegata dalla memoria la dice solo la nota.
test('rapporti --sessioni conta i contenitori ripartiti sotto un worker, in coda e in guasto, anche dei non fidati', () => {
  const nota = (testo) => ({ notes: ['altro', testo] });
  const c = M.contoSessioni([
    { ticket: 'a', role: 'resolver', riavvio: { atMs: 1, volte: 1, inCoda: true }, report: nota('fermo dalla veglia: contenitore ripartito alle 09:40:03 UTC. Ultimo strumento: Bash.') },
    { ticket: 'b', role: 'resolver', nonFidato: true, riavvio: { atMs: 2, volte: 1, inCoda: true } },
    { ticket: 'c', role: 'verifier', riavvio: { atMs: 3, volte: 2, inCoda: false } },
    { ticket: 'd', role: 'fixer', report: nota('fermo dalla veglia: contenitore ripartito alle 04:33:00 UTC. Ultimo strumento: Bash.') },
    { ticket: 'e', role: 'fixer', riavvio: null, report: nota('fermo dalla veglia: Ultimo strumento: Bash.') },
  ]);
  assert.deepEqual(c.ripartenze, { inCoda: 2, guasti: 2 });
  assert.match(M.righeSessioni(c).join('\n'), /\nContenitori ripartiti da soli sotto un worker: 4 \(2 col lavoro subito in coda, 2 finiti in guasto\)/);
});

// #3262: la misura del successo è nei rapporti: nessun messaggio fermo oltre il tetto, attese sommate entro la durata.
test('rapporti --sessioni: i messaggi fermi per più chiamate in fila, e i biglietti con attese sommate oltre la durata', () => {
  const c = M.contoSessioni([
    { ticket: 'v1', role: 'verifier', num: '#1857', createdAtMs: 1, attese: [{ cosa: 'Bash: Wait (aspetta ×1)', secondi: 400 }, { cosa: 'Bash: Wait', secondi: 300 }],
      report: { durationS: 500, blocchiMessaggio: [{ cosa: 'testo che non si legge', chiamate: 4, aspetta: 4, s: 400 }, { chiamate: 3, aspetta: 1, s: 95 }] } },
    { ticket: 'v2', role: 'verifier', num: '#1716', createdAtMs: 2, attese: [{ cosa: 'Bash: Wait', secondi: 100 }, { cosa: 'API: attesa dichiarata dal fornitore', secondi: 900 }],
      report: { durationS: 200, blocchiMessaggio: [{ chiamate: 1, s: 999 }, { chiamate: 'x', s: 50 }] } },
    { ticket: 'v3', role: 'resolver', num: '#1', nonFidato: true, report: { durationS: 1, blocchiMessaggio: [{ chiamate: 2, aspetta: 2, s: 80 }] }, attese: [{ cosa: 'x', secondi: 60 }] },
  ]);
  assert.deepEqual(c.fermi.map((x) => [x.secondi, x.num, x.chiamate, x.aspetta]), [[400, '#1857', 4, 4], [95, '#1857', 3, 1]]);
  assert.equal(c.fermiTotali, 2);
  assert.equal(c.oltreDurata, 1, 'solo v1: 700 s su 500; in v2 l\'attesa del fornitore non è una chiamata');
  const testo = M.righeSessioni(c).join('\n');
  assert.match(testo, /\nMessaggi fermi per più chiamate in fila, i più lunghi \(su 2; biglietti con attese sommate oltre la loro durata: 1\):\n {2}6 min 40 s · verifier #1857 · aspetta ×4 nello stesso messaggio\n {2}1 min 35 s · verifier #1857 · 3 chiamate nello stesso messaggio, aspetta ×1/);
  assert.doesNotMatch(testo, /testo che non si legge/, 'il manutentore legge numeri, non il testo del rapporto');
});

test('la causa di un errore lascia fuori percorsi, testi fra virgolette e numeri, e tiene le parole', () => {
  assert.equal(M.causaErrore('Exit code 1  ENOENT: no such file, open \'/tmp/a b/x.json\''), 'Exit code N ENOENT: no such file, open \'…\'');
  assert.equal(M.causaErrore('Command timed out after 270000ms'), 'Command timed out after Nms');
  assert.equal(M.causaErrore('fatal: couldn\'t find remote ref worker/abc-20261206T0954'), 'fatal: couldn\'t find remote ref worker…');
  assert.equal(M.causaErrore('x'.repeat(300)).length, 100);
});

test('rapporti --sessioni legge tutte le pagine della finestra; non va con --somma, --cache o un cursore; --json dà i numeri', async (t) => {
  assert.equal(M.richiestaRapporti(['rapporti', '--giorni', '7', '--sessioni'], NOW).tutte, true);
  assert.match(M.controlliLocali('rapporti', ['rapporti', '--sessioni', '--cache']), /un conto per volta/);
  assert.match(M.controlliLocali('rapporti', ['rapporti', '--sessioni', '--somma']), /--sessioni le legge tutte/);
  assert.match(M.controlliLocali('rapporti', ['rapporti', '--sessioni', '--cursore', 'x']), /--sessioni legge la finestra intera/);
  const finestra = { da: '2026-10-28T12:00:00.000Z', a: '2026-11-04T12:00:00.000Z' };
  const pagine = {
    '': { ok: true, finestra, rapporti: BIGLIETTI_SESSIONI.slice(0, 3), cursore: 'p2' },
    p2: { ok: true, finestra, rapporti: BIGLIETTI_SESSIONI.slice(3), cursore: null },
  };
  const s = serverFinto(t, { rapporti: (b) => [200, pagine[b.dati.cursore || '']] });
  assert.equal(await M.main(['rapporti', '--giorni', '7', '--sessioni'], CHIAVE), 0);
  assert.equal(s.corpi.length, 2);
  assert.equal(s.corpi[0].dati.somma, undefined);
  assert.match(s.out.join('\n'), /^Sessioni dal 2026-10-28T12:00:00\.000Z al 2026-11-04T12:00:00\.000Z: 6 biglietti/);
  const j = serverFinto(t, { rapporti: (b) => [200, pagine[b.dati.cursore || '']] });
  assert.equal(await M.main(['rapporti', '--giorni', '7', '--sessioni', '--json'], CHIAVE), 0);
  const o = JSON.parse(j.out.join('\n'));
  assert.deepEqual(o.finestra, finestra);
  assert.equal(o.perModello[0].modello, 'claude-opus-5-5');
  assert.equal(o.falliti.perCausa[0].n, 3);
  assert.equal(o.lente.length, 2);
});

// #4490: un comando d'attesa ripetuto costava il 9% della spesa e nessuna vista lo mostrava.
test('rapporti --spesa: per ruolo, per numero di verifiche e per comando ripetuto, dalla voce più cara e con la quota', async (t) => {
  const ATTESA = 'node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" aspetta […]';
  // 200k token riletti a turno, a 0,2 $ per milione: 0,04 $ a chiamata.
  const report = (costUsd, bash, altro) => ({ models: ['claude-opus-5-5'], costUsd, turns: 100, tokens: { cacheRead: 20e6 }, contesto: { bash }, ...altro });
  const rapporti = [
    { role: 'verifier', num: '#1', report: report(9, [{ cosa: 'git status', n: 10, tok: 9000 }, { cosa: ATTESA, n: 50, tok: 100 }], { orchestrator: { costUsd: 1 } }) },
    // La stessa attesa da un'altra copia degli strumenti, con la riga tagliata.
    { role: 'verifier', num: '#1', report: report(20, [{ cosa: 'node "/tmp/filo-strumenti-12/scripts/routine-channel.mjs" aspetta […]; echo "EXI…', n: 25, tok: 100 }]) },
    { role: 'resolver', num: '#2', report: report(8, []) },
    // Il rapporto porta il cumulato del contenitore: conta solo la parte di questo biglietto, comandi compresi.
    { role: 'resolver', num: '#1', costoNetto: { usd: 5 }, report: report(10, [{ cosa: ATTESA, n: 20, tok: 100 }]) },
    // Nato prima dei campi, senza rapporto, e non fidato: contano per quello che portano, e niente si rompe.
    { role: 'verifier', num: '#2', report: { costUsd: 2 } },
    { role: 'resolver', num: '#3' },
    { role: 'verifier', num: '#3', nonFidato: true, reportAtMs: 5 },
    { role: 'manutentore', num: '', report: { costUsd: 5 } },
    null,
  ];
  const finestra = { da: '2026-12-23T00:00:00.000Z', a: '2027-01-01T00:00:00.000Z' };
  const s = serverFinto(t, { rapporti: (b) => [200, b.dati.cursore ? { ok: true, finestra, rapporti: rapporti.slice(3), cursore: null } : { ok: true, finestra, rapporti: rapporti.slice(0, 3), cursore: 'p2' }] });
  assert.equal(await M.main(['rapporti', '--da', '2026-12-23', '--a', '2027-01-01', '--spesa'], CHIAVE), 0);
  assert.deepEqual(s.out.join('\n').split('\n'), [
    'Dove va la spesa dal 2026-12-23T00:00:00.000Z al 2027-01-01T00:00:00.000Z: 50.00 $ su 8 biglietti (2 senza un rapporto leggibile)',
    'Per ruolo:',
    '  verifier: 32.00 $ (64.0 %) · 4 biglietti',
    '  resolver: 13.00 $ (26.0 %) · 3 biglietti',
    '  manutentore: 5.00 $ (10.0 %) · 1 biglietto',
    'Per numero di verifiche dello stesso lavoro (quelle del periodo):',
    '  2 verifiche: 35.00 $ (70.0 %) · 1 lavoro, 35.00 $ l\'uno',
    '  1 verifica: 10.00 $ (20.0 %) · 2 lavori, 5.00 $ l\'uno',
    '  senza feedback (compiti, manutentore): 5.00 $ (10.0 %) · 1 biglietto',
    'Comandi ripetuti (4 rapporti; stima del contesto riletto a ogni lancio, già dentro la spesa qui sopra):',
    '  node routine-channel.mjs aspetta: 3.40 $ (6.8 %) · 85 volte a 0.040 $, in 3 biglietti',
    '  git status: 0.40 $ (0.8 %) · 10 volte a 0.040 $, in 1 biglietto',
    'Ogni rapporto elenca pochi comandi, non tutti: il costo vero di un comando può essere più alto.',
  ]);
  const vuoto = serverFinto(t, { rapporti: [200, { ok: true, finestra, rapporti: [], cursore: null }] });
  assert.equal(await M.main(['rapporti', '--giorni', '1', '--spesa', '--json'], CHIAVE), 0);
  assert.equal(JSON.parse(vuoto.out.join('\n')).totale.usd, 0);
  assert.match(M.controlliLocali('rapporti', ['rapporti', '--spesa', '--cache']), /un conto per volta/);
});

test('rapporti --spesa: lo stesso comando scritto in modi diversi è una voce sola', () => {
  const casi = [
    ['node scripts/routine-channel.mjs aspetta Ga6qkbDx-sHTNaI6gKO2', 'node routine-channel.mjs aspetta'],
    ['node /tmp/filo-strumenti-12/scripts/routine-channel.mjs aspetta [b…', 'node routine-channel.mjs aspetta'],
    ['export FILO_ROUTINE=1; node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs"…', 'node routine-channel.mjs'],
    ['FILO_ROUTINE=1 npm run test:unit -- --solo tests/unit/x.test.mjs 2>&1 | tail -5', 'npm run test:unit -- --solo x.test.mjs'],
    ['git diff origin/main...HEAD --stat', 'git diff origin/main...HEAD --stat'],
    ['git add -A && git commit -m "x"', 'git add -A'],
    ['grep -n "a|b" src/a.js | head', 'grep -n "a|b" a.js'],
    ['sed -n 10,20p /tmp/filo-lavori/1/scripts/a.mjs', 'sed -n 10,20p a.mjs'],
    ['sleep 200', 'sleep N'],
    ['| ciao', '| ciao'],
    ['', '(senza testo)'],
  ];
  for (const [cosa, atteso] of casi) assert.equal(comandoComune(cosa), atteso, cosa);
});
