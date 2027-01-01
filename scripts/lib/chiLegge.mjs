// Chi legge una costante, una tabella o un testo scritto fuori dalle funzioni (#2502): la mappa prova → file registra solo
// funzioni, e un cambio lì arriva alle prove attraverso le funzioni che usano quel nome, nel suo file e negli altri.
// Il codice lo legge il parser vero: regole scritte a mano perdevano un testo a margine o un elenco su una riga.

import { typescript } from './solo-commenti.mjs';

const JS = /\.[cm]?js$/;
const GLOBALI = new Set(['global', 'globalThis', 'window', 'self', 'root']);
const CONTENITORI = new Set(['Set', 'Map', 'WeakSet', 'WeakMap']);
const scappa = (s) => s.replace(/[.$]/g, '\\$&');

/** I nomi che un testo scrive come codice (`.soglia`, `'soglia'`, `soglia:`), non come parole di una frase. PURA. */
export function nomiNominati(testo) {
  const out = new Set();
  for (const m of String(testo || '').matchAll(/[.'"`]([\w$]+)|(?<![\w$])([\w$]+)(?=\s*:)/g)) out.add(m[1] || m[2]);
  return out;
}

/** Un file letto una volta: le sue dichiarazioni di modulo, cosa offre agli altri, e dove compare ogni nome. */
function leggiFile(testo, nomeFile, ts) {
  const K = ts.SyntaxKind;
  const sf = ts.createSourceFile(nomeFile, testo, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const riga = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const righeDi = (n) => ({ da: riga(n.getStart(sf)), a: riga(Math.max(n.getStart(sf), n.end - 1)) });
  const nudo = (n) => {
    let e = n;
    while (e && (ts.isParenthesizedExpression(e) || ts.isVoidExpression(e) || ts.isPrefixUnaryExpression(e) || ts.isAwaitExpression(e))) e = e.expression || e.operand;
    return e;
  };
  const assegna = (n) => ts.isBinaryExpression(n) && n.operatorToken.kind === K.EqualsToken;
  const chiaveDi = (p) => (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name) || ts.isNumericLiteral(p.name)) ? p.name.text : null);
  const nomiDelVincolo = (n) => (ts.isIdentifier(n) ? [n.text] : n.elements.flatMap((e) => (e.name ? nomiDelVincolo(e.name) : [])));

  /** La tabella o l'elenco scritti in un valore, tolto ciò che li avvolge; null se è un'espressione qualunque. */
  const letterale = (n) => {
    for (let e = nudo(n); e;) {
      if (ts.isObjectLiteralExpression(e) || ts.isArrayLiteralExpression(e)) return e;
      if (assegna(e)) e = nudo(e.right);
      else if (ts.isCallExpression(e) && /^Object\.(?:freeze|seal)$/.test(e.expression.getText(sf))) e = nudo(e.arguments[0]);
      else if (ts.isNewExpression(e) && CONTENITORI.has(e.expression.getText(sf))) e = nudo(e.arguments?.[0]);
      else return null;
    }
    return null;
  };

  const dichiarazioni = [];
  // Il testo che dichiara ogni nome: se adesso è lo stesso, la riga è cambiata per un altro nome che sta con lui.
  const testi = new Map();
  const ricorda = (nome, testo) => testi.set(nome, `${testi.get(nome) || ''}${testo}\n`);
  const dichiara = (nomi, nodo, valore) => {
    if (!ts.isVariableStatement(nodo) && !ts.isVariableDeclaration(nodo)) for (const n of nomi) ricorda(n, nodo.getText(sf));
    const t = letterale(valore);
    const elenco = Boolean(t) && ts.isArrayLiteralExpression(t);
    const voci = t && (elenco ? t.elements : t.properties).map((v) => ({ ...righeDi(v), chiave: elenco ? null : chiaveDi(v), testo: v.getText(sf) }));
    for (const v of voci || []) if (v.chiave !== null) for (const n of nomi) ricorda(`${n}.${v.chiave}`, v.testo);
    dichiarazioni.push({ ...righeDi(nodo), pos: nodo.getStart(sf), end: nodo.end, nomi, voci, elenco, apre: t ? riga(t.getStart(sf)) : 0 });
  };
  const esporta = new Map();
  const offre = (interno, esterno) => { if (!esporta.has(interno)) esporta.set(interno, new Set()); esporta.get(interno).add(esterno); };

  // Le istruzioni del modulo, anche dentro l'IIFE che lo avvolge o la funzione che è il modulo intero.
  const istruzioni = [];
  const delModulo = new Set();
  const scendi = (elenco) => {
    for (const s of elenco) {
      istruzioni.push(s);
      if (ts.isBlock(s)) scendi(s.statements);
      else if (ts.isIfStatement(s)) scendi([s.thenStatement, s.elseStatement].filter(Boolean));
      else if (ts.isTryStatement(s)) scendi([s.tryBlock, ...(s.catchClause ? [s.catchClause.block] : [])]);
      else if (ts.isExpressionStatement(s)) {
        let e = nudo(s.expression);
        while (e && assegna(e)) e = nudo(e.right);
        if (e && ts.isCallExpression(e)) e = nudo(e.expression);
        if (e && ts.isPropertyAccessExpression(e)) e = nudo(e.expression);
        if (e && (ts.isFunctionExpression(e) || ts.isArrowFunction(e)) && ts.isBlock(e.body)) { delModulo.add(e); scendi(e.body.statements); }
      }
    }
  };
  scendi(sf.statements);

  const valori = new Map();
  for (const s of istruzioni) {
    const esportata = (s.modifiers || []).some((m) => m.kind === K.ExportKeyword);
    const nomi = [];
    if (ts.isVariableStatement(s)) {
      const tutte = s.declarationList.declarations;
      for (const d of tutte) {
        const suoi = nomiDelVincolo(d.name);
        nomi.push(...suoi);
        for (const e of ts.isIdentifier(d.name) ? [d] : d.name.elements) {
          for (const n of e.name ? nomiDelVincolo(e.name) : []) ricorda(n, e === d ? d.getText(sf) : `${e.getText(sf)} = ${d.initializer?.getText(sf)}`);
        }
        dichiara(suoi, tutte.length === 1 ? s : d, d.initializer);
        if (ts.isIdentifier(d.name) && d.initializer) valori.set(d.name.text, d.initializer);
      }
    } else if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) {
      nomi.push(s.name.text);
      dichiara(nomi, s, null);
    } else if (ts.isExportDeclaration(s) && s.exportClause?.elements) {
      for (const e of s.exportClause.elements) offre((e.propertyName || e.name).text, e.name.text);
    }
    if (esportata) for (const n of nomi) offre(n, n);
  }
  /** Una cosa offerta col nome `k`: un nome del modulo, o un valore scritto lì, che è una dichiarazione anche lui. */
  const offreValore = (k, valore, nodo) => {
    const v = nudo(valore);
    if (v && ts.isIdentifier(v)) offre(v.text, k); else { offre(k, k); dichiara([k], nodo, valore); }
  };
  const offreTabella = (valore) => {
    const v = nudo(valore);
    const t = letterale(v && ts.isIdentifier(v) ? valori.get(v.text) : valore);
    for (const p of t && ts.isObjectLiteralExpression(t) ? t.properties : []) {
      const k = chiaveDi(p);
      if (k && ts.isShorthandPropertyAssignment(p)) offre(k, k); else if (k) offreValore(k, p.initializer, p);
    }
  };
  const globali = new Set();
  const ilModulo = (n) => {
    if (/^(?:module\.)?exports$/.test(n.getText(sf))) return true;
    if (!ts.isPropertyAccessExpression(n) || !GLOBALI.has(n.expression.getText(sf)) || !/^SN_\w+$/.test(n.name.text)) return false;
    globali.add(n.name.text);
    return true;
  };
  for (const s of istruzioni) {
    const valore = nudo(ts.isExpressionStatement(s) ? s.expression : ts.isVariableStatement(s) ? s.declarationList.declarations[0].initializer : null);
    for (let e = valore; e && assegna(e); e = nudo(e.right)) {
      if (ilModulo(e.left)) offreTabella(e.right);
      else if (ts.isPropertyAccessExpression(e.left) && ilModulo(e.left.expression)) offreValore(e.left.name.text, e.right, s);
    }
    if (valore && ts.isCallExpression(valore) && valore.expression.getText(sf) === 'Object.assign' && valore.arguments[0] && ilModulo(valore.arguments[0])) valore.arguments.slice(1).forEach(offreTabella);
  }

  let nodi = null;
  const compare = (n) => {
    if (!nodi) {
      nodi = new Map();
      const giro = (x) => { if (ts.isIdentifier(x)) { if (!nodi.has(x.text)) nodi.set(x.text, []); nodi.get(x.text).push(x); } ts.forEachChild(x, giro); };
      giro(sf);
    }
    return nodi.get(n) || [];
  };

  /**
   * Cosa cambia la riga `r` (con `.5`: una riga aggiunta fra due) fuori dalle funzioni, per ogni dichiarazione che la
   * contiene: i nomi, e di una tabella le chiavi delle voci toccate; `voce`: il resto della tabella è rimasto com'era.
   */
  const cambiaQui = (r) => {
    const [p, q] = [Math.floor(r), Math.ceil(r)];
    const out = [];
    for (const { da, a, nomi, voci, elenco, apre } of dichiarazioni) {
      if (da > p || a < q) continue;
      const toccate = (voci || []).filter((v) => v.da <= p && v.a >= q);
      if (!voci || (!toccate.length && p === q && p <= apre)) out.push({ nomi, chiavi: null, voce: false });
      // Fra le voci, una riga cambiata è un commento; una aggiunta è una voce nuova, che nessuno legge ancora per nome.
      else if (toccate.length || p !== q || p === a) {
        const tutta = elenco || (p === q && !toccate.length) || toccate.some((v) => v.chiave === null);
        out.push({ nomi, chiavi: tutta ? null : new Set(toccate.map((v) => v.chiave)), voce: true });
      }
    }
    return out;
  };

  const daVincolo = (n, chiavi) => {
    if (!chiavi) return { come: 'nome' };
    if (!ts.isObjectBindingPattern(n) || n.elements.some((e) => e.dotDotDotToken)) return { come: 'intera' };
    return n.elements.some((e) => chiavi.has((e.propertyName || e.name).text)) ? { come: 'chiave' } : null;
  };
  const PASSANO = new Set([K.BarBarToken, K.QuestionQuestionToken, K.AmpersandAmpersandToken]);
  const CONFRONTANO = new Set([K.EqualsEqualsToken, K.EqualsEqualsEqualsToken, K.ExclamationEqualsToken, K.ExclamationEqualsEqualsToken, K.InstanceOfKeyword]);
  /**
   * Come il nome `id` legge la cosa cambiata: `come` 'nome', o con `chiavi` 'chiave' se ne legge una e 'intera' se legge
   * tutta la tabella; `altro`: la mette in un altro nome, che si segue. Null se non la legge, o controlla solo che ci sia.
   * `daFuori`: vale come proprietà di un modulo (`X.nome`, `const { nome } = X`), non un nome uguale di quel file.
   */
  const legge = (id, chiavi, daFuori) => {
    let e = id;
    const p = id.parent;
    if (ts.isPropertyAccessExpression(p) && p.name === id) {
      if (!daFuori) return null;
      e = p;
    } else if ((ts.isBindingElement(p) || ts.isImportSpecifier(p)) && (p.propertyName || p.name) === id) {
      let su = p;
      while (ts.isBindingElement(su)) su = su.parent.parent;
      if (!daFuori || ts.isArrayBindingPattern(p.parent) || ts.isParameter(su)) return null;
      return ts.isIdentifier(p.name) ? { altro: p.name } : daVincolo(p.name, chiavi);
    } else if (daFuori || (p.name === id && !ts.isShorthandPropertyAssignment(p)) || ts.isExportSpecifier(p)) return null;
    if (!chiavi) return { come: 'nome' };
    let su = e.parent;
    for (; ; e = su, su = e.parent) {
      if (ts.isBinaryExpression(su) && su.operatorToken.kind === K.AmpersandAmpersandToken && su.left === e) return null;
      if (ts.isConditionalExpression(su) && su.condition === e) return null;
      if (!(ts.isParenthesizedExpression(su) || ts.isConditionalExpression(su)
        || (ts.isCallExpression(su) && su.expression === e && !su.arguments.length)
        || (ts.isArrowFunction(su) && su.body === e && !su.parameters.length && ts.isVariableDeclaration(su.parent))
        || (ts.isBinaryExpression(su) && PASSANO.has(su.operatorToken.kind)))) break;
    }
    const perChiave = (k) => (chiavi.has(k) ? { come: 'chiave' } : null);
    if (ts.isPropertyAccessExpression(su)) return perChiave(su.name.text);
    if (ts.isElementAccessExpression(su) && su.expression === e && ts.isStringLiteralLike(su.argumentExpression)) return perChiave(su.argumentExpression.text);
    if (ts.isVariableDeclaration(su)) return ts.isIdentifier(su.name) ? { altro: su.name } : daVincolo(su.name, chiavi);
    if (assegna(su) && su.right === e && ts.isIdentifier(su.left)) return { altro: su.left };
    const controlla = ts.isPrefixUnaryExpression(su) || ts.isTypeOfExpression(su) || ts.isIfStatement(su) || ts.isExpressionStatement(su)
      || (ts.isBinaryExpression(su) && CONFRONTANO.has(su.operatorToken.kind));
    return controlla ? null : { come: 'intera' };
  };

  return {
    testi,
    globali,
    esporta,
    compare,
    legge,
    cambiaQui,
    rigaDi: (n) => riga(n.getStart(sf)),
    dichiaratiIntorno: (n) => dichiarazioni.filter((d) => d.pos <= n.pos && n.end <= d.end).flatMap((d) => d.nomi),
    // La funzione fuori dalla quale il nome dichiarato lì è un altro nome; null se è del modulo.
    ambitoDi: (n) => { const f = ts.findAncestor(n.parent, ts.isFunctionLike); return f && !delModulo.has(f) ? f : null; },
  };
}

// I file letti restano per la stessa sorgente: un diff con venti file guarda ogni volta gli stessi moduli.
const lettiPerSorgente = new WeakMap();

/**
 * `lette`: le righe `[file, riga, largo]` che leggono, di file in file, i nomi dichiarati fuori dalle funzioni sulle righe
 * `righe` di `rel`: nel file stesso, e in quelli fra `file` che nominano il suo modulo (il percorso o il suo SN_…) e un
 * nome che lui offre. Un nome messo in un'altra costante si segue anche lì. `dentro(file, riga)`: la riga sta in una
 * funzione eseguita, e a quella basta lei. `largo`: lì si legge la tabella intera, non la voce cambiata, e chi esegue
 * quella riga può non provare quella voce. `chiavi`: quelle delle voci cambiate. `adesso(rel)`: il testo dopo il cambio,
 * per non seguire i nomi che in una riga cambiata sono rimasti com'erano. PURO, salvo `sorgente` e `adesso`.
 */
export function chiLegge({ rel, righe, file, sorgente, dentro, adesso = () => null }) {
  const ts = typescript();
  if (!lettiPerSorgente.has(sorgente)) lettiPerSorgente.set(sorgente, new Map());
  const letti = lettiPerSorgente.get(sorgente);
  const di = (f) => {
    if (!letti.has(f)) {
      const testo = sorgente(f);
      let albero = null;
      letti.set(f, testo == null ? null : { testo, get albero() { return (albero ||= leggiFile(testo, f, ts)); } });
    }
    return letti.get(f);
  };
  if (!ts || !JS.test(rel) || !di(rel)) return { lette: [], chiavi: [] };

  // Una volta per nome, non per riga: una tabella spostata altrove sono mille righe della stessa dichiarazione.
  const cambiate = new Map();
  let dopo;
  const comePrima = (n) => {
    // Uguali per intero, il testo di prima non c'era e `sorgente` ha dato quello di adesso: non dice cosa è rimasto.
    if (dopo === undefined) { const t = adesso(rel); dopo = t == null || t === di(rel).testo ? new Map() : leggiFile(t, rel, ts).testi; }
    return dopo.get(n) === di(rel).albero.testi.get(n);
  };
  for (const r of righe) {
    for (const { nomi, chiavi, voce } of dentro(rel, r) ? [] : di(rel).albero.cambiaQui(r)) {
      for (const n of nomi) {
        if (comePrima(n)) continue;
        const c = cambiate.get(n) || { chiavi: new Set(), voce: true };
        // Una tabella su una riga sola: contano le voci cambiate, non le vicine. Nessuna diversa: è cambiato altro, e valgono tutte.
        const diverse = [...(chiavi || [])].filter((k) => !comePrima(`${n}.${k}`));
        cambiate.set(n, { chiavi: chiavi && c.chiavi ? new Set([...c.chiavi, ...(diverse.length ? diverse : chiavi)]) : null, voce: voce && c.voce });
      }
    }
  }

  const out = new Map();
  const visti = new Set();
  const coda = [];
  const segui = (f, nome, { chiavi, voce, largo, ambito = null }) => {
    const dove = `${f} ${nome} ${ambito ? ambito.pos : ''}`;
    const k = `${dove} ${chiavi ? [...chiavi].sort().join() : '*'} ${voce} ${largo}`;
    if (visti.has(k) || visti.has(`${dove} * false false`)) return;
    visti.add(k);
    coda.push({ f, nome, chiavi, voce, largo, ambito });
  };
  const metti = (f, r, largo) => { const k = `${f}:${r}`; if (!out.has(k) || !largo) out.set(k, [f, r, largo]); };
  const cerca = (f, nome, { chiavi, voce, largo, ambito }, daFuori) => {
    const a = di(f).albero;
    for (const id of a.compare(nome)) {
      if (ambito && (id.pos < ambito.pos || id.end > ambito.end)) continue;
      const l = a.legge(id, chiavi, daFuori);
      if (!l) continue;
      const r = a.rigaDi(id);
      const qui = dentro(f, r);
      if (l.altro) {
        // Dentro una funzione, senza chiavi da distinguere, basta la funzione; altrimenti il nome si segue.
        if (qui && !chiavi) metti(f, r, largo || voce); else segui(f, l.altro.text, { chiavi, voce, largo, ambito: a.ambitoDi(l.altro) });
        continue;
      }
      const intera = voce && l.come !== 'chiave';
      metti(f, r, largo || intera);
      for (const n of qui ? [] : a.dichiaratiIntorno(id)) segui(f, n, { chiavi: null, voce: intera, largo: largo || intera });
    }
  };
  for (const [n, c] of cambiate) segui(rel, n, { ...c, largo: false });
  while (coda.length) {
    const c = coda.pop();
    cerca(c.f, c.nome, c, false);
    const { esporta, globali } = di(c.f).albero;
    const fuori = (!c.ambito && esporta.get(c.nome)) || [];
    const modulo = scappa(c.f.slice(c.f.lastIndexOf('/') + 1).replace(/\.\w+$/, ''));
    const chiamato = new RegExp([`/${modulo}(?:\\.[cm]?js)?['"]|['"]${modulo}\\.[cm]?js['"]`, ...[...globali].map((g) => `\\b${g}\\b`)].join('|'));
    for (const n of fuori) {
      for (const altro of file) {
        if (altro !== c.f && JS.test(altro) && di(altro)?.testo.includes(n) && chiamato.test(di(altro).testo)) cerca(altro, n, { ...c, ambito: null }, true);
      }
    }
  }
  return { lette: [...out.values()], chiavi: [...new Set([...cambiate.values()].flatMap((c) => [...(c.chiavi || [])]))] };
}
