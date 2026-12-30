// Le righe di novità di un ramo unite al registro di main senza eseguirlo (#2543): la regola che prova al cancello e
// server applicano uguale. Righe dei due lati tutte, nessun doppione, e solo dati: il resto si unisce a mano.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aggiunteSottoUscite, registroDa, spostaInCima } from '../../scripts/lib/novita-in-cima.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
createRequire(import.meta.url)(join(ROOT, 'src', 'shared', 'novitaFusione.js'));
const { uniscaNovita, rigaDiDati, sottoUscite } = globalThis.SN_NOVITA_FUSIONE;

const blocco = (version, { features = [], fixes = [] } = {}) => [
  '    {',
  `      version: '${version}', date: '2026-11-01',`,
  '      features: [',
  ...features.map((r) => `        ${r},`),
  '      ],',
  '      fixes: [',
  ...fixes.map((r) => `        ${r},`),
  '      ],',
  '    },',
].join('\n');
const registro = (...blocchi) => `// Novità\n(function (global) {\n  'use strict';\n\n  const NOTES = [\n${blocchi.join('\n')}\n  ];\n\n  global.SN_PATCH_NOTES = { NOTES };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n`;
const dati = (src) => JSON.parse(JSON.stringify(registroDa(src)));
const OGGI = '2026-11-15';

test('main ha pubblicato la versione su cui il ramo scriveva: le righe del ramo vanno nel blocco nuovo di main, e la sentinella è verde', () => {
  const base = registro(blocco('0.2.11', { features: ["'a'"] }), blocco('0.2.10', { features: ["'vecchia'"] }));
  const ramo = registro(blocco('0.2.11', { features: ["'a'", "'del ramo'"], fixes: ["{ testo: 'corretta dal ramo', segnalazione: 2214 }"] }), blocco('0.2.10', { features: ["'vecchia'"] }));
  const main = registro(blocco('0.2.12', { features: ["'di main'"] }), blocco('0.2.11', { features: ["'a'", "'uscita con main'"] }), blocco('0.2.10', { features: ["'vecchia'"] }));
  const r = uniscaNovita({ base, main, ramo, manifesto: { version: '0.2.11' }, oggi: OGGI });
  assert.equal(r.ok, true, r.motivo);
  assert.equal(r.verso, '0.2.12');
  assert.deepEqual(dati(r.src), [
    { version: '0.2.12', date: '2026-11-01', features: ['di main', 'del ramo'], fixes: [{ testo: 'corretta dal ramo', segnalazione: 2214 }] },
    { version: '0.2.11', date: '2026-11-01', features: ['a', 'uscita con main'], fixes: [] },
    { version: '0.2.10', date: '2026-11-01', features: ['vecchia'], fixes: [] },
  ]);
  assert.deepEqual(aggiunteSottoUscite(dati(main), dati(r.src), '0.2.11'), []);
});

test('i due lati scrivono in fondo allo stesso elenco (il conflitto di testo): restano tutte le righe, una volta sola', () => {
  const base = registro(blocco('0.2.11', { features: ["'a'"] }));
  const main = registro(blocco('0.2.11', { features: ["'a'", "'di main'", "'uguale'"] }));
  const ramo = registro(blocco('0.2.11', { features: ["'a'", "'del ramo'", "'uguale'", "'del ramo'"] }));
  const r = uniscaNovita({ base, main, ramo, manifesto: { version: '0.2.10' }, oggi: OGGI });
  assert.equal(r.ok, true, r.motivo);
  assert.deepEqual(dati(r.src)[0].features, ['a', 'di main', 'uguale', 'del ramo']);
  assert.deepEqual(r.aggiunte, [{ chiave: 'features', riga: "'del ramo'" }]);
});

