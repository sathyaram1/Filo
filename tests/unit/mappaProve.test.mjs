// La mappa prova → file (#2502): dagli indirizzi registrati ai file del repo, dagli offset alle righe, dal diff alle
// righe del commit della mappa, e dalle righe agli spec, dal più specifico al più largo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  percorsoDaIndirizzo, iniziDiRiga, rigaDi, durateDaRapporto, unisciRegistrazioni, costruisciMappa, righeDellaMappa,
  mappaDaRegistro, blocchiDelDiff, righeDelBlocco, rigaSullaMappa, proveDelCambio, SI_LANCIA,
} from '../../scripts/lib/mappaProve.mjs';
import { chiLegge } from '../../scripts/lib/chiLegge.mjs';
import { testoDellaMappa } from '../../scripts/lib/mappaDelRamo.mjs';
import { omonimeFra, specDellaScelta } from '../../scripts/lib/spec-che-usano.mjs';
import { aLotti, apriTetto, stimaDurataControlli } from '../../scripts/lib/tetto-controlli.mjs';
import { leggiArgomenti, proveDeiFileDiProva, scegli, testoScelta } from '../../scripts/mappa-prove.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

// Il repo e i suoi file:// nella forma del sistema che gira: su Windows `file:///repo/…` senza disco non è un percorso.
const ROOT = resolve('/repo/Filo');
const urlDi = (rel) => pathToFileURL(join(ROOT, rel)).href;

test('gli indirizzi delle pagine e dei preload diventano file del repo, gli altri no', () => {
  assert.equal(percorsoDaIndirizzo('filo://shell/shell.js', ROOT), 'src/renderer/shell.js');
  assert.equal(percorsoDaIndirizzo('filo://shared/messages.js', ROOT), 'src/shared/messages.js');
  assert.equal(percorsoDaIndirizzo('filo://options/options.js', ROOT), 'src/pages/options/options.js');
  assert.equal(percorsoDaIndirizzo('filo://newtab/', ROOT), 'src/pages/dashboard/dashboard.html');
  assert.equal(percorsoDaIndirizzo('filo://src/content/leggi.js', ROOT), 'src/content/leggi.js');
  assert.equal(percorsoDaIndirizzo(join(ROOT, 'src', 'preload', 'shell-preload.js'), ROOT), 'src/preload/shell-preload.js');
  assert.equal(percorsoDaIndirizzo(urlDi('src/main/tabs.js'), ROOT), 'src/main/tabs.js');
  assert.equal(percorsoDaIndirizzo('C:\\repo\\Filo\\src\\main\\tabs.js', 'C:\\repo\\Filo'), 'src/main/tabs.js');
  for (const fuori of ['node:events', 'node:electron/js2c/sandbox_bundle', '', 'filo://asset/icona.svg', join(dirname(ROOT), 'Filo-altro', 'src', 'x.js'), join(ROOT, 'tests', 'x.mjs'), 'https://example.org/a.js', `${ROOT}/src/../../etc/passwd`]) {
    assert.equal(percorsoDaIndirizzo(fuori, ROOT), null, fuori);
  }
});

test('un offset cade sulla sua riga', () => {
  const inizi = iniziDiRiga('a\nbc\n\nd');
  assert.deepEqual(inizi, [0, 2, 5, 6]);
  assert.deepEqual([0, 1, 2, 4, 5, 6, 99].map((o) => rigaDi(inizi, o)), [1, 1, 2, 2, 3, 4, 4]);
});

test('i tempi di ogni spec vengono dall\'ultimo tentativo di ogni caso, anche dentro i describe', () => {
  const rapporto = { suites: [
    { file: 'a.spec.mjs', specs: [{ tests: [{ results: [{ duration: 100 }, { duration: 30 }] }] }], suites: [{ specs: [{ tests: [{ results: [{ duration: 5 }] }] }] }] },
    { file: 'b.spec.mjs', specs: [{ tests: [{ results: [{ duration: 7 }] }] }] },
  ] };
  assert.deepEqual([...durateDaRapporto(rapporto)], [['tests/a.spec.mjs', 35], ['tests/b.spec.mjs', 7]]);
});

