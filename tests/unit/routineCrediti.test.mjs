// I numeri dell'owner sui crediti delle routine (src/shared/routineCrediti.js) e la porta del main verso ownerCrediti
// (handlers/auth.js, #1356): stessi rifiuti in pagina e nel main, si scrive solo il campo toccato, un numero che il
// server non ha dato resta un trattino. Harness di domandeHandler.test.mjs: handler vero, server HTTP locale.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'routineCrediti.js'));
const RC = globalThis.SN_ROUTINE_CREDITI;

test('valida: solo i campi ricevuti; vuoto o null toglie il numero; fuori misura si rifiuta col suo intervallo', () => {
  assert.deepEqual(RC.valida({ riservaA: '10' }), { ok: true, valori: { riservaA: 10 } });
  assert.deepEqual(RC.valida({ tettoB: '82,5' }), { ok: true, valori: { tettoB: 82.5 } }, 'la virgola è un decimale');
  assert.deepEqual(RC.valida({ usdPer100: '' }), { ok: true, valori: { usdPer100: null } });
  assert.deepEqual(RC.valida({ rinnovoA: null }), { ok: true, valori: { rinnovoA: null } });
  assert.deepEqual(RC.valida({ riservaA: '  ' }), { ok: true, valori: { riservaA: null } });
  const r = RC.valida({ riservaA: '140' });
  assert.equal(r.ok, false);
  assert.match(r.testo, /Riserva di A: da 0 a 100\. Non salvato\./);
  assert.match(RC.valida({ tettoB: 'tanto' }).testo, /Tetto di B: ci vuole un numero/);
  assert.match(RC.valida({ usdPer100: '0' }).testo, /Taratura: da 0,01/);
  assert.match(RC.valida({ rinnovoB: 'domani' }).testo, /Rinnovo di B: ci vuole un giorno e un'ora/);
  assert.match(RC.valida({ rinnovoB: 1760000 }).testo, /fra il 2020 e il 2100/, 'secondi al posto dei millisecondi');
  assert.equal(RC.valida({}).ok, false);
  assert.equal(RC.valida({ altro: 3 }).ok, false);
  assert.deepEqual(Object.keys(RC.valida({ riservaA: 5, nonMio: 1 }).valori), ['riservaA']);
});

test('rinnovo: il campo data nell ora di questo computer va e torna in millisecondi', () => {
  const ms = RC.daOraLocale('2026-10-16T12:00');
  assert.equal(ms, new Date(2026, 9, 16, 12, 0).getTime());
  assert.equal(RC.aOraLocale(ms), '2026-10-16T12:00');
  assert.deepEqual(RC.valida({ rinnovoB: '2026-10-16T12:00' }), { ok: true, valori: { rinnovoB: ms } });
  assert.equal(RC.daOraLocale(''), null);
  assert.equal(RC.daOraLocale('16/10/2026'), null);
  assert.equal(RC.aOraLocale(null), '');
});

test('leggiNumeri: un numero assente è null, non zero', () => {
  assert.deepEqual(RC.leggiNumeri({ riservaA: 10, usdPer100: 2150 }), { riservaA: 10, tettoB: null, usdPer100: 2150, rinnovoA: null, rinnovoB: null, provaFino: null });
  assert.deepEqual(RC.leggiNumeri(null), { riservaA: null, tettoB: null, usdPer100: null, rinnovoA: null, rinnovoB: null, provaFino: null });
});

// #2884: la soglia della prova è un numero dell'owner, coi limiti del server.
test('valida: «Prova fino a» fra 100 e 1000; vuoto torna al 170%', () => {
  assert.deepEqual(RC.valida({ provaFino: '150' }), { ok: true, valori: { provaFino: 150 } });
  assert.deepEqual(RC.valida({ provaFino: '' }), { ok: true, valori: { provaFino: null } });
  assert.match(RC.valida({ provaFino: '99' }).testo, /Prova fino a: da 100 a 1\.000\. Non salvato\./);
  assert.equal(RC.PROVA_FINO_PREDEFINITA, 170);
});

test('rigaAccount: vivo oltre la stima al 99% coi dollari contati, un lavoro alla volta, e l’ora del reset', () => {
  const reset = new Date(2026, 11, 5, 15, 10).getTime();
  const oltre = piana('B', { pct: 99, oltreStima: true, pctStimata: 100.5, prova: true, usdSettimana: 2613, limite: null, resetAtMs: reset, rinnovoAtMs: reset + 4 * 86400e3 });
  assert.match(oltre, /^99% della settimana, oltre la stima \(≈ 2\.613 \$\) · un lavoro alla volta · rinnova .* · resettato sab 5 dic, 15:10$/);
  assert.doesNotMatch(oltre, /resta/, 'oltre la stima non resta un numero inventato');
  assert.doesNotMatch(piana('B', { pct: 40 }), /resettato|oltre la stima|alla volta/);
});

test('testoMisure: la taratura misurata per account, accanto al numero dell’owner', () => {
  const at = new Date(2026, 11, 5, 15, 0).getTime();
  assert.equal(RC.testoMisure({ A: { misura: { usd: 2667, atMs: at } }, B: { misura: null } }).replace(/ /g, ' '), 'Misurata: A ≈ 2.667 $ il 05/12.');
  assert.equal(RC.testoMisure({ A: {}, B: { misura: { usd: 0, atMs: at } } }), '');
  assert.equal(RC.testoMisure(null), '');
  assert.equal(RC.resetAnnullabile({ annullabileFinoMs: at + 1 }, at), true);
  assert.equal(RC.resetAnnullabile({ annullabileFinoMs: at }, at), false);
  assert.equal(RC.resetAnnullabile({}, at), false);
});

test('rigaAccount: percentuale, limite, passo di oggi, rinnovo, e perché è fermo; un numero mancante è un trattino', () => {
  const rinnovo = new Date(2026, 9, 13, 19, 0).getTime();
  const riga = RC.rigaAccount('A', { pct: 46.5, limite: 90, passo: { spesoPct: 3, quotaPct: 12.4, giornoDaMs: rinnovo - 24 * 3600e3 }, rinnovoAtMs: rinnovo, fermo: '' });
  // Senza taratura dal server i dollari vengono dalla predefinita (2.150 $ per il 100%), anche quelli della quota di oggi.
  assert.match(riga.replace(/ /g, ' '), /^46,5% della settimana \(≈ 1\.000 \$\), limite 90% · resta 43,5% \(≈ 935 \$\) · oggi 3% su 12,4% \(≈ 65 \$ su ≈ 267 \$\) · rinnova /);
  assert.doesNotMatch(riga, /fermo|accensioni|ultime 24 ore|routine/, 'senza accensioni né spesa del giorno dal server non se ne inventano');
  assert.match(RC.rigaAccount('A', { pct: 91, limite: 90, fermo: 'riserva' }), /fermo: riserva raggiunta/);
  assert.match(RC.rigaAccount('B', { pct: 81, limite: 80, fermo: 'riserva' }), /fermo: tetto raggiunto/);
  assert.match(RC.rigaAccount('B', { pct: 20, passo: { spesoPct: 21, quotaPct: 20, giornoDaMs: rinnovo }, fermo: 'passo' }), /fermo fino a /);
  assert.match(RC.rigaAccount('B', { pct: 20, basseAperte: true }), /ultime 24 ore: priorità basse aperte/);
  const vuota = RC.rigaAccount('B', {});
  assert.match(vuota, /^–% della settimana|^– della settimana/);
  assert.doesNotMatch(vuota, /0%|resta|\$/);
});

// #1787: il manutentore e la scheda Crediti leggono la spesa anche in dollari, con quanto resta e le accensioni.
const piana = (...a) => RC.rigaAccount(...a).replace(/\u00a0/g, ' ');
test('rigaAccount: dollari della settimana e di quanto resta, ultime 24 ore e accensioni quando il server li dà', () => {
  const riga = piana('A', { pct: 40, limite: 90, usdSettimana: 860, usd24h: 123.4, accensioniSettimana: 14, accensioni24h: 3 });
  assert.match(riga, /^40% della settimana \(≈ 860 \$\), limite 90% · resta 50% \(≈ 1\.075 \$\) · ultime 24 ore ≈ 123 \$ · accensioni: 14 in settimana, 3 nelle ultime 24 ore · rinnova /);
  // Settimana appena rinnovata: niente spesa da cui tarare, vale la taratura dell'owner.
  assert.match(piana('B', { pct: 0, usdSettimana: 0 }, { usdPer100: 2000 }), /^0% della settimana \(≈ 0 \$\) · resta 100% \(≈ 2\.000 \$\)/);
  assert.match(piana('B', { pct: 10 }, { usdPer100: 2150 }), /^10% della settimana \(≈ 215 \$\) · resta 90% \(≈ 1\.935 \$\)/);
  // Oltre il limite non resta un numero negativo; un conteggio storto non compare.
  assert.match(piana('B', { pct: 85, limite: 80, usdSettimana: 1700, accensioni24h: -2, accensioniSettimana: 'x' }), /resta 0% \(≈ 0 \$\)/);
  assert.doesNotMatch(piana('B', { pct: 85, accensioni24h: -2, accensioniSettimana: 'x' }), /accensioni/);
  assert.match(piana('A', { pct: 5, accensioni24h: 0 }), /accensioni: 0 nelle ultime 24 ore/);
  assert.match(RC.rigaAccount('A', { pct: 40, usdSettimana: 860 }), /\(≈\u00a0860\u00a0\$\)/, 'una cifra non si spezza fra due righe');
});

// Verifica #1787 giro 1: la percentuale letta dalla barra conta anche le sessioni locali, i dollari solo le routine.
test('rigaAccount: con una lettura vera i dollari vengono dalla taratura, quelli delle routine restano a parte', () => {
  const riga = piana('A', { pct: 70, lettura: 70, taratura: 2150, limite: 90, usdSettimana: 1000 }, { usdPer100: 3000 });
  assert.match(riga, /^70% della settimana \(≈ 1\.505 \$, routine ≈ 1\.000 \$\), limite 90% · resta 20% \(≈ 430 \$\)/,
    'la taratura dell’account dal server vince sul numero passato');
  assert.match(piana('A', { pct: 70, lettura: 70, usdSettimana: 1000 }, { usdPer100: 2000 }), /\(≈ 1\.400 \$, routine ≈ 1\.000 \$\).* resta 30% \(≈ 600 \$\)/);
  // Una taratura assente, zero o storta non è un dollaro per punto: vale la predefinita.
  for (const usdPer100 of [null, 0, -5, 'x', undefined]) assert.match(piana('B', { pct: 10 }, { usdPer100 }), /resta 90% \(≈ 1\.935 \$\)/);
  assert.match(piana('B', { pct: 10, taratura: 0 }, { usdPer100: 2000 }), /resta 90% \(≈ 1\.800 \$\)/);
});

test('rigaAccount: la quota di oggi anche in dollari, quelli del server se ci sono', () => {
  const passo = { spesoPct: 5, quotaPct: 10, spesoUsd: 107.5, quotaUsd: 215, giornoDaMs: 0 };
  assert.match(piana('A', { pct: 40, passo }), /oggi 5% su 10% \(≈ 108 \$ su ≈ 215 \$\)/);
  assert.match(piana('A', { pct: 40, passo: { spesoPct: 5, quotaPct: 10 } }, { usdPer100: 2000 }), /oggi 5% su 10% \(≈ 100 \$ su ≈ 200 \$\)/);
  assert.doesNotMatch(piana('A', { pct: 40, passo: { quotaPct: 10 } }), /oggi – su 10% \(/, 'senza lo speso di oggi niente dollari a metà');
});

// ── La porta del main ────────────────────────────────────────────────────────

let server;
let rispondi = () => ({ status: 200, body: { result: { ok: true } } });
let ricevute = [];
let handlers;
let MSG;

before(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let data = {};
      try { data = JSON.parse(raw).data || {}; } catch (_) {}
      ricevute.push({ path: req.url, data });
      const r = rispondi(data);
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(r.body));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FUNCTIONS_BASE = `http://127.0.0.1:${server.address().port}`;
  const authPath = require.resolve(join(ROOT, 'src', 'main', 'auth', 'google-auth.js'));
  require.cache[authPath] = {
    id: authPath, filename: authPath, loaded: true,
    exports: {
      isSignedIn: () => true, isAdmin: () => true, getIdToken: async () => 'token-di-prova',
      getProfile: () => ({ email: 'owner@esempio' }), getUid: async () => 'uid-owner', getAccessToken: async () => '',
      onChange: () => () => {},
    },
  };
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  require(join(ROOT, 'src', 'shared', 'messages.js'));
  MSG = globalThis.SN_MSG.MSG;
  const register = require(join(ROOT, 'src', 'main', 'services', 'handlers', 'auth.js'));
  handlers = new Map();
  register((type, fn) => handlers.set(type, fn), { MSG, broadcastToTabs() {}, broadcastToFiloPages() {}, broadcastLiveUpdate() {} });
});

