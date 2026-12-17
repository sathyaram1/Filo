// Un `catch` (o `finally`) non usa un const/let dichiarato nel suo `try`: lì non esiste, il catch lancia a sua volta e
// a chi aspettava il motivo del rifiuto arriva «x is not defined» (#3093). Guarda src/ e scripts/ col parser di
// TypeScript; un nome ridichiarato nel catch o in uno scope che lo contiene non è un errore.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(join(ROOT, 'package.json'));
const ts = require('typescript');

const CARTELLE = ['src', 'scripts'];
const SALTA = new Set(['node_modules', 'vendor', '.shots', '.out']);

function sorgenti(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    if (SALTA.has(e)) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) sorgenti(p, acc);
    else if (/\.(c|m)?js$/.test(e) && !/\.min\.js$/.test(e)) acc.push(p);
  }
  return acc;
}

function nomiDelLegame(nome, acc) {
  if (!nome) return acc;
  if (ts.isIdentifier(nome)) acc.add(nome.text);
  else if (ts.isObjectBindingPattern(nome) || ts.isArrayBindingPattern(nome)) {
    for (const el of nome.elements) if (!ts.isOmittedExpression(el)) nomiDelLegame(el.name, acc);
  }
  return acc;
}

/** I const/let dichiarati direttamente fra le istruzioni date (non nei blocchi annidati). */
function letConst(istruzioni) {
  const acc = new Set();
  for (const s of istruzioni) {
    if (!ts.isVariableStatement(s)) continue;
    if (!(s.declarationList.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const))) continue;
    for (const d of s.declarationList.declarations) nomiDelLegame(d.name, acc);
  }
  return acc;
}

/** Ogni nome dichiarato in qualunque punto sotto il nodo (variabili, parametri, funzioni, classi, catch). */
function tuttiIDichiarati(nodo) {
  const acc = new Set();
  const visita = (n) => {
    if (ts.isVariableDeclaration(n) || ts.isParameter(n) || ts.isBindingElement(n)) nomiDelLegame(n.name, acc);
    else if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n)) && n.name) acc.add(n.name.text);
    else if (ts.isImportClause(n) && n.name) acc.add(n.name.text);
    else if (ts.isImportSpecifier(n) || ts.isNamespaceImport(n)) acc.add(n.name.text);
    ts.forEachChild(n, visita);
  };
  visita(nodo);
  return acc;
}

/** I nomi che un'istruzione rende visibili accanto a sé: i suoi const/let/function/class/import e i `var` che salgono. */
function dichiaratiAQuestoLivello(s) {
  const acc = letConst([s]);
  if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) acc.add(s.name.text);
  if (ts.isImportDeclaration(s)) for (const x of tuttiIDichiarati(s)) acc.add(x);
  const vars = (n) => {
    if (ts.isFunctionLike(n) || ts.isClassLike(n)) return;
    if (ts.isVariableDeclarationList(n) && !(n.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const))) {
      for (const d of n.declarations) nomiDelLegame(d.name, acc);
    }
    ts.forEachChild(n, vars);
  };
  vars(s);
  return acc;
}

/** I nomi dichiarati negli scope che contengono il try, escluso il try stesso. */
function visibiliFuori(tryNodo) {
  const acc = new Set();
  for (let n = tryNodo.parent; n; n = n.parent) {
    const istruzioni = n.statements;
    // L'istruzione che contiene il try no: i suoi nomi interni (il try stesso compreso) da qui non si vedono.
    const contiene = (s) => s.pos <= tryNodo.pos && tryNodo.end <= s.end;
    if (istruzioni) for (const s of istruzioni) if (!contiene(s)) for (const x of dichiaratiAQuestoLivello(s)) acc.add(x);
    if (ts.isFunctionLike(n)) {
      for (const p of n.parameters || []) nomiDelLegame(p.name, acc);
      if (n.name && ts.isIdentifier(n.name)) acc.add(n.name.text);
    }
    if (ts.isCatchClause(n) && n.variableDeclaration) nomiDelLegame(n.variableDeclaration.name, acc);
    if ((ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n)) && n.initializer) {
      for (const x of tuttiIDichiarati(n.initializer)) acc.add(x);
    }
  }
  return acc;
}