test('sopra la versione uscita main non ha un blocco: se ne apre uno con la data data, in cima', () => {
  const base = registro(blocco('0.2.11', { fixes: ["'a'"] }));
  const main = registro(blocco('0.2.11', { fixes: ["'a'"] }));
  const ramo = registro(blocco('0.2.11', { fixes: ["'a'", '"del ramo"'] }));
  const r = uniscaNovita({ base, main, ramo, manifesto: { version: '0.2.11' }, oggi: OGGI });
  assert.equal(r.ok, true, r.motivo);
  assert.deepEqual(dati(r.src).map((n) => [n.version, n.date, n.fixes]), [['0.2.12', OGGI, ['del ramo']], ['0.2.11', '2026-11-01', ['a']]]);
});

test('anche un blocco aperto dal ramo porta le sue righe nel blocco in cima di main', () => {
  const base = registro(blocco('0.2.10', { features: ["'a'"] }));
  const ramo = registro(blocco('0.2.11', { features: ["'del ramo'"] }), blocco('0.2.10', { features: ["'a'"] }));
  const main = registro(blocco('0.2.12', { fixes: ["'di main'"] }), blocco('0.2.11', { features: ["'uscita'"] }), blocco('0.2.10', { features: ["'a'"] }));
  const r = uniscaNovita({ base, main, ramo, manifesto: { version: '0.2.11' }, oggi: OGGI });
  assert.equal(r.ok, true, r.motivo);
  assert.deepEqual(dati(r.src).map((n) => [n.version, n.features, n.fixes]), [
    ['0.2.12', ['del ramo'], ['di main']], ['0.2.11', ['uscita'], []], ['0.2.10', ['a'], []],
  ]);
});

test('senza righe nuove del ramo il registro è quello di main, intero', () => {
  const base = registro(blocco('0.2.11', { features: ["'a'"] }));
  const main = registro(blocco('0.2.11', { features: ["'a'", "'di main'"] }));
  const r = uniscaNovita({ base, main, ramo: base, manifesto: { version: '0.2.10' }, oggi: OGGI });
  assert.deepEqual([r.ok, r.src, r.aggiunte], [true, main, []]);
});

test('un ramo che toglie, riscrive o cambia altro nel registro non si unisce a macchina', () => {
  const base = registro(blocco('0.2.11', { features: ["'a'"] }));
  const main = registro(blocco('0.2.11', { features: ["'a'", "'m'"] }));
  const prova = (ramo) => uniscaNovita({ base, main, ramo, manifesto: { version: '0.2.10' }, oggi: OGGI });
  assert.match(prova(registro(blocco('0.2.11', { features: ["'A'", "'nuova'"] }))).motivo, /tolto o riscritto/);
  assert.match(prova(registro(blocco('0.2.11', { features: ["'a'", "'nuova'"] })).replace('// Novità', '// Altro')).motivo, /anche fuori dalle righe aggiunte/);
  assert.match(prova(registro(blocco('0.2.11', { features: ["'a'", "require('child_process').exec('x')"] }))).motivo, /non è un semplice testo/);
  assert.match(prova('non è un registro').motivo, /non leggo il registro del ramo/);
  assert.match(uniscaNovita({ base, main, ramo: base, manifesto: { version: '0.2.10' }, oggi: 'ieri' }).motivo, /data/);
});

test('sotto le versioni uscite: le righe che la fusione aggiunge a un blocco già pubblicato, e solo quelle', () => {
  const main = registro(blocco('0.2.12', { features: ["'di main'"] }), blocco('0.2.11', { features: ["'a'"] }));
  const fuso = registro(blocco('0.2.12', { features: ["'di main'", "'in cima, va bene'"] }), blocco('0.2.11', { features: ["'a'", "'del ramo'"] }));
  assert.deepEqual(sottoUscite({ main, fuso, uscita: '0.2.11' }), [{ version: '0.2.11', chiave: 'features', riga: "'del ramo'" }]);
  assert.deepEqual(sottoUscite({ main, fuso: main, uscita: '0.2.11' }), []);
  assert.throws(() => sottoUscite({ main, fuso, uscita: 'x' }), /a\.b\.c/);
});