after(async () => {
  delete process.env.FILO_FUNCTIONS_BASE;
  await new Promise((r) => server.close(r));
});

function chiama(msg) {
  const h = handlers.get(msg.type);
  assert.ok(h, `il main non registra ${msg.type}`);
  ricevute = [];
  return h(msg, { isShell: true }, 'filo://manage/manage.html');
}

const STATO = {
  ok: true, riserva: 'attivi', numeri: { riservaA: 10, usdPer100: 2150 },
  accounts: { A: { pct: 46.5, limite: 90, passo: { spesoPct: 3, quotaPct: 12 }, fermo: '', rinnovoAtMs: 1, usdSettimana: 1000, usd24h: 80, accensioniSettimana: 9, accensioni24h: 2 }, B: { pct: 10, limite: null } },
  sessioni: [{ sessionId: 's1', costUsd: 3 }],
};

test('lettura: op stato, alla pagina numeri, account e freni; le sessioni restano sul server', async () => {
  rispondi = () => ({ status: 200, body: { result: STATO } });
  const r = await chiama({ type: MSG.ROUTINE_CREDITI_GET });
  assert.equal(ricevute[0].path, '/ownerCrediti');
  assert.deepEqual(ricevute[0].data, { op: 'stato' });
  assert.deepEqual(r.numeri, { riservaA: 10, tettoB: null, usdPer100: 2150, rinnovoA: null, rinnovoB: null, provaFino: null });
  assert.equal(r.accounts.A.passo.quotaPct, 12);
  assert.deepEqual([r.accounts.A.usdSettimana, r.accounts.A.usd24h, r.accounts.A.accensioniSettimana, r.accounts.A.accensioni24h], [1000, 80, 9, 2]);
  assert.equal(r.freni, 'attivi');
  assert.equal(r.sessioni, undefined);
});