function riferimenti(nodo) {
  const out = [];
  const visita = (n) => {
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      const nonRiferimento = (ts.isPropertyAccessExpression(p) && p.name === n)
        || (ts.isPropertyAssignment(p) && p.name === n)
        || ((ts.isMethodDeclaration(p) || ts.isPropertyDeclaration(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p)) && p.name === n)
        || (ts.isBindingElement(p) && p.propertyName === n)
        || ts.isLabeledStatement(p) || ts.isBreakStatement(p) || ts.isContinueStatement(p);
      if (!nonRiferimento) out.push(n);
    }
    ts.forEachChild(n, visita);
  };
  visita(nodo);
  return out;
}

/** I punti in cui un catch/finally usa un const/let del suo try. PURA sul testo. */
export function variabiliDelTryNelCatch(testo, nomeFile = 'x.js') {
  const sf = ts.createSourceFile(nomeFile, testo, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const trovati = [];
  const visita = (n) => {
    if (ts.isTryStatement(n)) {
      const delTry = letConst(n.tryBlock.statements);
      if (delTry.size) {
        const fuori = visibiliFuori(n);
        for (const blocco of [n.catchClause, n.finallyBlock]) {
          if (!blocco) continue;
          const propri = tuttiIDichiarati(blocco);
          for (const r of riferimenti(blocco.block || blocco)) {
            if (!delTry.has(r.text) || propri.has(r.text) || fuori.has(r.text)) continue;
            const { line } = sf.getLineAndCharacterOfPosition(r.getStart(sf));
            trovati.push({ riga: line + 1, nome: r.text });
          }
        }
      }
    }
    ts.forEachChild(n, visita);
  };
  visita(sf);
  return trovati;
}

test('il caso di #3093: `id` del try usato nel catch si vede; letto da msg no', () => {
  const rotto = `on(X, async (msg) => {
    try { const { id, status } = msg; await scrivi(id, status); }
    catch (e) { console.warn('respinto', id, e.message); return { ok: false }; }
  });`;
  assert.deepEqual(variabiliDelTryNelCatch(rotto), [{ riga: 3, nome: 'id' }]);
  assert.deepEqual(variabiliDelTryNelCatch(rotto.replace("'respinto', id", "'respinto', msg?.id")), []);
});

test('nessun falso allarme: nome dello scope esterno, ridichiarato nel catch, proprietà, chiave, finally', () => {
  const esterno = 'function f(id) { try { const id2 = 1; } catch (e) { log(id); } }';
  assert.deepEqual(variabiliDelTryNelCatch(esterno), []);
  const ombra = 'const id = 0; function f() { try { const id = 1; use(id); } catch (e) { log(id); } }';
  assert.deepEqual(variabiliDelTryNelCatch(ombra), [], 'l’id del modulo è quello che il catch vede');
  const ridichiarato = 'function f() { try { const r = 1; } catch (e) { const r = 2; log(r); } }';
  assert.deepEqual(variabiliDelTryNelCatch(ridichiarato), []);
  const proprieta = 'function f(o) { try { const id = 1; } catch (e) { log(o.id, { id: 2 }); } }';
  assert.deepEqual(variabiliDelTryNelCatch(proprieta), []);
  const varIssata = 'function f() { try { var id = 1; } catch (e) { log(id); } }';
  assert.deepEqual(variabiliDelTryNelCatch(varIssata), [], '`var` sale alla funzione: nel catch esiste');
  const nelFinally = 'function f() { try { let t = 1; } finally { chiudi(t); } }';
  assert.deepEqual(variabiliDelTryNelCatch(nelFinally), [{ riga: 1, nome: 't' }]);
  const abbreviata = 'function f() { try { const id = 1; } catch (e) { return { id }; } }';
  assert.deepEqual(variabiliDelTryNelCatch(abbreviata), [{ riga: 1, nome: 'id' }], 'anche `{ id }` legge la variabile');
});

test('in src/ e scripts/ nessun catch o finally usa un const/let del suo try', () => {
  const errori = [];
  for (const c of CARTELLE) {
    for (const f of sorgenti(join(ROOT, c))) {
      for (const t of variabiliDelTryNelCatch(readFileSync(f, 'utf8'), f)) {
        errori.push(`${relative(ROOT, f).replace(/\\/g, '/')}:${t.riga} «${t.nome}» è dichiarato nel try`);
      }
    }
  }
  assert.deepEqual(errori, [], 'leggi il valore fuori dal try (o dal messaggio): nel catch quel nome non esiste');
});
