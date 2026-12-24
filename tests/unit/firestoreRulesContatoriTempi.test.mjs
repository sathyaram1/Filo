// Sentinella sulle regole dei tempi di risposta dei contatori (#3181): la collezione è a sola creazione, letta solo
// dall'admin, e la forma che accetta è quella che l'app costruisce (src/shared/contatoriTempi.js). Rilegge il file che si
// pubblica; gli elenchi come copia del codice li tiene contatoriTempi.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RULES = readFileSync(join(ROOT, 'firestore.rules'), 'utf8');
for (const f of ['constants', 'tasti', 'modelUsage', 'capabilities', 'actionLevels', 'autonomia', 'onboarding', 'cambi', 'contatoriGiornalieri', 'contatoriTempi']) {
  require(join(ROOT, 'src', 'shared', `${f}.js`));
}
const C = globalThis.SN_CONTATORI;
const T = globalThis.SN_CONTATORI_TEMPI;

const senzaCommenti = (s) => s.replace(/\/\/[^\n]*/g, ' ');
const righe = RULES.split('\n');
const inizio = righe.findIndex((r) => new RegExp(`^ {4}match\\s+/${T.COLLEZIONE}/\\{`).test(r));
assert.ok(inizio >= 0, `manca il blocco match /${T.COLLEZIONE}`);
const fine = righe.findIndex((r, k) => k > inizio && /^ {4}\}\s*$/.test(r));
const B = senzaCommenti(righe.slice(inizio, fine + 1).join('\n'));

function corpo(nome) {
  const m = new RegExp(`function ${nome}\\([^)]*\\)\\s*\\{\\s*return([\\s\\S]*?);\\s*\\}`).exec(B);
  assert.ok(m, `manca la funzione ${nome} nelle regole`);
  return m[1].replace(/\s+/g, ' ').trim();
}
const DOC = corpo('contatoriTempi');
const stringhe = (s) => [...s.matchAll(/'([^']*)'/g)].map((x) => x[1]);
const elencoDopo = (testo, etichetta) => stringhe(new RegExp(`${etichetta}\\(\\[([^\\]]*)\\]`).exec(testo)[1]);

const MAPPE = Object.fromEntries([...DOC.matchAll(/conti\(d\.(\w+), '([^']+)', (\d+), (\d+)\)/g)]
  .map((m) => [m[1], { chiavi: m[2], tettoChiavi: Number(m[3]), tetto: Number(m[4]) }]));
const CONTI = /m\.values\(\)\.join\('#'\)\.matches\('([^']+)'\)/.exec(corpo('conti'))[1];
const RAM = new RegExp(/d\.ram\.matches\('([^']+)'\)/.exec(DOC)[1]);
const CORE = new RegExp(/d\.core\.matches\('([^']+)'\)/.exec(DOC)[1]);

// Le regole applicate a un documento come le applica il server: chiavi e valori uniti in una stringa ciascuno.
function passa(doc) {
  if (typeof doc.ram !== 'string' || !RAM.test(doc.ram)) return 'ram';
  if (typeof doc.core !== 'string' || !CORE.test(doc.core)) return 'core';
  for (const [campo, r] of Object.entries(MAPPE)) {
    const v = doc[campo];
    if (!v || typeof v !== 'object' || Array.isArray(v)) return `${campo} non è una mappa`;
    const k = Object.keys(v).join('#');
    const valori = Object.values(v);
    if (!valori.every((x) => typeof x === 'string' || Number.isInteger(x))) return `${campo}: un valore non si unisce`;
    if (k.length > r.tettoChiavi || !new RegExp(r.chiavi).test(k)) return `${campo}: chiavi`;
    if (valori.join('#').length > r.tetto || !new RegExp(CONTI).test(valori.join('#'))) return `${campo}: valori`;
  }
  return '';
}

function piena() {
  const ora = {};
  const d = T.dati(ora);
  for (const c of T.MAPPE) for (const k of T.chiaviDi(c)) d[c][k] = 999999999;
  d.ram = 'g16';
  d.core = 'c8';
  return T.documento({ pseudonimo: 'a'.repeat(20), chiave: '2026-12-13T23', app: '9999.9999.999999', os: 'linux', dati: ora });
}

test('si legge solo da admin, si crea una volta con l’identità anonima e non si tocca più', () => {
  const allow = [...B.matchAll(/allow\s+([a-z,\s]+?)\s*:\s*if\s+([\s\S]*?);/g)].map((m) => ({ verbi: m[1].split(',').map((v) => v.trim()), cond: m[2].trim() }));
  const per = (v) => allow.filter((x) => x.verbi.includes(v)).map((x) => x.cond);
  assert.deepEqual(per('get'), ['isAdmin()']);
  assert.deepEqual(per('list'), ['isAdmin()']);
  assert.deepEqual(per('read'), []);
  assert.deepEqual(per('write'), []);
  assert.deepEqual(per('update'), ['false']);
  assert.deepEqual(per('delete'), ['false']);
  assert.deepEqual(per('create'), ['request.auth != null && contatoriTempi(request.resource.data) && aperto()']);
});