const SORGENTE = {
  // righe: 1 commento, 2-4 funzione a, 5-7 funzione b, 8 chiamata
  'src/main/x.js': '// x\nfunction a() {\n  return 1;\n}\nfunction b() {\n  return 2;\n}\na();\n',
  'src/renderer/shell.js': '(() => {\n  function c() {}\n  function d() {}\n  c();\n})();\n',
};
const off = (rel, frammento) => SORGENTE[rel].indexOf(frammento);
const fine = (rel, frammento) => off(rel, frammento) + frammento.length;

function registrazioni() {
  const x = 'src/main/x.js';
  const ux = urlDi(x);
  const s = 'src/renderer/shell.js';
  return [
    // la prova A esegue a(), in due lanci; la B carica x e basta; la C passa dalla shell e da d()
    { prova: 'tests/a.spec.mjs', processo: 'main', indirizzi: { [ux]: [[0, SORGENTE[x].length], [off(x, 'function a'), fine(x, 'return 1;\n}')]] } },
    { prova: 'tests/a.spec.mjs', processo: 'main', indirizzi: { [ux]: [[off(x, 'function a'), fine(x, 'return 1;\n}')]] } },
    { prova: 'tests/b.spec.mjs', processo: 'main', indirizzi: { [ux]: [[0, SORGENTE[x].length]] } },
    { prova: 'tests/c.spec.mjs', processo: 'pagine', indirizzi: { 'filo://shell/shell.js': [[0, SORGENTE[s].length], [off(s, '() => {'), fine(s, 'c();\n})')], [off(s, 'function d'), fine(s, 'function d() {}')]], 'node:events': [[0, 10]] } },
    { prova: '', processo: 'main', indirizzi: { [ux]: [[0, 3]] } },
  ];
}

function mappa() {
  const unite = unisciRegistrazioni(registrazioni(), ROOT);
  return costruisciMappa({ registrazioni: unite, sorgente: (rel) => SORGENTE[rel] ?? null, root: ROOT, durate: new Map([['tests/a.spec.mjs', 3000], ['tests/b.spec.mjs', 1000]]), commit: 'abc' });
}

test('le registrazioni di una prova diventano una, e la mappa scrive righe e insiemi una volta', () => {
  const unite = unisciRegistrazioni(registrazioni(), ROOT);
  assert.deepEqual(unite.map((u) => u.prova), ['tests/a.spec.mjs', 'tests/b.spec.mjs', 'tests/c.spec.mjs', '']);
  assert.equal(unite[0].file['src/main/x.js'].length, 2, 'i due lanci della stessa prova non doppiano la funzione');
  assert.deepEqual(Object.keys(unite[2].file), ['src/renderer/shell.js'], 'node:events non è un file del repo');
  const m = mappa();
  assert.equal(m.senzaProva, 1, 'la registrazione senza prova si conta, non entra');
  assert.deepEqual(m.prove, [{ spec: 'tests/a.spec.mjs', ms: 3000 }, { spec: 'tests/b.spec.mjs', ms: 1000 }, { spec: 'tests/c.spec.mjs', ms: 0 }]);
  const x = m.file['src/main/x.js'];
  assert.deepEqual(x.funzioni.map(([da, a]) => [da, a]), [[1, 8], [2, 4]]);
  assert.deepEqual(m.insiemi[x.carico], [0, 1]);
  assert.deepEqual(m.insiemi[x.funzioni[1][2]], [0]);
});

test('la mappa passa dal registro e torna uguale, anche coi tempi di GitHub davanti alle righe', () => {
  const m = mappa();
  const righe = righeDellaMappa(m).map((r) => `2026-11-26T00:00:00.1234567Z ${r}`);
  const letta = mappaDaRegistro(['altro', ...righe, 'altro ancora'].join('\n'));
  assert.deepEqual(letta.mappa, m);
  assert.match(mappaDaRegistro('[mappa-prove] 2/2 abc').errore || '', /manca il pezzo 1 di 2/);
  assert.match(mappaDaRegistro('niente').errore, /nessuna riga/);
});

