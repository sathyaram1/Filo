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

// Il main da cui il ramo parte: dopo un riallineamento è il main nuovo, con le modifiche degli altri alla home.
function riferimentoMain() {
  for (const r of ['origin/main', 'main']) {
    try { return execFileSync('git', ['merge-base', 'HEAD', r], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { /* prova il prossimo */ }
  }
  throw new Error('main non trovato');
}

const sorgente = (nome, testo) => ts.createSourceFile(nome, testo, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

// I token, senza spazi né commenti: due testi uguali a meno degli spazi danno la stessa stringa.
function token(nodo, sf) {
  const sc = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, sf.text.slice(nodo.getStart(sf), nodo.getEnd()));
  const out = [];
  const K = ts.SyntaxKind;
  const graffe = []; // per ogni ${ aperto, le graffe aperte dentro di lui
  let prec = null;
  const regexPossibile = () => prec == null || [K.OpenParenToken, K.OpenBracketToken, K.OpenBraceToken, K.CommaToken, K.SemicolonToken,
    K.ColonToken, K.EqualsToken, K.QuestionToken, K.ExclamationToken, K.AmpersandAmpersandToken, K.BarBarToken, K.QuestionQuestionToken,
    K.EqualsGreaterThanToken, K.ReturnKeyword, K.TypeOfKeyword, K.CaseKeyword, K.PlusToken, K.MinusToken, K.EqualsEqualsEqualsToken,
    K.ExclamationEqualsEqualsToken, K.TemplateHead, K.TemplateMiddle, K.CloseBraceToken].includes(prec);
  for (let k = sc.scan(); k !== K.EndOfFileToken; k = sc.scan()) {
    if ((k === K.SlashToken || k === K.SlashEqualsToken) && regexPossibile()) k = sc.reScanSlashToken();
    else if (k === K.CloseBraceToken && graffe.length) {
      if (graffe[graffe.length - 1] === 0) { k = sc.reScanTemplateToken(false); if (k === K.TemplateTail) graffe.pop(); }
      else graffe[graffe.length - 1]--;
    } else if (k === K.OpenBraceToken && graffe.length) graffe[graffe.length - 1]++;
    else if (k === K.DollarBraceToken) graffe[graffe.length - 1]++;
    if (k === K.TemplateHead) graffe.push(0);
    out.push(sc.getTokenText());
    prec = k;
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

test('dashboard.js e le sue fette stanno sotto le 1.000 righe', () => {
  const righe = Object.fromEntries(fileDelRamo().map((f) => [f, readFileSync(join(ROOT, DIR, f), 'utf8').split('\n').length]));
  expect(Object.keys(righe).length).toBeGreaterThan(1);
  expect(Object.entries(righe).filter(([, n]) => n >= 1000)).toEqual([]);
});

// Le fette portano anche qualche let/const col suo valore di partenza (null, un letterale): che al caricamento non chiamino
// niente lo tiene la sentinella delle fette. Qui: ciò che resta in dashboard.js gira nell'ordine di prima.
test('le istruzioni rimaste in dashboard.js girano nello stesso ordine di prima', () => {
  const dopo = istruzioniRamo();
  const spostate = new Set(dopo.filter((x) => x.file !== 'dashboard.js' && !x.fn).map((x) => x.testo));
  const ordinePrima = istruzioniMain().filter((x) => !x.fn && !spostate.has(x.testo)).map((x) => x.testo);
  const ordineDopo = dopo.filter((x) => x.file === 'dashboard.js' && !x.fn).map((x) => x.testo);
  expect(ordineDopo).toEqual(ordinePrima);
});