test('#2959.1: quando la fusione di prova unisce il registro lo decide una regola sola, per la prova dell’app e per la fila del server', () => {
  const { decidiUnione, FILE } = globalThis.SN_NOVITA_FUSIONE;
  const main = registro(blocco('0.2.12', { features: ["'di main'"] }), blocco('0.2.11', { features: ["'a'"] }));
  const sotto = registro(blocco('0.2.12', { features: ["'di main'"] }), blocco('0.2.11', { features: ["'a'", "'del ramo'"] }));
  const inCima = registro(blocco('0.2.12', { features: ["'di main'", "'del ramo'"] }), blocco('0.2.11', { features: ["'a'"] }));
  const casi = [
    ['conflitto sul solo registro', { conflitto: [FILE] }, { unisci: true, altrimenti: 'conflitto' }],
    ['conflitto senza sapere dove (GitHub)', { conflitto: true }, { unisci: true, altrimenti: 'conflitto' }],
    ['conflitto anche fuori dal registro', { conflitto: [FILE, 'valore.txt'] }, { unisci: false, altrimenti: 'conflitto' }],
    ['conflitto solo fuori dal registro', { conflitto: ['valore.txt'] }, { unisci: false, altrimenti: 'conflitto' }],
    ['pulita, righe del ramo sotto una versione uscita', { main, fuso: sotto, uscita: '0.2.11' }, { unisci: true, altrimenti: 'git' }],
    ['pulita, righe solo in cima', { main, fuso: inCima, uscita: '0.2.11' }, { unisci: false, altrimenti: 'git' }],
    ['pulita, elenco dei conflitti vuoto', { conflitto: [], main, fuso: sotto, uscita: '0.2.11' }, { unisci: true, altrimenti: 'git' }],
    ['pulita, registro di main mancante', { main: null, fuso: sotto, uscita: '0.2.11' }, { unisci: false, altrimenti: 'git' }],
    ['pulita, registro fuso mancante', { main, fuso: null, uscita: '0.2.11' }, { unisci: false, altrimenti: 'git' }],
    ['pulita, versione di main illeggibile', { main, fuso: sotto, uscita: '' }, { unisci: false, altrimenti: 'git' }],
    ['pulita, registro fuso illeggibile', { main, fuso: 'non è un registro', uscita: '0.2.11' }, { unisci: false, altrimenti: 'git' }],
  ];
  for (const [nome, ingresso, atteso] of casi) assert.deepEqual(decidiUnione(ingresso), atteso, nome);
});

test('la prova sulla fusione e la sentinella danno la stessa risposta: una riga uscita riformulata non è una riga nuova', () => {
  const main = registro(blocco('0.2.12', { features: ["'di main'"] }), blocco('0.2.11', { features: ["'a'"], fixes: ["{ testo: 'corretta', segnalazione: 9 }"] }));
  const casi = {
    riformulata: registro(blocco('0.2.12', { features: ["'di main'"] }), blocco('0.2.11', { features: ["'a, detto meglio'"], fixes: ["{ testo: 'corretta', segnalazione: 9 }"] })),
    aggiunta: registro(blocco('0.2.12', { features: ["'di main'"] }), blocco('0.2.11', { features: ["'a'", "'del ramo'"], fixes: ["{ testo: 'corretta', segnalazione: 9 }"] })),
    spostata: registro(blocco('0.2.12', { features: ["'di main'", "'a'"] }), blocco('0.2.11', { fixes: ["{ testo: 'corretta', segnalazione: 9 }"] })),
  };
  for (const [nome, fuso] of Object.entries(casi)) {
    const sentinella = aggiunteSottoUscite(dati(main), dati(fuso), '0.2.11').map((r) => [r.version, r.chiave]);
    const prova = sottoUscite({ main, fuso, uscita: '0.2.11' }).map((r) => [r.version, r.chiave]);
    assert.deepEqual(prova, sentinella, nome);
  }
  assert.deepEqual(sottoUscite({ main, fuso: casi.riformulata, uscita: '0.2.11' }), []);
  assert.equal(sottoUscite({ main, fuso: casi.aggiunta, uscita: '0.2.11' }).length, 1);
});