test('il diff -U0: righe toccate nella numerazione di prima, aggiunte fra due righe, file nuovi e tolti', () => {
  const diff = [
    'diff --git a/src/main/x.js b/src/main/x.js', '--- a/src/main/x.js', '+++ b/src/main/x.js',
    '@@ -3 +3 @@', '-  return 1;', '+  return 3;',
    '@@ -6,0 +7,2 @@', '+// due', '+// righe',
    'diff --git a/src/n.js b/src/n.js', 'new file mode 100644', '--- /dev/null', '+++ b/src/n.js', '@@ -0,0 +1 @@', '+x',
    'diff --git a/src/v.js b/src/v.js', '--- a/src/v.js', '+++ /dev/null', '@@ -1,2 +0,0 @@', '-a', '-b',
  ].join('\n');
  const { file, nuovi, tolti } = blocchiDelDiff(diff);
  assert.deepEqual(file.get('src/main/x.js').flatMap(righeDelBlocco), [3, 6.5], 'un\'aggiunta sta fra le due righe, non le cambia');
  assert.deepEqual(nuovi, ['src/n.js']);
  assert.deepEqual(tolti, ['src/v.js']);
});

test('una riga di adesso torna alla riga del commit della mappa, oltre i cambi arrivati dopo', () => {
  // dal commit della mappa a oggi: aggiunte 2 righe dopo la 2, tolta la 10, cambiata la 20 (in 3 righe)
  const verso = [{ da: 2, n: 0, nuovoDa: 3, nuovoN: 2 }, { da: 10, n: 1, nuovoDa: 11, nuovoN: 0 }, { da: 20, n: 1, nuovoDa: 21, nuovoN: 3 }];
  assert.equal(rigaSullaMappa(1, verso), 1);
  assert.equal(rigaSullaMappa(2, verso), 2);
  assert.equal(rigaSullaMappa(3, verso), 2, 'una riga aggiunta dopo va dove è stata aggiunta');
  assert.equal(rigaSullaMappa(5, verso), 3);
  assert.equal(rigaSullaMappa(11, verso), 9);
  assert.equal(rigaSullaMappa(12, verso), 11);
  assert.equal(rigaSullaMappa(22, verso), 20, 'dentro un cambio va al suo inizio');
  assert.equal(rigaSullaMappa(24, verso), 21);
  assert.equal(rigaSullaMappa(7, []), 7);
});

test('dalle righe agli spec: prima chi passa dalla funzione cambiata, poi chi carica solo il file', () => {
  const m = mappa();
  const dentroA = proveDelCambio(m, new Map([['src/main/x.js', [3]]]));
  assert.deepEqual(dentroA.prove.map((p) => [p.spec, p.livello]), [['tests/a.spec.mjs', 'funzione']]);
  assert.deepEqual(proveDelCambio(m, new Map([['src/main/x.js', [3]]]), { soglia: 0 }).prove.map((p) => p.livello), ['larga'],
    'una funzione che oltre la soglia di spec eseguono vale come la suite intera');
  const fuoriDaA = proveDelCambio(m, new Map([['src/main/x.js', [8]]]));
  assert.deepEqual(fuoriDaA.prove.map((p) => [p.spec, p.livello]), [['tests/b.spec.mjs', 'file'], ['tests/a.spec.mjs', 'file']], 'stesso livello: prima il più breve');
  const insieme = proveDelCambio(m, new Map([['src/main/x.js', [3, 8]], ['src/renderer/shell.js', [3]], ['src/nuovo.js', [1]]]));
  // a passa dalla funzione cambiata e carica il file cambiato, c solo dalla funzione: a pesa di più.
  assert.deepEqual(insieme.prove.map((p) => [p.spec, p.livello]), [['tests/a.spec.mjs', 'funzione'], ['tests/c.spec.mjs', 'funzione'], ['tests/b.spec.mjs', 'file']]);
  assert.deepEqual(insieme.senzaProve, ['src/nuovo.js']);
  const interoIife = proveDelCambio(m, new Map([['src/renderer/shell.js', [5]]]));
  assert.deepEqual(interoIife.prove.map((p) => p.livello), ['file'], 'la IIFE che avvolge il file vale come il caricamento');
  const fileIntero = proveDelCambio(m, new Map([['src/main/x.js', null]]));
  assert.deepEqual(fileIntero.prove.map((p) => [p.spec, p.file]), [['tests/b.spec.mjs', ['src/main/x.js']], ['tests/a.spec.mjs', ['src/main/x.js']]]);
});

