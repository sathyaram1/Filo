// Sentinella sulle regole del guardiano nei contatori (#4508): la collezione è a sola creazione, letta solo dall'admin, e la
// forma che accetta è quella che l'app costruisce (src/shared/contatoriGuardiano.js). Rilegge il file che si pubblica.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RULES = readFileSync(join(ROOT, 'firestore.rules'), 'utf8');
for (const f of ['constants', 'tasti', 'modelUsage', 'capabilities', 'actionLevels', 'autonomia', 'onboarding', 'cambi', 'contatoriGiornalieri', 'contatoriGuardiano']) {
  require(join(ROOT, 'src', 'shared', `${f}.js`));
}
const C = globalThis.SN_CONTATORI;
const G = globalThis.SN_CONTATORI_GUARDIANO;

const righe = RULES.split('\n');
const inizio = righe.findIndex((r) => new RegExp(`^ {4}match\\s+/${G.COLLEZIONE}/\\{`).test(r));
assert.ok(inizio >= 0, `manca il blocco match /${G.COLLEZIONE}`);
const fine = righe.findIndex((r, k) => k > inizio && /^ {4}\}\s*$/.test(r));
const B = righe.slice(inizio, fine + 1).join('\n').replace(/\/\/[^\n]*/g, ' ');
const corpo = (nome) => new RegExp(`function ${nome}\\([^)]*\\)\\s*\\{\\s*return([\\s\\S]*?);\\s*\\}`).exec(B)[1].replace(/\s+/g, ' ').trim();
const DOC = corpo('contatoriGuardiano');
const stringhe = (s) => [...s.matchAll(/'([^']*)'/g)].map((x) => x[1]);
const elencoDopo = (etichetta) => stringhe(new RegExp(`${etichetta}\\(\\[([^\\]]*)\\]`).exec(DOC)[1]);
const MAPPE = Object.fromEntries([...DOC.matchAll(/conti\(d\.(\w+), '([^']+)', (\d+), (\d+)\)/g)]
  .map((m) => [m[1], { chiavi: m[2], tettoChiavi: Number(m[3]), tetto: Number(m[4]) }]));
const CONTI = /m\.values\(\)\.join\('#'\)\.matches\('([^']+)'\)/.exec(corpo('conti'))[1];

function passa(campo, v) {
  const r = MAPPE[campo];
  const k = Object.keys(v).join('#');
  const c = Object.values(v).join('#');
  return k.length <= r.tettoChiavi && new RegExp(r.chiavi).test(k) && c.length <= r.tetto && new RegExp(CONTI).test(c);
}

test('si legge solo da admin, si crea una volta con l’identità anonima e non si tocca più', () => {
  const allow = [...B.matchAll(/allow\s+([a-z,\s]+?)\s*:\s*if\s+([\s\S]*?);/g)].map((m) => [m[1].trim(), m[2].trim()]);
  assert.deepEqual(allow, [
    ['get, list', 'isAdmin()'],
    ['create', 'request.auth != null && contatoriGuardiano(request.resource.data) && aperto()'],
    ['update, delete', 'false'],
  ]);
});

test('campi, chiavi e tetti sono quelli che l’app costruisce, e nessuno in più', () => {
  assert.deepEqual(elencoDopo('d\\.keys\\(\\)\\.hasOnly'), [...G.CAMPI]);
  assert.deepEqual(elencoDopo('d\\.keys\\(\\)\\.hasAll'), [...G.CAMPI]);
  assert.equal(Number(/d\.v == (\d+)/.exec(DOC)[1]), G.VERSIONE);
  assert.match(DOC, /docId == d\.pseudonimo \+ '_' \+ d\.giorno \+ '_' \+ d\.ora/);
  assert.deepEqual(stringhe(/d\.os in \[([^\]]*)\]/.exec(DOC)[1]), [...C.OS]);
  assert.deepEqual(Object.keys(MAPPE), [...G.MAPPE]);
  for (const c of G.MAPPE) {
    assert.equal(MAPPE[c].chiavi, G.FORME.CHIAVI[c], `chiavi di ${c}`);
    assert.deepEqual([MAPPE[c].tettoChiavi, MAPPE[c].tetto], [...G.TETTI[c]], `tetti di ${c}`);
  }
  assert.equal(CONTI, G.FORME.CONTI);
});

test('l’ora più carica che l’app può costruire passa le regole', () => {
  const ora = {};
  const lunghi = [...C.tipiAzione()].sort((a, b) => b.length - a.length);
  for (const campo of G.MAPPE) {
    for (const tipo of lunghi) for (const livello of C.LIVELLI_AUTONOMIA) for (const costo of C.COSTI) for (const voce of G.VOCI[campo]) {
      G.registra(ora, campo, tipo, { livello, costo }, voce);
    }
    for (const k of Object.keys(G.dati(ora)[campo])) G.dati(ora)[campo][k] = 999999999;
  }
  const doc = G.documento({ pseudonimo: 'a'.repeat(20), chiave: '2027-01-02T23', app: '9999.9999.999999', os: 'linux', dati: ora });
  assert.equal(G.valida(doc).ok, true, G.valida(doc).motivo);
  for (const campo of G.MAPPE) assert.ok(passa(campo, doc[campo]), campo);
  assert.equal(C.idDocumento(doc), `${'a'.repeat(20)}_2027-01-02_23`);
});

test('un valore fuori dagli elenchi è rifiutato', () => {
  assert.ok(passa('giudizi', { 'SALVA_LEZIONE:default:2:blocca': '1' }));
  for (const [campo, k, v = '1'] of [
    ['giudizi', 'SALVA_LEZIONE:default:2:forse'],
    ['giudizi', 'SALVA_LEZIONE:default:5:blocca'],
    ['giudizi', 'SALVA_LEZIONE:mio:2:blocca'],
    ['giudizi', 'compleanno di Anna:default:2:blocca'],
    ['giudizi', 'NAVIGA:default:2:blocca:https://banca.example'],
    ['attesa', 'NAVIGA:default:2:1234ms'],
    ['ignote', 'ESEGUI_COMANDO:default:0:portata'],
    ['dopo_blocco', 'SALVA_LEZIONE:default:2:si', 'perché parlava di Anna'],
    ['script', 'ESEGUI_COMANDO:default:3:rm -rf'],
  ]) assert.ok(!passa(campo, { [k]: v }), `${campo}: «${k}» = ${v}`);
});

test('il costo 4 entra nelle conferme dell’ora, e le ore di prima passano ancora', () => {
  const forma = new RegExp(/aForma\(d\.conferme, '[^']+', \d+, \d+, '([^']+)'\)/.exec(RULES)[1]);
  for (const riga of ['default|pulito|2|dentro|chat|si|automatica|3', 'default|altro|4|altro|chat|chiede|approvata|1']) assert.ok(forma.test(riga), riga);
  assert.ok(!forma.test('default|altro|5|altro|chat|chiede|approvata|1'));
  const ora = {};
  C.registraConferma(ora, 'NAVIGA', { livello: 'default', costo: 4, origine: 'chat', risposta: 'chiede', esito: 'approvata' });
  assert.deepEqual(Object.keys(ora.conferme.NAVIGA), ['default|altro|4|altro|chat|chiede|approvata']);
});
