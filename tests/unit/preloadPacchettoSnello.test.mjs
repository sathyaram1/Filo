// Il pacchetto delle pagine web viaggia senza righe di commento e in solo ASCII (#3183): pesa in ogni pagina e in ogni
// riquadro. Qui si prova che il codice resta lo stesso, pezzo per pezzo, letto da un parser vero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const { componi, snellisci, POSTO_DEL_RESTO, PACCHETTI } = require('../../src/main/preloadPacchetto.js');

const pacchetti = Object.keys(PACCHETTI).map((ingresso) => ({ ingresso, ...componi({ ingresso }) }));

const MODELLI = new Set([ts.SyntaxKind.NoSubstitutionTemplateLiteral, ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle, ts.SyntaxKind.TemplateTail]);
// Codice e fogli scritti in un template: lì una riga di commento è un commento, e può andarsene. Altrove sarebbe testo.
const CODICE_NEI_MODELLI = (file) => file.startsWith('src/preload/') || ['src/shared/confirmUi.js', 'src/content/riquadroRotto.js'].includes(file);
const daFuga = (s) => s.replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const senzaCommenti = (s) => daFuga(snellisci(s));

function pezzi(file, testo) {
  const sf = ts.createSourceFile(file, testo, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  assert.deepEqual(sf.parseDiagnostics.map((d) => d.messageText), [], `${file} non si legge`);
  const out = [];
  const visita = (n) => {
    let v = '';
    if (n.kind === ts.SyntaxKind.RegularExpressionLiteral) v = daFuga(n.text);
    else if (MODELLI.has(n.kind)) v = CODICE_NEI_MODELLI(file) ? senzaCommenti(n.text) : n.text;
    else if (typeof n.text === 'string' && n.kind !== ts.SyntaxKind.SourceFile) v = n.text;
    out.push(`${n.kind}:${n.operator ?? ''}${n.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)}:${v}`);
    ts.forEachChild(n, visita);
  };
  visita(sf);
  return out;
}

test('ogni modulo dei pacchetti, snellito, è lo stesso codice', () => {
  const visti = new Set(pacchetti.flatMap((p) => p.moduli).filter((f) => f.endsWith('.js')));
  assert.ok(visti.size > 100);
  for (const file of visti) {
    const src = readFileSync(join(ROOT, file), 'utf8');
    const snello = snellisci(src);
    assert.equal(snello.split('\n').length, src.split('\n').length, `${file}: le righe non tornano, gli errori porterebbero quella sbagliata`);
    const prima = pezzi(file, src);
    const dopo = pezzi(file, snello);
    const k = prima.findIndex((x, i) => x !== dopo[i]);
    assert.ok(k < 0 && prima.length === dopo.length, `${file}: cambia «${String(prima[k]).slice(0, 200)}» in «${String(dopo[k]).slice(0, 200)}». `
      + 'Una riga di testo che comincia con // o /* dentro un template va scritta in un altro modo, o si perde');
  }
});

// String.raw non scioglie \uXXXX: va bene solo a chi ne fa una RegExp, che lo legge da sé.
const RAW_PER_REGEXP = ['src/shared/chatArchive.js', 'src/shared/riservatiNelTesto.js'];
test('un String.raw con lettere accentate o simboli finisce solo in una RegExp', () => {
  const trovati = new Set();
  for (const file of new Set(pacchetti.flatMap((p) => p.moduli).filter((f) => f.endsWith('.js')))) {
    const sf = ts.createSourceFile(file, readFileSync(join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
    (function visita(n) {
      if (ts.isTaggedTemplateExpression(n) && /[^\u0000-\u007f]/.test(sf.text.slice(n.template.pos, n.template.end))) trovati.add(file);
      ts.forEachChild(n, visita);
    })(sf);
  }
  assert.deepEqual([...trovati].sort(), RAW_PER_REGEXP, 'un String.raw nuovo con caratteri oltre l\'ASCII: se il suo testo finisce in una RegExp aggiungi qui il file, se no scrivi il simbolo con ${}');
});

test('i pacchetti sono in solo ASCII e senza righe di commento, quindi un byte per carattere', () => {
  for (const { ingresso, ...p } of pacchetti) for (const parte of ['codice', 'resto']) {
    assert.ok(!/[^\u0000-\u007f]/.test(p[parte]), `${ingresso} (${parte}): un carattere solo oltre l'ASCII raddoppia la memoria di tutto il pacchetto`);
    const commenti = p[parte].split('\n').filter((r) => /^\s*\/\//.test(r) && !/^\/\/( (src\/|Generato )|--- pezzo ---$)/.test(r));
    assert.deepEqual(commenti, [], `${ingresso} (${parte})`);
  }
});

test('un errore dentro un modulo snellito porta la riga del sorgente', () => {
  const src = "/* intestazione\n   su due righe */\n// perché\nconst città = 'è';\n  // altro\nthrow new Error(città + ' €');\n";
  try {
    vm.runInThisContext(`(() => {${snellisci(src)}})()`, { filename: 'prova.js' });
    assert.fail('doveva lanciare');
  } catch (e) {
    assert.equal(e.message, 'è €');
    assert.match(e.stack, /prova\.js:6/);
  }
});

test('una riga di commento a blocco seguita da codice, e un «*/» più in là, non portano via niente', () => {
  assert.equal(snellisci('/* a */ uno();\ndue(); /* b */\n/* c */'), '/* a */ uno();\ndue(); /* b */\n');
});

test('il controllo dei siti pericolosi resta nel main, e l\'esame dei link nelle pagine si carica senza', () => {
  for (const { ingresso, codice, resto, moduli } of pacchetti) {
    assert.deepEqual(moduli.filter((f) => /src\/(main\/services\/safebrowse|vendor\/siti-piu-visitati)\//.test(f)), [], ingresso);
    // Lo stesso mondo della sandbox: un renderer, e nessun modulo oltre ai suoi.
    const errori = [];
    const nucleo = codice.replace(/\)\(MODULI, TESTI, richiestaDellaSandbox, RESTO\)\([^\n]*\);\n/, ")(MODULI, TESTI, richiestaDellaSandbox, RESTO)('/src/shared/linkSospetto.js');\n");
    assert.notEqual(nucleo, codice);
    const soloLink = `${POSTO_DEL_RESTO}\n;${resto}\n;${nucleo}`;
    const mondo = { process: { type: 'renderer' }, URL, URLSearchParams, console: { error: (...a) => errori.push(a.join(' ')) }, require: (x) => { throw new Error(`niente ${x}`); } };
    vm.runInNewContext(soloLink, mondo);
    assert.deepEqual(errori, [], ingresso);
    assert.ok(vm.runInNewContext('globalThis.SN_LINK_SOSPETTO', mondo), `${ingresso}: l'esame dei link non c'è`);
  }
});