test('lo strumento: opzioni capite, e il testo dice i due livelli, i tempi e i file che nessuno prova', () => {
  assert.deepEqual(leggiArgomenti(['--base', 'origin/main', 'src/a.js']), { comando: 'scegli', file: ['src/a.js'], json: false, base: 'origin/main' });
  assert.match(leggiArgomenti(['--boh']).errore, /non capita/);
  assert.match(leggiArgomenti(['costruisci']).errore, /--registrazioni/);
  const m = mappa();
  const { prove, senzaProve } = proveDelCambio(m, new Map([['src/main/x.js', [3, 8]]]));
  const t = testoScelta({ prove, senzaProve, nuovi: ['src/n.js'], mappa: m, fonte: 'corsa 1' });
  assert.match(t, /passano dalle funzioni cambiate \(1, circa 3 s\)/);
  assert.match(t, /caricano solo i file cambiati \(1, circa 1 s\)/);
  assert.match(t, /Nessuna prova li carica.*src\/n\.js/);
  assert.match(t, /In tutto 2 spec, circa 4 s/);
});

test('una prova cambiata nomina se stessa, un aiuto nomina le prove che lo importano (#2502 giro 2)', () => {
  const sorgenti = new Map([
    ['tests/helpers/finto.mjs', 'export const f = 1;\n'],
    ['tests/helpers/solo.mjs', 'export const s = 1;\n'],
    ['tests/a.spec.mjs', "import { f } from './helpers/finto.mjs';\n"],
    ['tests/b.spec.mjs', "import { g } from './helpers/mezzo.mjs';\n"],
    ['tests/helpers/mezzo.mjs', "export { f as g } from './finto.mjs';\n"],
    ['tests/c.spec.mjs', ''],
  ]);
  const r = proveDeiFileDiProva(['tests/c.spec.mjs', 'tests/helpers/finto.mjs', 'tests/helpers/solo.mjs', 'src/main/x.js'], sorgenti, new Map([['tests/a.spec.mjs', 3000]]));
  assert.deepEqual(r.specDelRamo, ['tests/c.spec.mjs']);
  assert.deepEqual(r.prove.map((p) => [p.spec, p.livello, p.ms]).sort(), [['tests/a.spec.mjs', 'usa', 3000], ['tests/b.spec.mjs', 'usa', 0]]);
  assert.deepEqual(r.senzaProve, ['tests/helpers/solo.mjs']);
  const t = testoScelta({ ...r, nuovi: [], mappa: mappa(), fonte: 'corsa 1' });
  assert.match(t, /Spec cambiati \(1\): tests\/c\.spec\.mjs/);
  assert.match(t, /usano gli aiuti delle prove o gli script cambiati \(2, /);
});

test('finish:check: coi file che la mappa conosce sceglie lei dalle righe cambiate, gli altri restano per area', () => {
  const dir = cartellaTemporanea('mappa-finish-');
  try {
    const g = (...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const scrivi = (rel, testo) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), testo); };
    g('init', '-q', '-b', 'main');
    g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
    scrivi('src/main/x.js', SORGENTE['src/main/x.js']);
    scrivi('src/pages/dashboard/dashboard.css', 'a { color: red; }\n');
    for (const s of ['a', 'b', 'x-area', 'x-persa', 'y-cosa', 'dashboard-home']) scrivi(`tests/${s}.spec.mjs`, '');
    g('add', '-A'); g('commit', '-qm', 'base');
    const commitMappa = g('rev-parse', 'HEAD');
    // Dopo la mappa main aggiunge due righe in cima: la riga cambiata dal ramo va riportata indietro di due.
    scrivi('src/main/x.js', `// uno\n// due\n${SORGENTE['src/main/x.js']}`);
    g('commit', '-qam', 'main va avanti');
    g('checkout', '-q', '-b', 'lavoro');
    // Una riga dentro a() e una del modulo, che gira a ogni caricamento.
    scrivi('src/main/x.js', `// uno\n// due\n${SORGENTE['src/main/x.js'].replace('return 1;', 'return 9;').replace('a();\n', 'a(); a();\n')}`);
    scrivi('src/main/y.js', 'module.exports = 1;\n');
    scrivi('src/pages/dashboard/dashboard.css', 'a { color: blue; }\n');
    g('add', '-A'); g('commit', '-qm', 'lavoro');
    const m = { ...mappa(), commit: commitMappa };
    // Un foglio di stile la mappa lo sa solo da chi lo carica: per lui resta la scelta per area.
    m.file = { ...m.file, 'src/pages/dashboard/dashboard.css': { carico: 0, funzioni: [] } };
    // La suite ha registrato x-area ma non x-persa: la sua parte non è arrivata in fondo.
    m.prove = [...m.prove, { spec: 'tests/x-area.spec.mjs', ms: 0 }];
    const scelta = specDellaScelta({ changed: ['src/main/x.js', 'src/main/y.js', 'src/pages/dashboard/dashboard.css'], base: 'main', root: dir, mappa: m });
    assert.deepEqual(scelta.specs.sort(), ['tests/a', 'tests/dashboard-home', 'tests/x-persa', 'tests/y-cosa'],
      'a passa da a(); y è nuovo e il CSS va per area; x-area la mappa dice che non serve, x-persa non la conosce e va per area');
    assert.deepEqual(scelta.daMappa.soloCaricano, ['tests/b']);
    const testo = testoDellaMappa({ letta: { mappa: m, fonte: 'corsa 7' }, daMappa: scelta.daMappa });
    assert.match(testo, /corsa 7.*1 spec passano dalle funzioni cambiate/);
    assert.match(testo, /Altri 1 caricano soltanto i file cambiati.*suite su main/);
    assert.match(testo, /3 spec la mappa non li conosce/);
    const senza = specDellaScelta({ changed: ['src/main/x.js'], base: 'main', root: dir });
    assert.deepEqual(senza.specs.sort(), ['tests/x-area', 'tests/x-persa'], 'senza mappa resta la scelta per area');
    assert.match(testoDellaMappa({ letta: { errore: 'gh non c\'è' }, daMappa: null }), /non disponibile \(gh non c'è\): scelgo gli spec per area/);
  } finally { togliCartella(dir); }
});

// Un modulo condiviso: costanti nel corpo dell'IIFE, lette da funzioni, una attraverso l'altra.
const MODULO = [
  '(function (global) {', // 1
  "  const VERBO = 'è';", // 2
  '  const CVV = new RegExp(`cvv ${VERBO}`);', // 3
  '  const LISTA = [', // 4
  "    'a',", // 5
  '  ];', // 6
  '  function trova(t) {', // 7
  '    return CVV.test(t);', // 8
  '  }', // 9
  '  function elenca(obj) {', // 10
  '    return LISTA.length + obj.VERBO;', // 11
  '  }', // 12
  '  global.X = { trova, elenca };', // 13
  '})(globalThis);', // 14
].join('\n');
const dentroDelModulo = (r) => (r >= 7 && r <= 9) || (r >= 10 && r <= 12);

/** Le righe che leggono i nomi della riga `riga` del primo file, coi sorgenti dati: [«file:riga»]. */
function letture(sorgenti, riga, dentro) {
  const file = Object.keys(sorgenti);
  return chiLegge({ rel: file[0], righe: [riga], file, sorgente: (f) => sorgenti[f] ?? null, dentro }).lette.map(([f, r]) => `${f}:${r}`).sort();
}

test('una riga fuori dalle funzioni vale per le righe che usano i nomi che dichiara, seguendo le costanti (#2502 giro 1)', () => {
  const nel = (riga) => letture({ x: MODULO }, riga, (_, r) => dentroDelModulo(r));
  assert.deepEqual(nel(2), ['x:3', 'x:8'], 'VERBO entra in CVV, e CVV lo legge trova(); obj.VERBO è un altro nome');
  assert.deepEqual(nel(5), ['x:11'], 'un elemento della tabella vale per la tabella');
  assert.deepEqual(nel(6), ['x:11'], 'anche la riga che la chiude');
  assert.deepEqual(nel(8), [], 'dentro una funzione eseguita decide già la funzione');
  const cjs = "const FILE = 'x.json';\nfunction leggi() {\n  return FILE;\n}\nmodule.exports = { leggi };\n";
  assert.ok(letture({ x: cjs }, 1, (_, r) => r >= 2 && r <= 4).includes('x:3'));
});

// La soglia di compattazione della segnalazione: la dichiara un modulo condiviso, la legge chi compatta.
const TABELLA = [
  '(function (global) {', // 1
  '  const DI_SERIE = Object.freeze({', // 2
  '    // Oltre questa si compatta.', // 3
  '    soglia: 70000,', // 4
  '    acceso: true,', // 5
  '  });', // 6
  '  global.SN_CONTESTO = { DI_SERIE };', // 7
  '})(globalThis);', // 8
].join('\n');

test('una costante letta da un altro modulo arriva alle funzioni di quel modulo, e di una tabella solo a chi legge quella chiave (#2502 giro 2)', () => {
  const sorgenti = {
    'src/shared/contesto.js': TABELLA,
    'src/main/compatta.js': [
      "require('../shared/contesto.js');", // 1
      'const { DI_SERIE } = globalThis.SN_CONTESTO;', // 2
      'function soglia() {', // 3
      '  return DI_SERIE.soglia;', // 4
      '}', // 5
      'function acceso() {', // 6
      '  return DI_SERIE.acceso;', // 7
      '}', // 8
      'function tutte() {', // 9
      '  return Object.keys(DI_SERIE);', // 10
      '}', // 11
    ].join('\n'),
    'src/main/altroNome.js': [
      'const serie = () => (globalThis.SN_CONTESTO && globalThis.SN_CONTESTO.DI_SERIE) || {};', // 1
      'function a() {', // 2
      '  return serie().soglia;', // 3
      '}', // 4
      'function b() {', // 5
      '  return serie().acceso;', // 6
      '}', // 7
    ].join('\n'),
    // Non nomina il modulo: il suo DI_SERIE è un altro.
    'src/main/estraneo.js': 'const DI_SERIE = { soglia: 1 };\nfunction f() {\n  return DI_SERIE.soglia;\n}\n',
  };
  const dentro = (f, r) => ({ 'src/main/compatta.js': r >= 3, 'src/main/altroNome.js': r >= 2, 'src/main/estraneo.js': r >= 2 })[f] || false;
  assert.deepEqual(letture(sorgenti, 4, dentro).filter((x) => !x.startsWith('src/shared/')), ['src/main/altroNome.js:3', 'src/main/compatta.js:10', 'src/main/compatta.js:4']);
  assert.deepEqual(letture(sorgenti, 3, dentro).filter((x) => !x.startsWith('src/shared/')), ['src/main/compatta.js:10'], 'un commento nella tabella non tocca chi legge una chiave');
});

test('con il sorgente, una costante cambiata nomina fra le specifiche chi esegue le funzioni che la leggono', () => {
  const m = {
    prove: [{ spec: 'tests/a.spec.mjs', ms: 1 }, { spec: 'tests/b.spec.mjs', ms: 1 }],
    insiemi: [[0, 1], [0], [1]],
    file: { 'src/shared/x.js': { carico: 0, funzioni: [[1, 14, 0], [7, 9, 1], [10, 12, 2]] } },
  };
  const cambio = new Map([['src/shared/x.js', [2]]]);
  assert.deepEqual(proveDelCambio(m, cambio).prove.map((p) => [p.spec, p.livello]), [['tests/a.spec.mjs', 'file'], ['tests/b.spec.mjs', 'file']]);
  assert.deepEqual(proveDelCambio(m, cambio, { sorgente: () => MODULO }).prove.map((p) => [p.spec, p.livello]), [['tests/a.spec.mjs', 'funzione'], ['tests/b.spec.mjs', 'file']]);
});

test('un file servito senza funzioni (un foglio di stile) lo carica chi l\'ha chiesto', () => {
  const css = 'src/pages/dashboard/dashboard.css';
  const regs = unisciRegistrazioni([{ prova: 'tests/c.spec.mjs', processo: 'main', indirizzi: { 'filo://newtab/dashboard.css': [] } }], ROOT);
  const m = costruisciMappa({ registrazioni: regs, sorgente: (rel) => (rel === css ? 'a {}\n' : null), root: ROOT });
  assert.deepEqual(m.file[css].funzioni, []);
  assert.deepEqual(m.insiemi[m.file[css].carico], [0]);
  const { prove, senzaProve } = proveDelCambio(m, new Map([[css, [1]]]));
  assert.deepEqual(prove.map((p) => [p.spec, p.livello]), [['tests/c.spec.mjs', 'file']]);
  assert.deepEqual(senzaProve, []);
});

test('la durata prevista di finish:check usa i tempi della mappa, gli stessi dello strumento', () => {
  const soloUnit = stimaDurataControlli(0);
  const di = (...ms) => ms.map((_, i) => `tests/p${i}`);
  const con = (ms, tetto = 0) => stimaDurataControlli([di(...ms)], tetto, { tempi: new Map(ms.map((x, i) => [`tests/p${i}.spec.mjs`, x])) });
  const misurata = con([120_000, 180_000]);
  assert.deepEqual([misurata.da, misurata.a], [soloUnit.da + 5, soloUnit.a + 5], 'cinque minuti misurati sono cinque minuti');
  assert.match(misurata.testo, /2 coi tempi misurati dalla suite\)/);
  assert.match(con([120_000, 0]).testo, /1 coi tempi misurati dalla suite, gli altri a circa mezzo minuto/);
  assert.equal(stimaDurataControlli(3).testo, con([0, 0, 0]).testo);
  // Anche il conto dei lanci: sessanta prove da tre minuti non stanno in cento minuti, da mezzo minuto sì.
  const lente = new Array(60).fill(180_000);
  assert.match(con(lente, 100).testo, /Servono fino a \d+ lanci/);
  assert.doesNotMatch(con(lente.map(() => 30_000), 100).testo, /Servono fino a/);
});

