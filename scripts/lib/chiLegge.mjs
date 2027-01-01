// Chi legge una costante, una tabella o un'espressione regolare scritta fuori dalle funzioni (#2502): la mappa prova →
// file registra solo funzioni, e un cambio lì arriva alle prove attraverso le funzioni che usano quel nome, nel suo file
// e negli altri. PURO, salvo `sorgente`. Regole: tests/unit/mappaProve.test.mjs.

const DICHIARAZIONE = /^(\s*)(?:export\s+)?(?:const|let|var|class|(?:async\s+)?function\s*\*?)\s*([A-Za-z_$][\w$]*|\{[^}]*\}|\[[^\]]*\])/;
const CHIUSURA = /^\s*[\]})]/;
const COMMENTO = /^\s*(?:\/\/|\/?\*)/;
const APRE_TABELLA = /=\s*(?:Object\.freeze\(|new\s+(?:Set|Map)\()*[[{]\s*(?:\/\/.*)?$/;
const IN_GLOBALE ='(?:global|globalThis|window|self|root)\\.(SN_\\w+)\\s*=(?!=)';
const NOME = /[A-Za-z_$][\w$]*/g;
const scappa = (s) => s.replace(/[.$]/g, '\\$&');
const rientro = (l) => l.length - l.trimStart().length;

/** I nomi che un modulo offre agli altri: `module.exports = {…}`, `global.SN_X = {…}`, `exports.x`, `export …`. PURA. */
export function nomiEsportati(testo) {
  const t = String(testo || '');
  const out = new Set();
  for (const m of t.matchAll(/\bexport\s+(?:async\s+)?(?:const|let|var|class|function\s*\*?)\s*([A-Za-z_$][\w$]*)|\bexports\.([A-Za-z_$][\w$]*)\s*=/g)) out.add(m[1] || m[2]);
  for (const m of t.matchAll(new RegExp(`(?:\\bmodule\\.exports\\s*=|\\bexport\\b|${IN_GLOBALE})\\s*(?:Object\\.freeze\\()?\\{`, 'g'))) {
    let aperte = 1;
    let i = m.index + m[0].length;
    const da = i;
    for (; i < t.length && aperte; i += 1) { if (t[i] === '{') aperte += 1; else if (t[i] === '}') aperte -= 1; }
    for (const n of t.slice(da, i).match(NOME) || []) out.add(n);
  }
  return out;
}

/** Se un testo nomina la chiave come codice (`.soglia`, `'soglia'`, `soglia:`), non come parola di una frase. PURA. */
export function nominaChiave(testo, chiave) {
  const t = String(testo || '');
  return t.includes(chiave) && new RegExp(`[.'"\`]${scappa(chiave)}(?![\\w$])|(?<![\\w$])${scappa(chiave)}\\s*:`).test(t);
}

/** Un file a righe: cosa dichiara la dichiarazione di modulo che contiene una riga, e con quali chiavi. */
function leggiFile(testo) {
  const linee = testo.split('\n');
  // Il livello del modulo: 0 in CommonJS, quello del corpo in un'IIFE.
  let base = Infinity;
  for (const l of linee) { const m = l.match(DICHIARAZIONE); if (m) base = Math.min(base, m[1].length); }
  const dichiarazioneDi = (r) => {
    for (let i = r - 1; i >= 0; i -= 1) {
      const l = linee[i];
      if (!l || !l.trim()) continue;
      const rin = rientro(l);
      if (rin > base || (i === r - 1 && rin === base && CHIUSURA.test(l))) continue;
      const m = rin === base ? l.match(DICHIARAZIONE) : null;
      return m ? { dove: i + 1, sinistra: m[2] } : null;
    }
    return null;
  };
  /** Le chiavi del livello più esterno della riga: né quelle di una voce annidata, né ciò che somiglia in testi e commenti. */
  const chiaviDellaRiga = (l) => {
    const pulita = l.replace(/(['"`])(?:\\.|(?!\1).)*\1(?!\s*:)/g, "''").replace(/(?:^|\s)\/\/.*$/, '');
    const trovate = [...pulita.matchAll(/(?:^|[{,])\s*['"]?([\w$]+)['"]?\s*:/g)].map((m) => {
      const prima = pulita.slice(0, m.index + (m[0][0] === '{' ? 1 : 0));
      return { chiave: m[1], livello: prima.split(/[[{(]/).length - prima.split(/[\]})]/).length };
    });
    const esterno = Math.min(...trovate.map((t) => t.livello));
    return trovate.length ? new Set(trovate.filter((t) => t.livello === esterno).map((t) => t.chiave)) : null;
  };
  /** Se la dichiarazione alla riga `dove` è una tabella a più righe, e non un'espressione che ne fa un valore solo. */
  const tabella = (dove) => {
    if (!APRE_TABELLA.test(linee[dove - 1])) return false;
    const chiude = linee.slice(dove).find((l) => l.trim() && rientro(l) <= base);
    return Boolean(chiude) && /^\s*[\]})]+;?\s*(?:\/\/.*)?$/.test(chiude);
  };
  /**
   * Cosa cambia la riga `r` (con `.5`: una riga aggiunta fra due) fuori dalle funzioni: i nomi dichiarati lì, e di una
   * tabella le chiavi della sua voce di primo livello; `voce`: il resto della tabella è rimasto com'era.
   */
  const cambiaQui = (r) => {
    const aggiunta = !Number.isInteger(r);
    const piena = (i) => Boolean(linee[i - 1]?.trim());
    let qui = Math.floor(r);
    if (aggiunta) while (qui > 0 && !piena(qui)) qui -= 1;
    if (qui < 1 || !piena(qui)) return null;
    const d = dichiarazioneDi(qui);
    if (!d) return null;
    const nomi = d.sinistra.match(NOME) || [];
    if (aggiunta) {
      let dopo = Math.ceil(r);
      while (dopo <= linee.length && !piena(dopo)) dopo += 1;
      if (dichiarazioneDi(dopo)?.dove !== d.dove) return null;
      // Una voce aggiunta accanto non cambia nessuna chiave che qualcuno già legge.
      if (tabella(d.dove)) return { nomi, chiavi: new Set(), voce: true };
    } else if (qui === d.dove) {
      const chiavi = chiaviDellaRiga(linee[qui - 1]);
      return { nomi, chiavi, voce: Boolean(chiavi) };
    }
    if (!tabella(d.dove)) return { nomi, chiavi: null, voce: false };
    if (COMMENTO.test(linee[qui - 1])) return { nomi, chiavi: new Set(), voce: true };
    // Dentro una voce annidata conta la chiave di primo livello che la contiene.
    const primo = rientro(linee.slice(d.dove).find((l) => l.trim() && !COMMENTO.test(l)));
    let su = qui;
    while (su > d.dove + 1 && (!piena(su) || COMMENTO.test(linee[su - 1]) || rientro(linee[su - 1]) > primo || CHIUSURA.test(linee[su - 1]))) su -= 1;
    const elenco = /\[\s*(?:\/\/.*)?$/.test(linee[d.dove - 1]) || rientro(linee[qui - 1]) <= base;
    return { nomi, chiavi: elenco ? null : chiaviDellaRiga(linee[su - 1]), voce: true };
  };
  return { linee, dichiarazioneDi, cambiaQui };
}

/** `nome` in una destrutturazione o in un elenco di soli nomi (`const { A, B: b } = X()`): come si chiama lì, o ''. */
function presoDa(riga, nome) {
  const elenco = riga.match(/\{([^{}]*)\}\s*(?:=(?!=)|from\b)/)?.[1] ?? (/^[\s\w$,:]+$/.test(riga) && /,\s*$/.test(riga) ? riga : '');
  const m = elenco.match(new RegExp(`(?<![\\w$])${scappa(nome)}(?![\\w$])\\s*(?:(?::|\\bas\\b)\\s*([A-Za-z_$][\\w$]*))?`));
  return m ? m[1] || nome : '';
}

/** Il nome che una riga dà alla tabella intera (`const M = (global.SN_X && global.SN_X.NOME) || {}`), o ''. */
function altroNome(riga, nome) {
  const m = riga.match(/^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=(?!=)\s*(?:\(\)\s*=>\s*)?(.*)$/);
  const destra = m ? m[2].replace(/\/\/.*$/, '') : '';
  // Una chiamata con argomenti, o una sola chiave, non è la stessa tabella.
  const stessa = /^[\w$.?()|&{}\s;]*$/.test(destra) && !/[\w$]\(\s*[^)\s]/.test(destra)
    && new RegExp(`(?<![\\w$])${scappa(nome)}(?![\\w$])`).test(destra)
    && !new RegExp(`(?<![\\w$])${scappa(nome)}(?:\\(\\))?\\s*\\??\\.\\s*[\\w$]`).test(destra);
  return stessa ? m[1] : '';
}

/**
 * Come la riga legge `nome`: 'nome', o con `chiavi` 'chiave' se legge una di quelle e 'intera' se legge tutta la tabella
 * (`X[k]`, `...X`, `f(X)`, `of X`); '' se non lo legge, o lo nomina solo per controllare che ci sia. `daFuori`: vale come
 * proprietà (`X.nome`), non un nome uguale di quel file.
 */
function legge(riga, nome, chiavi, daFuori) {
  let come = '';
  for (const m of riga.matchAll(new RegExp(`(?<![\\w$])${scappa(nome)}(?![\\w$])(?:\\(\\))?(?:\\s*\\??\\.\\s*([A-Za-z_$][\\w$]*))?`, 'g'))) {
    const prima = riga.slice(0, m.index).trimEnd();
    if (prima.endsWith('.') !== daFuori && !prima.endsWith('...')) continue;
    if (!chiavi) return 'nome';
    if (m[1] && chiavi.has(m[1])) return 'chiave';
    if (m[1]) continue;
    const dopo = riga.slice(m.index + m[0].length).trimStart();
    const testa = prima.replace(/[\w$.?]+$/, '').trimEnd();
    if (/^\??\.?\[/.test(dopo) || /(?:\.\.\.|[=:]|\b(?:of|in|return))$/.test(testa) || (/[({,]$/.test(testa) && /^[,)}]/.test(dopo))) come = 'intera';
  }
  return come;
}

/**
 * `lette`: le righe `[file, riga, largo]` che leggono, di file in file, i nomi dichiarati fuori dalle funzioni sulle righe `righe`
 * di `rel`: nel file stesso, e in quelli fra `file` che nominano il suo modulo (il percorso o il suo SN_…) e un nome che
 * lui esporta. Un nome messo in un'altra costante di modulo si segue anche lì. `dentro(file, riga)`: la riga sta in una
 * funzione eseguita, e a quella basta lei. `largo`: lì si legge la tabella intera, non la voce cambiata, e chi esegue
 * quella riga può non provare quella voce. `chiavi`: quelle delle voci cambiate.
 */
export function chiLegge({ rel, righe, file, sorgente, dentro }) {
  const letti = new Map();
  const di = (f) => {
    if (!letti.has(f)) { const t = sorgente(f); letti.set(f, t == null ? null : { testo: t, ...leggiFile(t) }); }
    return letti.get(f);
  };
  const out = new Map();
  const visti = new Set();
  const coda = [];
  const segui = (f, nome, chiavi, voce, largo) => {
    const k = `${f} ${nome} ${chiavi ? [...chiavi].sort().join() : '*'} ${voce} ${largo}`;
    if (visti.has(k) || visti.has(`${f} ${nome} * false false`)) return;
    visti.add(k);
    coda.push([f, nome, chiavi, voce, largo]);
  };
  const metti = (f, r, largo) => { const k = `${f}:${r}`; if (!out.has(k) || !largo) out.set(k, [f, r, largo]); };
  const cerca = (f, nome, chiavi, voce, giaLargo, daFuori) => {
    const { linee, dichiarazioneDi } = di(f);
    linee.forEach((l, i) => {
      const r = i + 1;
      if (!l.includes(nome) || COMMENTO.test(l)) return;
      // Dentro una funzione, senza chiavi da distinguere, basta la funzione; altrimenti il nome si segue.
      const qui = dentro(f, r);
      const preso = daFuori ? presoDa(l, nome) : '';
      if (preso) { if (qui && !chiavi) metti(f, r, giaLargo || voce); else segui(f, preso, chiavi, voce, giaLargo); return; }
      const altro = chiavi && legge(l, nome, null, daFuori) ? altroNome(l, nome) : '';
      if (altro) { segui(f, altro, chiavi, voce, giaLargo); return; }
      const come = legge(l, nome, chiavi, daFuori);
      if (!come) return;
      const d = qui ? null : dichiarazioneDi(r);
      const dichiarati = (d && d.sinistra.match(NOME)) || [];
      if (d && d.dove === r && dichiarati.includes(nome)) return;
      const intera = voce && come !== 'chiave';
      const largo = giaLargo || intera;
      metti(f, r, largo);
      for (const n of dichiarati) segui(f, n, null, intera, largo);
    });
  };
  const qui = di(rel);
  if (!qui) return { lette: [], chiavi: [] };
  const cambiate = new Set();
  for (const r of righe) {
    const c = dentro(rel, r) ? null : qui.cambiaQui(r);
    for (const k of c?.chiavi || []) cambiate.add(k);
    for (const n of c ? c.nomi : []) segui(rel, n, c.chiavi, c.voce, false);
  }
  while (coda.length) {
    const [f, nome, chiavi, voce, largo] = coda.pop();
    cerca(f, nome, chiavi, voce, largo, false);
    const { testo } = di(f);
    if (!nomiEsportati(testo).has(nome)) continue;
    const modulo = f.slice(f.lastIndexOf('/') + 1).replace(/\.\w+$/, '');
    const chiamato = new RegExp([`/${scappa(modulo)}(?:\\.[cm]?js)?['"]|['"]${scappa(modulo)}\\.[cm]?js['"]`,...[...testo.matchAll(new RegExp(IN_GLOBALE, 'g'))].map((m) => `\\b${m[1]}\\b`)].join('|'));
    for (const altro of file) {
      if (altro === f || !/\.[cm]?js$/.test(altro)) continue;
      const a = di(altro);
      if (a && a.testo.includes(nome) && chiamato.test(a.testo)) cerca(altro, nome, chiavi, voce, largo, true);
    }
  }
  return { lette: [...out.values()], chiavi: [...cambiate] };
}
