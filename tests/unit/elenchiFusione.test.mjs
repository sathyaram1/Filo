// Gli elenchi dove ogni lavoro aggiunge una riga si uniscono da sé (#3036): due aggiunte nello stesso punto e righe
// diverse anche attaccate restano tutte; la stessa riga cambiata dai due lati, o la stessa voce due volte, no.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { partiDeiMessaggi } from '../helpers/sorgenteMessaggi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
createRequire(import.meta.url)(join(REPO, 'src/shared/elenchiFusione.js'));
const E = globalThis.SN_ELENCHI_FUSIONE;
const MSG = 'src/shared/messages.js';
const PARTE = 'src/shared/messages/comuni.js';
const CAP = 'src/shared/capabilities.js';

const messaggi = (righe) => `(function (global) {\n  const MSG = {\n${righe.map((r) => `    ${r},\n`).join('')}  };\n  global.SN_MSG = MSG;\n})(globalThis);\n`;

test('i quattro elenchi della spec con le parti dei messaggi e l\'indice di sicurezza, nessun altro', () => {
  assert.deepEqual([...E.FILE], ['src/shared/capabilities.js', 'src/shared/constants.js', 'src/shared/messages.js',
    ...partiDeiMessaggi().map((p) => p.file), 'PATTERNS.md', 'PATTERNS-SICUREZZA.md']);
  assert.equal(E.uniscaElenco({ file: 'src/shared/patchNotes.js', base: '', main: 'a', ramo: 'b' }).ok, false);
});

test('due aggiunte nello stesso punto: si tengono tutte e due, prima quella di main', () => {
  const base = messaggi(["A: 'a'", "Z: 'z'"]);
  const r = E.uniscaElenco({ file: MSG, base, main: messaggi(["A: 'a'", "DI_MAIN: 'di_main'", "Z: 'z'"]), ramo: messaggi(["A: 'a'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"]) });
  assert.equal(r.ok, true, r.motivo);
  assert.equal(r.src, messaggi(["A: 'a'", "DI_MAIN: 'di_main'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"]));
  assert.equal(r.unite, 1);
});

test('aggiunte e ritocchi lontani fra loro si applicano tutti, come farebbe git', () => {
  const base = messaggi(["A: 'a'", "B: 'b'", "C: 'c'", "D: 'd'"]);
  const r = E.uniscaElenco({ file: MSG, base, main: messaggi(["A: 'a2'", "B: 'b'", "C: 'c'", "D: 'd'"]), ramo: messaggi(["A: 'a'", "B: 'b'", "C: 'c'", "D: 'd'", "E: 'e'"]) });
  assert.equal(r.ok, true, r.motivo);
  assert.equal(r.src, messaggi(["A: 'a2'", "B: 'b'", "C: 'c'", "D: 'd'", "E: 'e'"]));
});

test('la stessa riga cambiata dai due lati resta un conflitto', () => {
  const base = messaggi(["A: 'a'", "B: 'b'"]);
  const r = E.uniscaElenco({ file: MSG, base, main: messaggi(["A: 'di_main'", "B: 'b'"]), ramo: messaggi(["A: 'del_ramo'", "B: 'b'"]) });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /stessa riga/);
});

test('un’aggiunta attaccata a una riga che l’altro lato ha cambiato si applica, sopra o sotto', () => {
  const base = messaggi(["A: 'a'", "B: 'b'"]);
  const sotto = E.uniscaElenco({ file: MSG, base, main: messaggi(["A: 'a2'", "B: 'b'"]), ramo: messaggi(["A: 'a'", "NUOVO: 'nuovo'", "B: 'b'"]) });
  assert.equal(sotto.ok, true, sotto.motivo);
  assert.equal(sotto.src, messaggi(["A: 'a2'", "NUOVO: 'nuovo'", "B: 'b'"]));
  const sopra = E.uniscaElenco({ file: MSG, base, main: messaggi(["A: 'a'", "NUOVO: 'nuovo'", "B: 'b'"]), ramo: messaggi(["A: 'a'", "B: 'b2'"]) });
  assert.equal(sopra.ok, true, sopra.motivo);
  assert.equal(sopra.src, messaggi(["A: 'a'", "NUOVO: 'nuovo'", "B: 'b2'"]));
});