test('la fermata al tetto guarda i tempi misurati, e un lotto di prove lente si chiude prima', () => {
  const lente = ['tests/a', 'tests/b', 'tests/c'];
  const tempi = new Map(lente.map((s) => [`${s}.spec.mjs`, 600_000]));
  assert.deepEqual(aLotti(lente, 20), [lente]);
  assert.deepEqual(aLotti(lente, 20, tempi).flat(), lente);
  assert.ok(aLotti(lente, 20, tempi).length > 1, 'trenta minuti di prove non sono un lotto solo');
  const tetto = apriTetto(20, { inizio: 0, ora: () => 0 });
  tetto.lottoCorso();
  assert.equal(tetto.cePosto(lente), true, 'senza tempi vale la stima fissa');
  tetto.tempi = tempi;
  assert.equal(tetto.cePosto(lente), false);
});

// Il file cambiato, chi ne legge la tabella e chi lo usa: la misura di #2502 giro 3, due ore di prove per una parola.
const TESTI = {
  'src/shared/testi.js': [
    '(function (global) {', // 1
    '  const TESTI = {', // 2
    "    soglia: 70000, // { ok, voci: 'altro' }", // 3
    "    titolo: 'La pagina',", // 4
    '    sezioni: [', // 5
    "      { id: 'a', testo: 'una parola' },", // 6
    '    ],', // 7
    '  };', // 8
    '  global.SN_TESTI = { TESTI };', // 9
    '})(globalThis);', // 10
  ].join('\n'),
  'src/main/pubblica.js': [
    "const { SN_TESTI } = require('../shared/testi');", // 1
    'function tutto() {', // 2
    '  return { ...SN_TESTI.TESTI };', // 3
    '}', // 4
    'function limite() {', // 5
    '  return SN_TESTI.TESTI.soglia;', // 6
    '}', // 7
    'module.exports = { tutto, limite };', // 8
  ].join('\n'),
  // Nomina la chiave come codice; gli altri spec solo come parola, o una chiave che nominano tutti.
  'tests/z9.spec.mjs': "await page.fill('#x'); expect(tetti.soglia).toBe(1);\n",
};
const mappaDeiTesti = (quanti) => {
  const prove = [...Array(quanti)].map((_, i) => ({ spec: `tests/z${i}.spec.mjs`, ms: 1000 }));
  return {
    commit: '', prove, insiemi: [prove.map((_, i) => i), [7]],
    file: { 'src/shared/testi.js': { carico: 0, funzioni: [[1, 10, 0]] }, 'src/main/pubblica.js': { carico: 0, funzioni: [[1, 8, 0], [2, 4, 0], [5, 7, 1]] } },
  };
};
const siLanciano = (quanti, riga, altro = {}) => proveDelCambio(mappaDeiTesti(quanti), new Map([['src/shared/testi.js', [riga]]]), {
  sorgente: (f) => TESTI[f] ?? "// la soglia\nexpect(p.titolo).toBe('x');\n", ...altro,
}).prove.filter((p) => SI_LANCIA.has(p.livello)).map((p) => p.spec).sort();

