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

/** [{ riga, testo, titolo }]: riga da 1, `titolo` vero per i titoli dei casi, falso per i messaggi. */
export function stampatiDelSorgente(sorgente) {
  const t = String(sorgente || '').replace(/\r/g, '');
  const stampati = [];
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
      const lett = a && letterale(t.slice(a[0], a[1]));
      const inizio = a && a[0] + t.slice(a[0], a[1]).search(/\S/);
      if (lett != null) stampati.push({ riga: t.slice(0, inizio).split('\n').length, testo: lett, titolo });
    }
  }
  return stampati;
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
