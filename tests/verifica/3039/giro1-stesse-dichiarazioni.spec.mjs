// Verifica di #3039, giro 1: la divisione di src/main/tabs.js è un puro spostamento. Si confronta il file com'era sulla
// base del ramo con tabs.js più i moduli nuovi di src/main/tabs/: stesse dichiarazioni di primo livello e stessi metodi
// di TabManager, a meno di spazi, commenti e della grafia dei require relativi (il modulo è sceso di una cartella).
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());
const require = createRequire(join(ROOT, 'package.json'));
const ts = require('typescript');

const MODULI = ['apertura', 'attivazione', 'chiusura', 'comuni', 'cornice', 'eventi', 'finestreDellaPagina', 'guardie',
  'navigazione', 'proxy', 'riapertura', 'riordino', 'sessione'];
const FILE = ['tabs.js', ...MODULI.map((m) => `tabs/${m}.js`)];
const CLASSI = new Set(['TabManager', 'CorniceSchede', 'AperturaSchede', 'ChiusuraSchede', 'RiaperturaSchede', 'ProxySchede',
  'RiordinoSchede', 'AttivazioneSchede', 'NavigazioneSchede', 'EventiSchede', 'FinestreDellaPagina', 'GuardieSchede', 'SessioneSchede']);

function base() {
  for (const rif of ['origin/main', 'main']) {
    try { return execFileSync('git', ['merge-base', 'HEAD', rif], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch (_) {}
  }
  throw new Error('nessuna base per il confronto');
}
const VECCHIO = execFileSync('git', ['show', `${base()}:src/main/tabs.js`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
const nuovo = (f) => readFileSync(join(ROOT, 'src', 'main', f), 'utf8');

// I gettoni dell'albero sintattico: spazi e commenti non ci sono, le regex e i template restano interi.
function gettoni(node, sf, nome) {
  const out = [];
  (function giu(n) {
    if (n.kind >= ts.SyntaxKind.FirstJSDocNode && n.kind <= ts.SyntaxKind.LastJSDocNode) return;
    const figli = n.getChildren(sf);
    if (figli.length) { for (const c of figli) giu(c); return; }
    let t = n.getText(sf);
    if (ts.isStringLiteral(n) && ts.isCallExpression(n.parent) && n.parent.expression.getText(sf) === 'require' && /^\./.test(n.text)) {
      t = `'@${join(nome === 'vecchio' ? 'src/main' : join('src/main', nome, '..'), n.text)}'`;
    }
    if (t) out.push(t);
  })(node);
  const s = out.join(' ');
  return nome.startsWith('tabs/') ? s.replace(/__dirname , '\.\.' , '\.\.'/g, "__dirname , '..'") : s;
}

const daRequire = (init) => !!init && ((ts.isCallExpression(init) && init.expression.getText() === 'require')
  || /^globalThis\.SN_/.test(init.getText()));

function dichiarazioni(testo, nome) {
  const sf = ts.createSourceFile(nome, testo, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const out = [];
  for (const s of sf.statements) {
    if (ts.isFunctionDeclaration(s)) out.push([`function ${s.name.text}`, gettoni(s, sf, nome)]);
    else if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        if (daRequire(d.initializer)) continue;
        out.push([`variabile ${d.name.getText(sf)}`, `${s.declarationList.flags & 3} ${gettoni(d, sf, nome)}`]);
      }
    } else if (ts.isClassDeclaration(s) && CLASSI.has(s.name.text)) {
      expect(s.heritageClauses, `${nome}: ${s.name.text} estende qualcosa`).toBeUndefined();
      for (const m of s.members) {
        if (ts.isConstructorDeclaration(m) && s.name.text !== 'TabManager') { out.push([`costruttore in ${s.name.text}`, '']); continue; }
        const tipo = ts.isGetAccessor(m) ? 'get ' : ts.isSetAccessor(m) ? 'set ' : ts.isPropertyDeclaration(m) ? 'campo ' : '';
        const stat = m.modifiers?.some((x) => x.kind === ts.SyntaxKind.StaticKeyword) ? 'static ' : '';
        out.push([`metodo ${stat}${tipo}${ts.isConstructorDeclaration(m) ? 'constructor' : m.name.getText(sf)}`, gettoni(m, sf, nome)]);
      }
    } else if (ts.isExpressionStatement(s) && /^require \( '[^']+' \) ;$/.test(gettoni(s, sf, nome))) continue;
    else if (!ts.isEmptyStatement(s)) { const g = gettoni(s, sf, nome); out.push([`istruzione ${g}`, g]); }
  }
  return out;
}

test('ogni dichiarazione di primo livello e ogni metodo di TabManager è rimasto, con lo stesso corpo, in un posto solo', () => {
  const prima = new Map();
  for (const [k, v] of dichiarazioni(VECCHIO, 'vecchio')) {
    expect(prima.has(k), `doppio già nel vecchio: ${k}`).toBe(false);
    prima.set(k, v);
  }
  const dopo = new Map();
  for (const f of FILE) for (const [k, v] of dichiarazioni(nuovo(f), f)) {
    if (!dopo.has(k)) dopo.set(k, []);
    dopo.get(k).push({ f, v });
  }
  const mancano = [...prima.keys()].filter((k) => !dopo.has(k));
  const cambiati = [...prima].filter(([k, v]) => dopo.has(k) && !dopo.get(k).some((x) => x.v === v)).map(([k]) => k);
  // Una costante pura importata due volte va bene; uno stato copiato in due moduli sarebbero due stati.
  const doppi = [...dopo].filter(([k, l]) => l.length > 1 && !/^variabile \{ ospiteDelloZoom, ospiteDelSito \}$/.test(k))
    .map(([k, l]) => `${k} in ${l.map((x) => x.f).join(', ')}`);
  const aggiunti = [...dopo.keys()].filter((k) => !prima.has(k)
    && !/^function aggancia$|^istruzione aggancia \( TabManager ,|^istruzione module \. exports = \{/.test(k)
    && !/^costruttore in /.test(k));
  const costruttori = [...dopo.keys()].filter((k) => /^costruttore in /.test(k));
  expect({ mancano, cambiati, doppi, aggiunti, costruttori }).toEqual({ mancano: [], cambiati: [], doppi: [], aggiunti: [], costruttori: [] });
  expect([...dopo.keys()].filter((k) => k.startsWith('metodo ')).length).toBe([...prima.keys()].filter((k) => k.startsWith('metodo ')).length);
});

test('nessun modulo usa un nome che non dichiara né importa, e ogni nome importato fra i moduli esiste', () => {
  const dir = mkdtempSync(join(cartellaTemporanea(), 'tabs-vecchio-'));
  try {
    writeFileSync(join(dir, 'tabs.js'), VECCHIO);
    const liberi = (files) => {
      const prog = ts.createProgram(files, { allowJs: true, checkJs: true, noEmit: true, noResolve: true, types: [], lib: ['lib.es2022.d.ts'] });
      const out = [];
      for (const f of files) for (const d of prog.getSemanticDiagnostics(prog.getSourceFile(f))) {
        if ([2304, 2552, 2662, 2663, 2580, 2582, 2584, 2591].includes(d.code)) out.push([f, d.file.text.slice(d.start, d.start + d.length)]);
      }
      return out;
    };
    const giaLiberi = new Set(liberi([join(dir, 'tabs.js')]).map(([, n]) => n));
    const nuoviLiberi = liberi(FILE.map((f) => join(ROOT, 'src', 'main', f))).filter(([, n]) => !giaLiberi.has(n))
      .map(([f, n]) => `${f.split(/[\\/]src[\\/]main[\\/]/)[1]}: ${n}`);
    expect(nuoviLiberi).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }

  const esporta = (f) => {
    const m = nuovo(f).match(/^module\.exports = \{([^}]*)\};?$/m);
    return new Set(m ? m[1].split(',').map((x) => x.trim().split(':')[0].trim()).filter(Boolean) : []);
  };
  const assenti = [];
  for (const f of FILE) {
    const dentro = f.startsWith('tabs/') ? '' : 'tabs/';
    for (const m of nuovo(f).matchAll(/const \{([^}]*)\} = require\('\.\/([^']+)'\)/g)) {
      const bersaglio = `${dentro}${m[2]}.js`.replace(/^tabs\/tabs\//, 'tabs/');
      if (!FILE.includes(bersaglio)) continue;
      const fuori = esporta(bersaglio);
      for (const n of m[1].split(',').map((x) => x.trim().split(':')[0].trim()).filter(Boolean)) if (!fuori.has(n)) assenti.push(`${f} ← ${bersaglio}: ${n}`);
    }
  }
  expect(assenti).toEqual([]);
});

test('ogni file delle schede sta sotto le 1.000 righe', () => {
  const lunghi = FILE.map((f) => [f, nuovo(f).split('\n').length]).filter(([, n]) => n > 1000);
  expect(lunghi).toEqual([]);
});