test('una voce cambiata in una tabella letta intera da tanti lancia solo chi legge o nomina quella voce (#2502 giro 3)', () => {
  assert.deepEqual(siLanciano(180, 3), ['tests/z7.spec.mjs', 'tests/z9.spec.mjs'], 'chi legge la soglia, e chi la nomina');
  assert.deepEqual(siLanciano(180, 4), [], 'una chiave che nominano tutti non distingue nessuno');
  assert.deepEqual(siLanciano(180, 6), [], 'una parola di un testo');
  assert.deepEqual(siLanciano(180, 5.5), [], 'una riga aggiunta');
  assert.equal(siLanciano(10, 6).length, 10, 'se la tabella la leggono in pochi, la provano loro');
});

test('chi porta il nome del file si lancia anche quando la funzione cambiata la eseguono quasi tutti (#2502 giro 3)', () => {
  const tutti = [...Array(250)].map((_, i) => `tests/z${i}.spec.mjs`);
  const m = {
    commit: '', prove: [...tutti, 'tests/testi-pagina.spec.mjs'].map((spec) => ({ spec, ms: 1000 })), insiemi: [[...Array(251)].map((_, i) => i)],
    file: { 'src/shared/testi.js': { carico: 0, funzioni: [[1, 40, 0], [4, 9, 0]] } },
  };
  const omonime = omonimeFra(m.prove.map((p) => p.spec));
  const { prove } = proveDelCambio(m, new Map([['src/shared/testi.js', [5]]]), { omonime });
  assert.deepEqual([prove[0].spec, prove[0].livello], ['tests/testi-pagina.spec.mjs', 'nome']);
  assert.deepEqual(prove.filter((p) => SI_LANCIA.has(p.livello)).length, 1);
});

test('lo strumento scarta i file che cambiano solo nei commenti, come finish:check (#2502 giro 3)', () => {
  const m = mappa();
  const diff = 'diff --git a/src/main/x.js b/src/main/x.js\n--- a/src/main/x.js\n+++ b/src/main/x.js\n@@ -3 +3 @@\n-  return 1;\n+  return 2;\n';
  assert.deepEqual(scegli({ mappa: m, diff, root: ROOT }).prove.map((p) => p.spec), ['tests/a.spec.mjs']);
  const scelta = scegli({ mappa: m, diff, soloCommenti: ['src/main/x.js'], root: ROOT });
  assert.deepEqual(scelta.prove, []);
  assert.match(testoScelta({ ...scelta, mappa: m, fonte: 'corsa 1' }), /solo nei commenti, e non scelgono spec: src\/main\/x\.js/);
});