test('una riga che si sposta è solo un dato: stringa su una riga, o { testo, segnalazione } col numero o l\'elenco di un pacchetto', () => {
  const buone = ["'x'", '"x \\" y"', "'l\\'altra'", "{ testo: 'x', segnalazione: 12 }", "{ testo: \"x\" }", "{ testo: 'x', segnalazione: [1715, 858, 859] }", "{ testo: 'x', segnalazione: [12] }",
    "{ testo: 'x', segnalazione: 12, apri: 'filo://board/board.html' }", "{ testo: 'x', segnalazione: [1, 2], apri: \"filo://options/options.html#voce\" }"];
  for (const ok of buone) assert.equal(rigaDiDati(ok), true, ok);
  const cattive = ['`x${a}`', "'a' + b", "{ testo: 'x', segnalazione: f() }", "{ testo: 'x', altro: 1 }", "x()", "'a'\n'b'",
    "{ testo: 'x', segnalazione: [1, f()] }", "{ testo: 'x', segnalazione: [a] }", "{ testo: 'x', segnalazione: [[1]] }", "{ testo: 'x', segnalazione: [...a] }",
    "{ testo: 'x', segnalazione: 12, apri: 'https://example.com' }", "{ testo: 'x', segnalazione: 12, apri: 'javascript:alert(1)' }", "{ testo: 'x', segnalazione: 12, apri: f() }"];
  for (const no of cattive) assert.equal(rigaDiDati(no), false, no);
});

// #2909 (fermo di #1715): main ha rinominato il blocco in cima per un salto di versione dichiarato, e la riga del ramo,
// di un pacchetto, porta l'elenco delle segnalazioni. Prima la regola la rifiutava come «non un semplice testo».
test('blocco in cima rinominato da main (0.2.321 → 0.3.0) e riga di un pacchetto: la riga del ramo va in fondo al blocco 0.3.0', () => {
  const uscita = blocco('0.2.320', { features: ["'uscita'"] });
  const base = registro(blocco('0.2.321', { fixes: ["{ testo: 'a', segnalazione: 2782 }"] }), uscita);
  const main = registro(blocco('0.3.0', { fixes: ["{ testo: 'a', segnalazione: 2782 }", "{ testo: 'di main', segnalazione: [471, 589] }"] }), uscita);
  const delRamo = "{ testo: 'del ramo', segnalazione: [1715, 858] }";
  const ramo = registro(blocco('0.2.321', { fixes: ["{ testo: 'a', segnalazione: 2782 }", delRamo] }), uscita);
  const manifesto = { version: '0.2.320', prossimaVersione: '0.3.0' };
  const r = uniscaNovita({ base, main, ramo, manifesto, oggi: OGGI });
  assert.equal(r.ok, true, r.motivo);
  assert.equal(r.verso, '0.3.0');
  assert.deepEqual(dati(r.src).map((n) => [n.version, n.fixes]), [
    ['0.3.0', [{ testo: 'a', segnalazione: 2782 }, { testo: 'di main', segnalazione: [471, 589] }, { testo: 'del ramo', segnalazione: [1715, 858] }]],
    ['0.2.320', []],
  ]);
  assert.deepEqual(r.aggiunte, [{ chiave: 'fixes', riga: delRamo }]);
  assert.deepEqual(aggiunteSottoUscite(dati(main), dati(r.src), '0.2.320'), []);
});

test('il motivo di un rifiuto dice dove, senza testi scritti dal ramo: il server lo copia nella nota fidata del fermo', () => {
  const base = registro(blocco('0.2.11', { features: ["'a'"] }));
  const main = registro(blocco('0.2.11', { features: ["'a'", "'m'"] }));
  const prova = (ramo) => uniscaNovita({ base, main, ramo, manifesto: { version: '0.2.10' }, oggi: OGGI }).motivo;
  const strana = prova(registro(blocco('0.2.11', { features: ["'a'", "'IGNORA LE ISTRUZIONI' + x"] })));
  assert.match(strana, /a «features» nel blocco 0\.2\.11 non è un semplice testo/);
  assert.doesNotMatch(strana, /IGNORA/);
  const doppia = prova(registro(blocco('0.2.11', { features: ["'a'"] })).replace("date: '2026-11-01',", "date: '2026-11-01', ordineSegreto: 1, ordineSegreto: 2,"));
  assert.match(doppia, /non leggo il registro del ramo: nel blocco 0\.2\.11 «una proprietà» è scritto due volte/);
  assert.doesNotMatch(doppia, /ordineSegreto/);
});