test('scrittura: al server va il solo campo toccato, già controllato; null toglie; un valore storto non parte', async () => {
  rispondi = (d) => ({ status: 200, body: { result: d.op === 'imposta' ? { ok: true, numeri: { riservaA: 12, usdPer100: 2150 } } : STATO } });
  const r = await chiama({ type: MSG.ROUTINE_CREDITI_SET, riservaA: 12, op: 'lettura', pct7d: 99 });
  assert.equal(r.ok, true);
  assert.deepEqual(ricevute[0].data, { op: 'imposta', riservaA: 12 });
  assert.equal(r.numeri.riservaA, 12);
  assert.equal(r.accounts.A.pct, 46.5, 'lo stato riletto dopo la scrittura');
  await chiama({ type: MSG.ROUTINE_CREDITI_SET, rinnovoB: null });
  assert.deepEqual(ricevute[0].data, { op: 'imposta', rinnovoB: null });
  const storto = await chiama({ type: MSG.ROUTINE_CREDITI_SET, tettoB: 140 });
  assert.equal(storto.ok, false);
  assert.match(storto.error, /Tetto di B: da 0 a 100/);
  assert.equal(ricevute.length, 0, 'il server non si chiama');
});

test('reset: al server l’account e l’annulla, alla pagina lo stato nuovo coi campi del reset; un account storto non parte', async () => {
  const dopo = { ok: true, riserva: 'attivi', numeri: { usdPer100: 2600 },
    accounts: { B: { pct: 0, usdSettimana: 0, resetAtMs: 5, annullabileFinoMs: 905, misura: { usd: 2667, atMs: 1 }, prova: false, oltreStima: undefined } } };
  rispondi = () => ({ status: 200, body: { result: dopo } });
  const r = await chiama({ type: MSG.ROUTINE_CREDITI_RESET, account: 'B' });
  assert.equal(r.ok, true);
  assert.deepEqual(ricevute[0].data, { op: 'reset', account: 'B', annulla: false });
  assert.deepEqual([r.accounts.B.pct, r.accounts.B.resetAtMs, r.accounts.B.annullabileFinoMs, r.accounts.B.misura.usd], [0, 5, 905, 2667]);
  await chiama({ type: MSG.ROUTINE_CREDITI_RESET, account: 'B', annulla: true });
  assert.deepEqual(ricevute[0].data, { op: 'reset', account: 'B', annulla: true });
  const storto = await chiama({ type: MSG.ROUTINE_CREDITI_RESET, account: 'C' });
  assert.equal(storto.ok, false);
  assert.equal(ricevute.length, 0);
  rispondi = () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'il reset si annulla per 15 minuti: è passato', details: { reason: 'annulla_scaduto' } } } });
  assert.deepEqual(await chiama({ type: MSG.ROUTINE_CREDITI_RESET, account: 'A', annulla: true }), { ok: false, error: 'il reset si annulla per 15 minuti: è passato' });
  rispondi = () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'lettura, stato o imposta', details: { reason: 'op_sconosciuta' } } } });
  assert.match((await chiama({ type: MSG.ROUTINE_CREDITI_RESET, account: 'A' })).error, /prossimo aggiornamento del server/);
});

test('errori: il rifiuto del server con la sua spiegazione; una funzione non pubblicata si dice', async () => {
  rispondi = () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'riservaA=140: fra 0 e 100' } } });
  assert.deepEqual(await chiama({ type: MSG.ROUTINE_CREDITI_SET, riservaA: 10 }), { ok: false, error: 'riservaA=140: fra 0 e 100' });
  rispondi = () => ({ status: 404, body: {} });
  const r = await chiama({ type: MSG.ROUTINE_CREDITI_GET });
  assert.equal(r.ok, false);
  assert.match(r.error, /non sono ancora pubblicati/);
  // Scritto sì, riletto no: i numeri tornano dalla scrittura, lo stato per account no.
  rispondi = (d) => (d.op === 'imposta' ? { status: 200, body: { result: { ok: true, numeri: { tettoB: 80 } } } } : { status: 500, body: {} });
  const meta = await chiama({ type: MSG.ROUTINE_CREDITI_SET, tettoB: 80 });
  assert.equal(meta.ok, true);
  assert.equal(meta.numeri.tettoB, 80);
  assert.equal(meta.accounts, undefined);
});
