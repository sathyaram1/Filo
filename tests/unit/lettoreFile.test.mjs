// #3493 — il lettore dei file: la forma giusta, le modifiche al loro posto, il segno perso rimesso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/linguaggiCodice.js');
const C = require('../../src/shared/cambiRighe.js');
const J = require('../../src/shared/jsonConPosti.js');
const F = require('../../src/shared/formeFile.js');
const M = require('../../src/shared/markdownFile.js');
require('../../src/pages/editor/lettore-riga.js');
const L = globalThis.SN_LINGUAGGI_CODICE;

const forma = (n, t) => F.forma(n, t, L.riconosci(n, t).lingua);
const applica = (t, c) => t.slice(0, c.da) + c.con + t.slice(c.a);

test('ogni file prende la sua forma, anche quando l\'estensione non la dice', () => {
  const log = Array.from({ length: 8 }, (_, i) => `2026-12-01 23:00:0${i} INFO copia ${i}`).join('\n');
  assert.equal(forma('LEGGIMI.md', '# Ciao'), 'markdown');
  assert.equal(forma('misure.csv', 'pianta;altezza\na;1,5\nb;2,1'), 'tabella');
  assert.equal(forma('dati.txt', 'a;b;c\n1;2;3\n4;5;6\n7;8;9'), 'tabella');
  assert.equal(forma('conf.json', '{"a":1}'), 'voci');
  assert.equal(forma('backup.log', 'una riga'), 'log');
  assert.equal(forma('uscita.txt', log), 'log');
  assert.equal(forma('lettera.txt', 'Caro Mario,\nti scrivo; come stai; bene; ciao.\n\nA presto'), '');
  assert.equal(forma('config.php', '<?php\n$a = 1;'), '');
});

test('le celle si leggono coi valori giusti e si riscrivono al loro posto', () => {
  const t = 'nome;altezza;nota\n"Rossi; Ada";1,5;"dice ""sì"""\nBo;;x';
  const sep = F.separatore(t);
  assert.equal(sep, ';');
  const righe = F.righeTabella(t);
  const cc = righe.map((r) => F.celle(t, r, sep));
  assert.deepEqual(cc[1].map((c) => c.v), ['Rossi; Ada', '1,5', 'dice "sì"']);
  assert.equal(F.haIntestazione(cc[0]), true);
  const k = F.conti([cc[1][1].v, cc[2][1].v, '2,5'], sep);
  assert.deepEqual([k.media, k.min, k.max, k.mancanti], [2, 1.5, 2.5, 1]);
  const c = cc[2][2];
  assert.equal(applica(t, { da: c.da, a: c.a, con: F.scriviCella('a;b', sep, t.slice(c.da, c.a)) }), t.replace(/x$/, '"a;b"'));
  assert.equal(F.numero('1.234,56'), 1234.56);
  assert.equal(F.numero('12a'), null);
});

test('un JSON rotto da un segno si ripara con un clic e torna valido', () => {
  const buono = '{\n  "nome": "a",\n  "porte": [80, 443],\n  "ok": true\n}\n';
  const casi = {
    'la virgola': buono.replace('"a",', '"a"'),
    'le virgolette': buono.replace('"a"', '"a'),
    'i due punti': buono.replace('"ok":', '"ok"'),
    'la parentesi quadra': buono.replace('443]', '443'),
    'la parentesi graffa': buono.replace(/\}\n$/, ''),
  };
  for (const [cosa, rotto] of Object.entries(casi)) {
    const g = J.guasto(rotto);
    assert.ok(g && g.correzione, cosa);
    assert.ok(g.correzione.nome.startsWith(`Rimetti ${cosa} alla riga`), g.correzione.nome);
    assert.doesNotThrow(() => JSON.parse(applica(rotto, g.correzione)), cosa);
  }
  assert.match(J.guasto('{"a": [1, 2,]}').correzione.nome, /^Togli la virgola in più/);
  assert.equal(J.guasto(buono), null);
  assert.equal(J.guasto('{"a": 1, // nota\n}', { largo: true }), null);
  assert.equal(J.guasto('{ a b c').correzione, null);
});

test('un valore di JSON si cambia da solo, il resto del file resta identico', () => {
  const t = '{ "a" : { "b": [10, "x"] } }';
  const n = J.leggi(t).radice.figli[0].nodo.figli[0].nodo.figli;
  assert.equal(applica(t, { ...n[0].nodo, con: J.scriviValore('12', n[0].nodo.tipo) }), '{ "a" : { "b": [12, "x"] } }');
  assert.equal(applica(t, { ...n[1].nodo, con: J.scriviValore('7', n[1].nodo.tipo) }), '{ "a" : { "b": [10, "7"] } }');
});