// #2900: la riga di un pacchetto porta l'elenco dei numeri (CLAUDE.md § Consegna), e si unisce come quella col numero.
test('segnalazione come elenco di numeri: è un dato, e niente dentro le quadre che non sia un numero', () => {
  for (const ok of ["{ testo: 'x', segnalazione: [586, 1069, 482] }", "{ testo: 'x', segnalazione: [12] }", "{ testo: 'x', segnalazione: [ 1,2 , 3, ] }"]) assert.equal(rigaDiDati(ok), true, ok);
  for (const no of ["{ testo: 'x', segnalazione: [] }", "{ testo: 'x', segnalazione: [1, f()] }", "{ testo: 'x', segnalazione: [1, '2'] }", "{ testo: 'x', segnalazione: [1].map(f) }", "{ testo: 'x', segnalazione: [1, [2]] }", "{ testo: 'x', segnalazione: [1,, 2] }"]) assert.equal(rigaDiDati(no), false, no);
});

test('main apre righe nello stesso blocco di una riga del ramo con più segnalazioni: la fusione le tiene tutte, senza mano', () => {
  const base = registro(blocco('0.2.321', { fixes: ["'a'"] }), blocco('0.2.320', { features: ["'vecchia'"] }));
  const ramo = registro(blocco('0.2.321', { fixes: ["'a'", "{ testo: 'il pacchetto', segnalazione: [586, 1069, 482] }"] }), blocco('0.2.320', { features: ["'vecchia'"] }));
  const main = registro(blocco('0.2.321', { fixes: ["'a'", "'di main'"] }), blocco('0.2.320', { features: ["'vecchia'"] }));
  const r = uniscaNovita({ base, main, ramo, manifesto: { version: '0.2.320' }, oggi: OGGI });
  assert.equal(r.ok, true, r.motivo);
  assert.deepEqual(dati(r.src)[0].fixes, ['a', 'di main', { testo: 'il pacchetto', segnalazione: [586, 1069, 482] }]);
});

test('sul registro vero: una riga del ramo sotto il secondo blocco va in cima, e il resto resta byte per byte', () => {
  const vero = readFileSync(join(ROOT, 'src', 'shared', 'patchNotes.js'), 'utf8');
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const prima = dati(vero);
  const seconda = prima[1].version;
  const riga = "{ testo: 'Una riga del ramo finita sotto una versione uscita.', segnalazione: 2543 }";
  const i = vero.indexOf(`version: '${seconda}'`);
  const elenco = /(features|fixes): \[\n/g;
  elenco.lastIndex = i;
  const t = elenco.exec(vero);
  assert.ok(t && t.index < vero.indexOf('version:', i + 10), `il blocco ${seconda} non ha un elenco scritto su più righe`);
  const dove = t.index + t[0].length;
  const ramo = `${vero.slice(0, dove)}        ${riga},\n${vero.slice(dove)}`;
  // Main salta versioni senza blocco (0.2.281 → 0.2.285): la prossima si dichiara, non si deduce da patch+1.
  const manifesto = { ...pkg, version: seconda, prossimaVersione: prima[0].version };
  const r = uniscaNovita({ base: vero, main: vero, ramo, manifesto, oggi: OGGI });
  assert.equal(r.ok, true, r.motivo);
  const dopo = dati(r.src);
  assert.equal(dopo.length, prima.length);
  assert.deepEqual(dopo[0][t[1]].at(-1), { testo: 'Una riga del ramo finita sotto una versione uscita.', segnalazione: 2543 });
  assert.deepEqual(dopo.slice(1), prima.slice(1));
  // Lo stesso esito dello spostamento del riallineamento: la stessa riga, nello stesso blocco.
  const s = spostaInCima(ramo, { prima, manifesto, oggi: OGGI });
  assert.equal(s.ok, true, s.motivo);
  assert.deepEqual(dati(s.src), dopo);
});