test('righe diverse e attaccate, cambiate una per lato, si applicano tutte e due (#3036 giro 3)', () => {
  const base = messaggi(["A: 'a'", "B: 'b'", "C: 'c'"]);
  const r = E.uniscaElenco({ file: MSG, base, main: messaggi(["A: 'a2'", "B: 'b'", "C: 'c'"]), ramo: messaggi(["A: 'a'", "B: 'b2'", "C: 'c'"]) });
  assert.equal(r.ok, true, r.motivo);
  assert.equal(r.src, messaggi(["A: 'a2'", "B: 'b2'", "C: 'c'"]));
  assert.equal(r.unite, 1);
});

test('il ramo aggiunge e ritocca (il secondo salvataggio del rebase), main aggiunge lì accanto: tutte e due', () => {
  // Il passo del rebase che porta il ritocco: la base è il primo salvataggio, main ha già l'altra aggiunta sopra.
  const base = messaggi(["A: 'a'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"]);
  const r = E.uniscaElenco({ file: MSG, base, main: messaggi(["A: 'a'", "DI_MAIN: 'di_main'", "DEL_RAMO: 'del_ramo'", "Z: 'z'"]), ramo: messaggi(["A: 'a'", "DEL_RAMO: 'del_ramo_v2'", "Z: 'z'"]) });
  assert.equal(r.ok, true, r.motivo);
  assert.equal(r.src, messaggi(["A: 'a'", "DI_MAIN: 'di_main'", "DEL_RAMO: 'del_ramo_v2'", "Z: 'z'"]));
});

test('un’aggiunta in mezzo a un tratto che l’altro lato sostituisce resta un conflitto', () => {
  const base = messaggi(["A: 'a'", "B: 'b'", "C: 'c'"]);
  const r = E.uniscaElenco({ file: MSG, base, main: messaggi(["A: 'a2'", "B: 'b2'", "C: 'c'"]), ramo: messaggi(["A: 'a'", "NUOVO: 'nuovo'", "B: 'b'", "C: 'c'"]) });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /stessa riga/);
});

test('una riga ritoccata e una aggiunta lì accanto con la stessa voce restano un conflitto', () => {
  const base = messaggi(["A: 'a'", "B: 'b'"]);
  const r = E.uniscaElenco({ file: MSG, base, main: messaggi(["A: 'nuovo'", "B: 'b'"]), ramo: messaggi(["A: 'a'", "NUOVO: 'nuovo'", "B: 'b'"]) });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /«nuovo»/);
});

test('la stessa chiave aggiunta dai due lati resta un conflitto, anche col valore diverso', () => {
  const base = messaggi(["A: 'a'"]);
  const r = E.uniscaElenco({ file: MSG, base, main: messaggi(["A: 'a'", "NUOVO: 'uno'"]), ramo: messaggi(["A: 'a'", "NUOVO: 'due'"]) });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /NUOVO/);
});

test('nei messaggi anche lo stesso valore con due nomi è una voce doppia, nelle parti come nell\'entrata', () => {
  const base = messaggi(["A: 'a'"]);
  for (const file of [MSG, PARTE]) {
    const r = E.uniscaElenco({ file, base, main: messaggi(["A: 'a'", "UNO: 'stesso'"]), ramo: messaggi(["A: 'a'", "DUE: 'stesso'"]) });
    assert.equal(r.ok, false, file);
    assert.match(r.motivo, /stesso/);
  }
});

test('lo stesso nome dichiarato dai due lati nello stesso punto resta un conflitto: il file non si leggerebbe più', () => {
  const costanti = (righe) => `(function (global) {\n${righe.map((r) => `  ${r}\n`).join('')}  global.SN_C = {};\n})(globalThis);\n`;
  const base = costanti(['const A = 1;']);
  const r = E.uniscaElenco({ file: 'src/shared/constants.js', base, main: costanti(['const A = 1;', 'const MS_DI = { s: 1000 };']), ramo: costanti(['const A = 1;', 'const MS_DI = { s: 1000, min: 60000 };']) });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /«MS_DI»/);
  const fn = E.uniscaElenco({ file: 'src/shared/constants.js', base, main: costanti(['const A = 1;', 'function leggi() {}']), ramo: costanti(['const A = 1;', 'function leggi(x) { return x; }']) });
  assert.match(fn.motivo, /«leggi»/);
});

