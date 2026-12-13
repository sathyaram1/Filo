// Quello che un file di prova stampa a schermo: i titoli dei casi in ogni forma e i messaggi dei controlli.
// Un lettore solo per la sentinella delle frasi (tests/helpers/formule-vietate.mjs) e per la pulizia delle prove
// del giro (prove-tolte.mjs): due copie divergono alla prima forma nuova. PURO.

// `r.test(…)` di una regex non è un titolo: il punto davanti lo esclude, salvo i sotto-test di node (`t.test`).
const CHIAMATA = /(?<![\w$.])((?:test|it|describe|suite)(?:\.\w+)*|t\.test|assert(?:\.\w+)?|expect(?:\.soft)?|\w*Error)\s*\(/g;
const MESSAGGIO = {
  assert: 1, 'assert.ok': 1, 'assert.fail': 0, expect: 1, 'expect.soft': 1,
  ...Object.fromEntries(['equal', 'notEqual', 'strictEqual', 'notStrictEqual', 'deepEqual', 'notDeepEqual',
    'deepStrictEqual', 'notDeepStrictEqual', 'match', 'doesNotMatch'].map((m) => [`assert.${m}`, 2])),
};
const OLTRE_TRE = new Set(['assert.throws', 'assert.rejects', 'assert.doesNotThrow', 'assert.doesNotReject']);
const REGEX_DOPO = /[(,=:[!&|?{};+]\s*$|^\s*$/;

/**
 * [{ riga, testo, titolo }]: riga da 1, `titolo` vero per i titoli dei casi, falso per i messaggi. Un nome al posto
 * del testo (una costante, la variabile di un ciclo su un elenco) dà una voce per ogni testo che può valere (#794.6).
 */
export function stampatiDelSorgente(sorgente) {
  const t = String(sorgente || '').replace(/\r/g, '');
  const stampati = [];
  let legami = null;
  for (const m of t.matchAll(CHIAMATA)) {
    const nome = m[1];
    const args = argomenti(t, m.index + m[0].length);
    const titolo = /^(?:t\.)?(?:test|it|describe|suite)\b/.test(nome);
    let scelti = [];
    if (titolo) scelti = [args[0]];
    else if (nome in MESSAGGIO) scelti = [args[MESSAGGIO[nome]]];
    else if (OLTRE_TRE.has(nome)) scelti = args.slice(1);
    else if (/Error$/.test(nome)) scelti = [args[0]];
    for (const a of scelti) {
      if (!a) continue;
      const arg = t.slice(a[0], a[1]);
      const inizio = a[0] + Math.max(0, arg.search(/\S/));
      const riga = t.slice(0, inizio).split('\n').length;
      const lett = letterale(arg);
      const usati = nomiUsati(arg);
      legami = legami || (usati.length || /[A-Za-z_$][\w$]*\s*\(\s*\)/.test(arg) ? legamiDelSorgente(t) : null);
      const valori = (nome, chiave) => valoriDi(t, legami, nome, chiave, inizio, 0);
      // Un titolo composto si legge intero, col valore al suo posto: «r1 ${X}» non diventa un caso di X da solo (#3161).
      const composti = legami ? componi(arg, valori) : null;
      if (composti) { for (const testo of composti) stampati.push({ riga, testo, titolo }); continue; }
      if (lett != null) stampati.push({ riga, testo: lett, titolo });
      for (const u of usati) for (const testo of valori(u.nome, u.chiave)) stampati.push({ riga, testo, titolo });
    }
  }
  return stampati;
}

const RISERVATE = new Set(['true', 'false', 'null', 'undefined', 'await', 'async', 'new', 'typeof', 'void', 'this',
  'function', 'return', 'of', 'in', 'instanceof', 'const', 'let', 'var', 'yield', 'delete', 'import', 'super']);
const NOME = /[A-Za-z_$][\w$]*/y;
const PROFONDITA = 4;

// I nomi letti in un'espressione, fuori dalle stringhe e dentro i `${}`: [{ nome, chiave }], `chiave` per `c.titolo`.
// Non le chiamate, le chiavi di un oggetto, i parametri di una freccia.
function nomiUsati(s) {
  const nomi = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\'' || c === '"') { i = fineStringa(s, i); continue; }
    if (c === '`') {
      const fine = fineStringa(s, i);
      for (const e of espressioniDelModello(s.slice(i, fine + 1))) nomi.push(...nomiUsati(e));
      i = fine;
      continue;
    }
    if (c === '/' && s[i + 1] === '/') { const f = s.indexOf('\n', i); if (f < 0) break; i = f; continue; }
    if (c === '/' && s[i + 1] === '*') { const f = s.indexOf('*/', i); if (f < 0) break; i = f + 1; continue; }
    if (c === '/' && REGEX_DOPO.test(s.slice(Math.max(0, i - 40), i))) { i = fineRegex(s, i); continue; }
    if (!/[A-Za-z_$]/.test(c) || (i > 0 && /[\w$.]/.test(s[i - 1]))) continue;
    NOME.lastIndex = i;
    const nome = NOME.exec(s)[0];
    let fine = i + nome.length;
    const membro = /^\s*\??\.\s*([A-Za-z_$][\w$]*)/.exec(s.slice(fine));
    const dopo = s.slice(fine + (membro ? membro[0].length : 0));
    if (!RISERVATE.has(nome) && !/^\s*(?:\(|=>|:(?!:))/.test(dopo)) nomi.push({ nome, chiave: membro ? membro[1] : '' });
    if (membro) fine += membro[0].length;
    i = fine - 1;
  }
  return nomi;
}

// Le espressioni dentro i `${…}` di un modello tra apici inversi.
function espressioniDelModello(m) {
  const out = [];
  for (let j = 1; j < m.length - 1; j++) {
    if (m[j] === '\\') { j++; continue; }
    if (m[j] !== '$' || m[j + 1] !== '{') continue;
    let prof = 1;
    let k = j + 2;
    for (; k < m.length && prof; k++) {
      if (m[k] === '{') prof++;
      else if (m[k] === '}') prof--;
      else if (m[k] === '\'' || m[k] === '"' || m[k] === '`') k = fineStringa(m, k);
    }
    out.push(m.slice(j + 2, k - 1));
    j = k - 1;
  }
  return out;
}

// Dove un nome prende valore: `const X = …`, `for (const x of …)`, `….forEach((x) => …)` e simili, anche con la
// destrutturazione. [{ nome, chiave, pos, espr: [inizio, fine] }].
function legamiDelSorgente(t) {
  const legami = [];
  const SCHEMA = String.raw`([A-Za-z_$][\w$]*|\{[^}]*\}|\[[^\]]*\])`;
  for (const m of t.matchAll(new RegExp(String.raw`\b(?:const|let|var)\s+${SCHEMA}\s*=(?![=>])\s*`, 'g'))) {
    const da = m.index + m[0].length;
    aggiungi(legami, m[1], m.index, [da, fineEspressione(t, da)]);
  }
  for (const m of t.matchAll(new RegExp(String.raw`\bfor\s*\(\s*(?:const|let|var)\s+${SCHEMA}\s+of\s+`, 'g'))) {
    const da = m.index + m[0].length;
    aggiungi(legami, m[1], m.index, [da, fineEspressione(t, da)]);
  }
  const CICLO = /\.(?:forEach|map|flatMap|filter|find|some|every)\(\s*(?:async\s+)?(?:\(([^)]*)\)|([A-Za-z_$][\w$]*))\s*=>/g;
  for (const m of t.matchAll(CICLO)) {
    const primo = primoParametro(m[1] != null ? m[1] : m[2]);
    const espr = espressioneDavanti(t, m.index);
    if (primo && espr) aggiungi(legami, primo, m.index, espr);
  }
  // Un nome assegnato dopo la dichiarazione (`let t; t = …`), e una funzione dichiarata, che vale il suo corpo.
  for (const m of t.matchAll(/(?:^|[;{}])[ \t]*([A-Za-z_$][\w$]*)\s*=(?![=>])\s*/gm)) {
    const da = m.index + m[0].length;
    if (!RISERVATE.has(m[1])) legami.push({ nome: m[1], chiave: '', pos: m.index, espr: [da, fineEspressione(t, da)] });
  }
  for (const m of t.matchAll(/\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/g)) {
    const graffa = t.indexOf('{', m.index + m[0].length);
    if (graffa > 0) legami.push({ nome: m[1], chiave: '', pos: m.index, espr: [graffa, fineEspressione(t, graffa + 1)] });
  }
  legami.push(...parametriDelleFunzioni(t));
  return legami;
}

// Il parametro di una funzione d'aiuto vale quello che le passano le sue chiamate: `function prova(nome) { test(nome…`
// chiamata con `prova('…')` (#3161).
function parametriDelleFunzioni(t) {
  const out = [];
  const DEF = /\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(|\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\s*\*?\s*[A-Za-z_$]*\s*)?\((?=[^()]*\)\s*(?:=>|\{))/g;
  for (const m of t.matchAll(DEF)) {
    const nome = m[1] || m[2];
    const params = argomenti(t, m.index + m[0].length).map(([a, b]) => t.slice(a, b).split('=')[0].trim().replace(/^\.\.\./, ''));
    if (!params.some((p) => /^[A-Za-z_$][\w$]*$/.test(p))) continue;
    const chiamate = [...t.matchAll(new RegExp(String.raw`(?<![\w$.])${nome.replace(/\$/g, '\\$')}\s*\(`, 'g'))]
      .filter((c) => c.index !== m.index + m[0].lastIndexOf(nome) && !(m[1] && c.index >= m.index && c.index < m.index + m[0].length))
      .map((c) => argomenti(t, c.index + c[0].length));
    params.forEach((p, k) => {
      const esprs = chiamate.map((a) => a[k]).filter(Boolean);
      if (/^[A-Za-z_$][\w$]*$/.test(p) && esprs.length) out.push({ nome: p, chiave: '', pos: m.index, esprs });
    });
  }
  return out;
}

function aggiungi(legami, schema, pos, espr) {
  const s = schema.trim();
  if (s.startsWith('{')) {
    for (const p of s.slice(1, -1).split(',')) {
      const [k, v] = p.split(':').map((x) => x.split('=')[0].trim().replace(/^\.\.\./, ''));
      if (/^[A-Za-z_$][\w$]*$/.test(v || k)) legami.push({ nome: v || k, chiave: k, pos, espr });
    }
  } else if (s.startsWith('[')) {
    for (const p of s.slice(1, -1).split(',')) {
      const n = p.split('=')[0].trim().replace(/^\.\.\./, '');
      if (/^[A-Za-z_$][\w$]*$/.test(n)) legami.push({ nome: n, chiave: '', pos, espr });
    }
  } else legami.push({ nome: s, chiave: '', pos, espr });
}

function primoParametro(p) {
  let prof = 0;
  for (let i = 0; i < p.length; i++) {
    if ('([{'.includes(p[i])) prof++;
    else if (')]}'.includes(p[i])) prof--;
    else if (p[i] === ',' && !prof) return p.slice(0, i).trim();
  }
  return p.trim();
}

// La fine di un'espressione che comincia in `da`: al primo `;`, `,`, a capo o chiusura del primo livello.
function fineEspressione(t, da) {
  let prof = 0;
  for (let i = da; i < t.length; i++) {
    const c = t[i];
    if (c === '\'' || c === '"' || c === '`') { i = fineStringa(t, i); continue; }
    if (c === '/' && (t[i + 1] === '/' || t[i + 1] === '*')) return i;
    if (c === '/' && REGEX_DOPO.test(t.slice(Math.max(da, i - 40), i))) { i = fineRegex(t, i); continue; }
    if ('([{'.includes(c)) prof++;
    else if (')]}'.includes(c)) { if (!prof) return i; prof--; } else if (!prof && (c === ';' || c === ',' || c === '\n')) return i;
  }
  return t.length;
}

// L'espressione su cui si chiama `.forEach` in `punto`: un elenco, una chiamata o un nome. [inizio, fine] o null.
function espressioneDavanti(t, punto) {
  let j = punto - 1;
  while (j >= 0 && /\s/.test(t[j])) j--;
  if (t[j] === ']' || t[j] === ')') {
    const apre = t[j] === ']' ? '[' : '(';
    let prof = 0;
    for (let k = j; k >= 0; k--) {
      if (t[k] === t[j]) prof++;
      else if (t[k] === apre && !--prof) return [k, j + 1];
    }
    return null;
  }
  const m = /[A-Za-z_$][\w$.]*$/.exec(t.slice(Math.max(0, j - 200), j + 1));
  return m ? [j + 1 - m[0].length, j + 1] : null;
}

// I testi che il nome `nome` può valere in `pos`: quelli del legame più vicino prima (o del primo, se non ce n'è).
// Ogni legame si legge una volta per argomento (`visti`), così un elenco fatto di elenchi non esplode.
function valoriDi(t, legami, nome, chiave, pos, prof, out = new Set(), visti = new Set()) {
  if (prof > PROFONDITA) return [...out];
  const tutti = legami.filter((l) => l.nome === nome);
  if (!tutti.length) return [...out];
  const prima = tutti.filter((l) => l.pos < pos);
  const l = prima.length ? prima[prima.length - 1] : tutti[0];
  const k = l.chiave || chiave;
  const segno = `${l.pos}:${l.nome}:${k}`;
  if (visti.has(segno)) return [...out];
  visti.add(segno);
  for (const e of l.esprs || [l.espr]) stringheDi(t, legami, e, k, prof + 1, out, visti);
  return [...out];
}

// Le stringhe di un'espressione, in `out`: tutte, o con `chiave` solo i valori di quella chiave negli oggetti.
function stringheDi(t, legami, [da, a], chiave, prof, out, visti) {
  const s = t.slice(da, a);
  if (chiave) {
    const re = new RegExp(String.raw`(?:^|[^\w$.])['"]?${chiave.replace(/\$/g, '\\$')}['"]?\s*:\s*`, 'g');
    for (const m of s.matchAll(re)) {
      const i = m.index + m[0].length;
      if (s[i] === '\'' || s[i] === '"' || s[i] === '`') out.add(s.slice(i + 1, fineStringa(s, i)));
    }
  } else {
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '\'' || c === '"' || c === '`') { const f = fineStringa(s, i); out.add(s.slice(i + 1, f)); i = f; continue; }
      if (c === '/' && REGEX_DOPO.test(s.slice(Math.max(0, i - 40), i))) i = fineRegex(s, i);
    }
  }
  // I nomi dentro l'espressione (un elenco fatto di costanti, la costante su cui gira il ciclo) si seguono.
  for (const u of nomiUsati(s)) valoriDi(t, legami, u.nome, chiave || u.chiave, da, prof, out, visti);
}

/** I titoli dei casi di una prova, come stanno nel sorgente (anche gruppi, segnati, saltati, composti). */
export function titoliDeiCasi(sorgente) {
  return stampatiDelSorgente(sorgente).filter((s) => s.titolo).map((s) => s.testo);
}

// Il testo fisso di un argomento: le stringhe del primo livello, unite dove le lega un `+`, separate da uno spazio
// dove in mezzo c'è altro (una variabile si stampa lo stesso, e il testo intorno conta). Null se non ce n'è.
function letterale(arg) {
  const pezzi = [];
  let prof = 0;
  let inMezzo = '';
  for (let i = 0; i < arg.length; i++) {
    const c = arg[i];
    if (c === '\'' || c === '"' || c === '`') {
      const fine = fineStringa(arg, i);
      if (!prof) {
        const dentro = arg.slice(i + 1, fine);
        if (pezzi.length) pezzi.push(/^[\s+]*$/.test(inMezzo) ? dentro : ` ${dentro}`);
        else pezzi.push(dentro);
        inMezzo = '';
      }
      i = fine;
      continue;
    }
    if (c === '/' && arg[i + 1] !== '/' && arg[i + 1] !== '*' && REGEX_DOPO.test(arg.slice(Math.max(0, i - 40), i))) {
      i = fineRegex(arg, i);
      inMezzo += 'x';
      continue;
    }
    if ('([{'.includes(c)) prof++;
    else if (')]}'.includes(c)) prof--;
    inMezzo += c;
  }
  return pezzi.length ? pezzi.join('') : null;
}

const RIF = /^([A-Za-z_$][\w$]*)(?:\s*\??\.\s*([A-Za-z_$][\w$]*))?(\s*\(\s*\))?$/;
const TETTO_COMPOSTI = 64;

// I testi di un argomento fatto solo di stringhe, modelli e nomi legati da `+`, coi valori dei nomi al loro posto
// (una chiamata senza argomenti vale le stringhe della funzione). Null per ogni altra forma, o oltre il tetto.
function componi(arg, valori) {
  const parti = [];
  let i = 0;
  while (i < arg.length) {
    const c = arg[i];
    if (/[\s+]/.test(c)) { i++; continue; }
    if (c === '\'' || c === '"') { const f = fineStringa(arg, i); parti.push([arg.slice(i + 1, f)]); i = f + 1; continue; }
    if (c === '`') {
      const f = fineStringa(arg, i);
      const m = arg.slice(i, f + 1);
      let resto = m.slice(1, -1);
      for (const e of espressioniDelModello(m)) {
        const at = resto.indexOf(`\${${e}}`);
        parti.push([resto.slice(0, at)]);
        const r = RIF.exec(e.trim());
        parti.push(r ? rif(r, valori) : [`\${${e}}`]);
        resto = resto.slice(at + e.length + 3);
      }
      parti.push([resto]);
      i = f + 1;
      continue;
    }
    const m = /^[A-Za-z_$][\w$]*(?:\s*\??\.\s*[A-Za-z_$][\w$]*)?(?:\s*\(\s*\))?/.exec(arg.slice(i));
    if (!m) return null;
    parti.push(rif(RIF.exec(m[0]), valori));
    i += m[0].length;
  }
  let out = [''];
  for (const p of parti) {
    out = out.flatMap((a) => p.map((b) => a + b));
    if (out.length > TETTO_COMPOSTI) return null;
  }
  return out;
}

function rif(r, valori) {
  const v = valori(r[1], r[3] ? '' : r[2] || '');
  return v.length ? v : [''];
}

// Gli argomenti di primo livello di una chiamata aperta in `da`: [[inizio, fine], …].
function argomenti(t, da) {
  const args = [];
  let inizio = da;
  let prof = 0;
  for (let i = da; i < t.length; i++) {
    const c = t[i];
    if (c === '\'' || c === '"' || c === '`') { i = fineStringa(t, i); continue; }
    if (c === '/' && t[i + 1] === '/') { i = t.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && t[i + 1] === '*') { i = t.indexOf('*/', i); if (i < 0) break; i++; continue; }
    if (c === '/' && REGEX_DOPO.test(t.slice(Math.max(da, i - 40), i))) { i = fineRegex(t, i); continue; }
    if ('([{'.includes(c)) prof++;
    else if (')]}'.includes(c)) {
      if (prof === 0) { if (t.slice(inizio, i).trim()) args.push([inizio, i]); break; }
      prof--;
    } else if (c === ',' && prof === 0) { args.push([inizio, i]); inizio = i + 1; }
  }
  return args;
}

function fineStringa(t, i) {
  const q = t[i];
  for (let j = i + 1; j < t.length; j++) {
    if (t[j] === '\\') { j++; continue; }
    if (q === '`' && t[j] === '$' && t[j + 1] === '{') {
      let prof = 1;
      for (j += 2; j < t.length && prof; j++) {
        if (t[j] === '{') prof++;
        else if (t[j] === '}') prof--;
        else if (t[j] === '\'' || t[j] === '"' || t[j] === '`') j = fineStringa(t, j);
      }
      j--;
      continue;
    }
    if (t[j] === q) return j;
    if (q !== '`' && t[j] === '\n') return j;
  }
  return t.length;
}

function fineRegex(t, i) {
  let classe = false;
  for (let j = i + 1; j < t.length; j++) {
    if (t[j] === '\\') { j++; continue; }
    if (t[j] === '[') classe = true;
    else if (t[j] === ']') classe = false;
    else if (t[j] === '/' && !classe) return j;
    else if (t[j] === '\n') return j;
  }
  return t.length;
}
