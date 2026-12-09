// Verifica #3040: la divisione della home è un puro spostamento. Le dichiarazioni di primo livello di dashboard.js su main
// (il corpo dell'IIFE) sono le stesse, a meno di spazi e commenti, di quelle di dashboard.js e delle sue fette sul ramo.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DIR = 'src/pages/dashboard';

function riferimentoMain() {
  for (const r of ['origin/main', 'main']) {
    try { execFileSync('git', ['rev-parse', '--verify', r], { cwd: ROOT, stdio: 'ignore' }); return r; } catch { /* prova il prossimo */ }
  }
  throw new Error('main non trovato');
}

const sorgente = (nome, testo) => ts.createSourceFile(nome, testo, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

// I token, senza spazi né commenti: due testi uguali a meno degli spazi danno la stessa stringa.
function token(nodo, sf) {
  const sc = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, sf.text.slice(nodo.getStart(sf), nodo.getEnd()));
  const out = [];
  for (let k = sc.scan(); k !== ts.SyntaxKind.EndOfFileToken; k = sc.scan()) {
    if (k === ts.SyntaxKind.SlashToken || k === ts.SyntaxKind.SlashEqualsToken) {
      const re = sc.reScanSlashToken();
      if (re === ts.SyntaxKind.RegularExpressionLiteral) { out.push(sc.getTokenText()); continue; }
    }
    if (k === ts.SyntaxKind.CloseBraceToken) {
      const t = sc.reScanTemplateToken(false);
      if (t !== ts.SyntaxKind.CloseBraceToken) { out.push(sc.getTokenText()); continue; }
    }
    out.push(sc.getTokenText());
  }
  return out.join(' ');
}

const usaStrict = (s) => ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression) && s.expression.text === 'use strict';

function nome(s) {
  if (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) return s.name?.text || '(anonima)';
  if (ts.isVariableStatement(s)) return s.declarationList.declarations.map((d) => d.name.getText()).join(',');
  return '(istruzione)';
}

function istruzioniMain() {
  const testo = execFileSync('git', ['show', `${riferimentoMain()}:${DIR}/dashboard.js`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
  const sf = sorgente('main.js', testo);
  const iife = sf.statements.find((s) => ts.isExpressionStatement(s) && /^\(function/.test(s.getText(sf)));
  expect(iife, 'su main dashboard.js è un IIFE').toBeTruthy();
  const altri = sf.statements.filter((s) => s !== iife);
  expect(altri.map((s) => s.getText(sf)), 'su main fuori dall\'IIFE non c\'è niente').toEqual([]);
  let fn = iife.expression;
  while (ts.isParenthesizedExpression(fn)) fn = fn.expression;
  if (ts.isCallExpression(fn)) { fn = fn.expression; while (ts.isParenthesizedExpression(fn)) fn = fn.expression; }
  return fn.body.statements.filter((s) => !usaStrict(s)).map((s) => ({ file: 'main', nome: nome(s), testo: token(s, sf), fn: ts.isFunctionDeclaration(s) }));
}

function fileDelRamo() {
  const html = readFileSync(join(ROOT, DIR, 'dashboard.html'), 'utf8');
  return [...html.matchAll(/<script src="(dashboard(?:\.[a-z-]+)?\.js)"/g)].map((m) => m[1]);
}

function istruzioniRamo() {
  const out = [];
  for (const f of fileDelRamo()) {
    const sf = sorgente(f, readFileSync(join(ROOT, DIR, f), 'utf8'));
    for (const s of sf.statements) if (!usaStrict(s)) out.push({ file: f, nome: nome(s), testo: token(s, sf), fn: ts.isFunctionDeclaration(s) });
  }
  return out;
}

const conta = (lista) => { const m = new Map(); for (const x of lista) m.set(x.testo, (m.get(x.testo) || 0) + 1); return m; };

test('le dichiarazioni di primo livello sono le stesse prima e dopo, a meno degli spazi', () => {
  const prima = istruzioniMain();
  const dopo = istruzioniRamo();
  expect(prima.length).toBeGreaterThan(200);
  const cp = conta(prima), cd = conta(dopo);
  const sparite = prima.filter((x) => (cd.get(x.testo) || 0) < cp.get(x.testo)).map((x) => `${x.nome}`);
  const nuove = dopo.filter((x) => (cp.get(x.testo) || 0) < cd.get(x.testo)).map((x) => `${x.nome} (${x.file})`);
  expect({ sparite: [...new Set(sparite)], nuove: [...new Set(nuove)] }).toEqual({ sparite: [], nuove: [] });
  expect(dopo.length).toBe(prima.length);
});

test('le fette dichiarano solo funzioni, e il resto gira nello stesso ordine di prima', () => {
  const dopo = istruzioniRamo();
  const nelleFette = dopo.filter((x) => x.file !== 'dashboard.js' && !x.fn).map((x) => `${x.nome} (${x.file})`);
  expect(nelleFette).toEqual([]);
  const ordinePrima = istruzioniMain().filter((x) => !x.fn).map((x) => x.testo);
  const ordineDopo = dopo.filter((x) => x.file === 'dashboard.js' && !x.fn).map((x) => x.testo);
  expect(ordineDopo).toEqual(ordinePrima);
});