test('la stessa aggiunta identica dai due lati si tiene una volta', () => {
  const base = messaggi(["A: 'a'"]);
  const lato = messaggi(["A: 'a'", "NUOVO: 'nuovo'"]);
  const r = E.uniscaElenco({ file: MSG, base, main: lato, ramo: lato });
  assert.deepEqual([r.ok, r.src], [true, lato]);
});

test('nelle capacità la voce è l’id: due capacità con lo stesso id restano un conflitto', () => {
  const cap = (voci) => `(function (g) {\n  const CAPABILITIES = [\n${voci.map((v) => `    {\n      id: '${v[0]}', title: '${v[1]}',\n    },\n`).join('')}  ];\n  g.SN_CAPABILITIES = CAPABILITIES;\n})(globalThis);\n`;
  const base = cap([['a', 'A']]);
  const ok = E.uniscaElenco({ file: CAP, base, main: cap([['a', 'A'], ['b', 'B']]), ramo: cap([['a', 'A'], ['c', 'C']]) });
  assert.equal(ok.ok, true, ok.motivo);
  assert.equal(ok.src, cap([['a', 'A'], ['b', 'B'], ['c', 'C']]));
  const doppia = E.uniscaElenco({ file: CAP, base, main: cap([['a', 'A'], ['b', 'Uno']]), ramo: cap([['a', 'A'], ['b', 'Due']]) });
  assert.equal(doppia.ok, false);
  assert.match(doppia.motivo, /«b»/);
});

test('nell’indice dei pattern la voce è il file del racconto', () => {
  const voce = (titolo, s) => `- **[${titolo}](patterns/${s}.md)** — regola.\n`;
  const idx = (r) => `# Pattern\n\n${r.map((s) => voce(s, s)).join('')}`;
  const base = idx(['a']);
  const ok = E.uniscaElenco({ file: 'PATTERNS.md', base, main: idx(['a', 'b']), ramo: idx(['a', 'c']) });
  assert.deepEqual([ok.ok, ok.src], [true, idx(['a', 'b', 'c'])]);
  assert.equal(E.uniscaElenco({ file: 'PATTERNS.md', base, main: idx(['a', 'b']), ramo: `${idx(['a'])}${voce('Altro titolo', 'b')}` }).ok, false);
});

test('due lati troppo lontani dalla base restano un conflitto col motivo, non un conto senza fine', () => {
  const righe = (pre) => Array.from({ length: E.TETTO_DIFFERENZE }, (_, i) => `    ${pre}${i}: '${pre}${i}',`);
  const base = messaggi(righe('A').map((r) => r.trim().replace(/,$/, '')));
  const lontano = messaggi(righe('B').map((r) => r.trim().replace(/,$/, '')));
  const r = E.uniscaElenco({ file: MSG, base, main: lontano, ramo: messaggi(["A0: 'x'"]) });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /troppo lontani/);
});

test('sugli elenchi veri: due righe aggiunte nello stesso punto dei messaggi', () => {
  const base = readFileSync(join(REPO, PARTE), 'utf8');
  const righe = base.split('\n');
  const i = righe.findIndex((r) => /^\s+SAVE_LINK:/.test(r));
  const con = (riga) => [...righe.slice(0, i + 1), riga, ...righe.slice(i + 1)].join('\n');
  const r = E.uniscaElenco({ file: PARTE, base, main: con("    PROVA_DI_MAIN: 'prova_di_main',"), ramo: con("    PROVA_DEL_RAMO: 'prova_del_ramo',") });
  assert.equal(r.ok, true, r.motivo);
  assert.deepEqual(r.src.split('\n').slice(i + 1, i + 3), ["    PROVA_DI_MAIN: 'prova_di_main',", "    PROVA_DEL_RAMO: 'prova_del_ramo',"]);
  assert.equal(r.src.split('\n').length, righe.length + 2);
});

test('va unito solo un elenco che i due lati hanno cambiato in modo diverso', () => {
  assert.equal(E.daUnire({ file: MSG, base: 'a', main: 'b', ramo: 'c' }), true);
  assert.equal(E.daUnire({ file: MSG, base: 'a', main: 'a', ramo: 'c' }), false);
  assert.equal(E.daUnire({ file: MSG, base: 'a', main: 'b', ramo: 'b' }), false);
  assert.equal(E.daUnire({ file: 'src/shared/altro.js', base: 'a', main: 'b', ramo: 'c' }), false);
});