test('il segno perso cambiando una riga di codice si rimette; un cambio voluto non si tocca', () => {
  const prima = "<?php\ndefine('DB_PASSWORD', 'vecchia');\n$x = 1;\n";
  const senzaApice = prima.replace("'vecchia'", "'nuo)va");
  const g = F.guasto({ nome: 'config.php', lingua: 'php', prima, testo: senzaApice });
  assert.equal(g.correzione.nome, 'Rimetti l\'apice alla riga 2');
  assert.equal(applica(senzaApice, g.correzione), prima.replace('vecchia', 'nuo)va'));
  assert.equal(F.guasto({ lingua: 'php', prima, testo: prima.replace('$x = 1;', '$x = 1') }).correzione.nome, 'Rimetti il punto e virgola alla riga 3');
  assert.equal(F.guasto({ lingua: 'php', prima, testo: prima.replace('vecchia', 'altra') }), null);
  assert.equal(F.guasto({ lingua: 'javascript', prima: 'a = 1;', testo: 'a = 1' }), null);
});

test('i cambi dicono la riga, e uno solo si rimette com\'era', () => {
  const a = 'uno\ndue\ntre\nquattro\ncinque';
  const b = 'uno\nDUE\ntre\nquattro\nquattro e mezzo\ncinque';
  const c = C.cambi(a, b);
  assert.deepEqual(c.map((x) => [x.riga, x.prima, x.dopo]), [[2, ['due'], ['DUE']], [5, [], ['quattro e mezzo']]]);
  assert.equal(C.rimetti(b, c[0]), 'uno\ndue\ntre\nquattro\nquattro e mezzo\ncinque');
  assert.equal(C.rimetti(C.rimetti(b, c[1]), c[0]), a);
  assert.deepEqual(C.cambi(a, a), []);
});

test('due testi troppo diversi danno un cambio solo, che rimesso ridà quello di prima', () => {
  const mille = (x) => ['testa', ...Array.from({ length: 4000 }, (_, i) => `${x} ${i}`), 'coda'].join('\n');
  const c = C.cambi(mille('a'), mille('b'));
  assert.deepEqual([c.length, c[0].riga, c[0].prima.length, c[0].dopo.length], [1, 2, 4000, 4000]);
  assert.equal(C.rimetti(mille('b'), c[0]), mille('a'));
});

test('un buco nei dati è lo stesso per la riga in cima e per il menu della colonna', () => {
  const buchi = ['', '-', 'n/a', 'NaN', 'null', 'n.d.', '  '];
  const t = `pianta;altezza\n${buchi.map((x, i) => `p${i};${x}`).join('\n')}\nq;2,5\nr;3,5`;
  const altezze = F.righeTabella(t).slice(1).map((r) => F.celle(t, r, ';')[1].v);
  assert.equal(F.conti(altezze, ';').mancanti, buchi.length);
  assert.match(globalThis.SN_LETTORE_RIGA.dellaTabella(t, ';')[0].t, new RegExp(`${buchi.length} valori mancanti`));
});

// Il guasto era quadratico: una ricerca fino in fondo al file per ogni riga fermava la scheda mezzo minuto.
test('una tabella da centomila righe senza virgolette si legge in un attimo', () => {
  const t = Array.from({ length: 100_000 }, (_, i) => `${i};nome ${i};1,5;Trento;2026-01-01`).join('\n');
  let righe;
  const c = costoInUnita(() => {
    righe = F.righeTabella(t);
    for (const r of righe) F.celle(t, r, ',');
  }, { tetto: 60 });
  assert.equal(righe.length, 100_000);
  assert.ok(c.entro, c.come);
});

test('il Markdown non lascia passare HTML né indirizzi che escono dal web', () => {
  const h = M.render('# Titolo\n<img src=x onerror=alert(1)> [x](javascript:alert(1)) [y](filo://preferences/) [z](misure.csv) [w](https://filo.it)\n\n- [ ] da fare\n- [x] fatto');
  assert.ok(!/<img|href="(?:javascript|filo)/i.test(h));
  assert.ok(h.includes('data-vicino="misure.csv"') && h.includes('href="https://filo.it"'));
  assert.equal((h.match(/type="checkbox"/g) || []).length, 2);
  const t = 'a\n\n- [ ] da fare';
  assert.equal(applica(t, M.spunta(t, 3, true)), 'a\n\n- [x] da fare');
});

test('di un log si contano errori e periodo', () => {
  const r = F.riassuntoLog(['2026-12-01 23:00:00 INFO parte', '2026-12-01 23:00:05 ERROR disco pieno', '2026-12-01 23:00:06 INFO finito con 0 errors', '2026-12-02 01:00:00 WARN lento']);
  assert.deepEqual([r.errori, r.avvisi, r.ultimoErrore], [1, 1, 1]);
  assert.ok(r.ultimo - r.primo === 2 * 3600 * 1000);
});