test('i campi sono quelli che l’app costruisce, tutti obbligatori, con la testa delle altre ore e la classe del PC', () => {
  assert.deepEqual(elencoDopo(DOC, 'd\\.keys\\(\\)\\.hasOnly'), [...T.CAMPI]);
  assert.deepEqual(elencoDopo(DOC, 'd\\.keys\\(\\)\\.hasAll'), [...T.CAMPI]);
  assert.equal(Number(/d\.v == (\d+)/.exec(DOC)[1]), T.VERSIONE);
  assert.deepEqual(Object.keys(piena()), [...T.CAMPI]);
  assert.match(DOC, /docId == d\.pseudonimo \+ '_' \+ d\.giorno \+ '_' \+ d\.ora/);
  assert.deepEqual(stringhe(/d\.os in \[([^\]]*)\]/.exec(DOC)[1]), [...C.OS]);
  assert.equal(RAM.source, T.FORME.RAM);
  assert.equal(CORE.source, T.FORME.CORE);
  for (const v of [...T.RAM.map(([k]) => k), T.IGNOTA]) assert.ok(RAM.test(v));
  assert.ok(!RAM.test('16 GB') && !CORE.test('Intel Core i7'), 'la classe è una fascia, mai il modello');
  assert.equal(C.idDocumento(piena()), `${'a'.repeat(20)}_2026-12-13_23`, 'lo stesso id della sua ora');
});

test('ogni misura ha nelle regole la forma e i tetti dell’app, e nessuna in più', () => {
  assert.deepEqual(Object.keys(MAPPE).sort(), [...T.MAPPE].sort());
  for (const c of T.MAPPE) {
    assert.equal(MAPPE[c].chiavi, T.FORME.CHIAVI[c], `chiavi di ${c}`);
    assert.deepEqual([MAPPE[c].tettoChiavi, MAPPE[c].tetto], T.TETTI[c], `tetti di ${c}`);
    for (const k of T.chiaviDi(c)) assert.ok(new RegExp(MAPPE[c].chiavi).test(k), `${c}: «${k}» fuori dalle regole`);
  }
  assert.equal(CONTI, T.FORME.CONTI);
});

test('i tetti hanno almeno il doppio dell’elenco intero di oggi', () => {
  for (const c of T.MAPPE) {
    const k = T.chiaviDi(c);
    const [tk, tv] = T.TETTI[c];
    assert.ok(tk >= 2 * k.join('#').length, `${c}: tetto delle chiavi ${tk}, l’elenco ne vuole ${2 * k.join('#').length}`);
    assert.ok(tv >= 2 * k.map(() => '999999999').join('#').length, `${c}: tetto dei conti`);
  }
});

test('il documento più carico dell’app passa; uno con un indirizzo, un titolo o un testo libero no', () => {
  const doc = piena();
  assert.equal(T.valida(doc).ok, true, T.valida(doc).motivo);
  assert.equal(passa(doc), '');
  assert.ok(JSON.stringify(doc).length < 1000000, 'sotto il tetto di un documento di Firestore');
  const vuoto = T.documento({ pseudonimo: 'a'.repeat(20), chiave: '2026-12-13T00', app: '0.3.13', os: 'win', dati: {} });
  assert.equal(passa(vuoto), '');
  assert.equal(T.senzaDati(vuoto), true, 'un’ora senza tempi non ha il suo documento');
  const manomesso = (campo, v) => passa({ ...doc, [campo]: v });
  assert.notEqual(manomesso('gesti', { 'https://banca.example/conto:clic:ms50': '1' }), '', 'un indirizzo non passa');
  assert.notEqual(manomesso('gesti', { 'shell.schede.Estratto conto - Banca:clic:ms50': '1' }), '', 'un titolo di scheda non passa');
  assert.notEqual(manomesso('gesti', { 'newtab.chat.ciao come stai:tasto:ms50': '1' }), '', 'un testo libero non passa');
  assert.notEqual(manomesso('gesti', { 'banca.example.com:clic:ms50': '1' }), '', 'un sito come pagina non passa');
  assert.notEqual(manomesso('gesti', { 'barra.icone.help:clic:37ms': '1' }), '', 'il tempo solo in fasce');
  assert.notEqual(manomesso('gesti', { 'barra.icone.help:scroll:ms50': '1' }), '', 'un gesto fuori elenco non passa');
  assert.notEqual(manomesso('attese', { 'pagina:filo://manage/:prima:nuova:disegno:ms50': '1' }), '', 'un indirizzo di Filo intero no');
  assert.notEqual(manomesso('attese', { 'cambio_scheda:h1:ms50': 'molti' }), '', 'un testo come conto no');
  assert.notEqual(passa({ ...doc, ram: '15.8 GB' }), '', 'la memoria in fasce');
});
