// Un JSON letto con la posizione di ogni voce (#3493), così un valore si cambia al suo posto senza riscrivere il file; e,
// quando non è più valido, la correzione di un solo segno che lo rimette a posto. Commenti e virgole in coda passano nei
// file che li ammettono. Logica pura. Sentinella: tests/unit/lettoreFile.test.mjs.

(function (global) {
  'use strict';

  const NUMERO = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

  class Rotto extends Error {
    constructor(dove, manca) { super('json'); this.dove = dove; this.manca = manca; }
  }

  // Nodo: { tipo: 'oggetto'|'elenco'|'testo'|'numero'|'parola', da, a, figli?: [{ chiave, nodo }] }.
  function leggi(testo, { largo = false } = {}) {
    const t = String(testo);
    let i = t.charCodeAt(0) === 0xfeff ? 1 : 0;
    let fineUltimo = i;
    // Una parentesi non chiusa si scopre solo alla voce dopo: il suo posto è prima di una delle ultime virgole.
    const primaDelleVirgole = [];
    let livello = 0;
    const salta = () => {
      for (;;) {
        while (i < t.length && ' \t\n\r'.includes(t[i])) i++;
        if (largo && t.startsWith('//', i)) { const f = t.indexOf('\n', i); i = f < 0 ? t.length : f; continue; }
        if (largo && t.startsWith('/*', i)) { const f = t.indexOf('*/', i + 2); i = f < 0 ? t.length : f + 2; continue; }
        return;
      }
    };
    const stringa = () => {
      const da = i;
      for (i++; i < t.length; i++) {
        const c = t[i];
        if (c === '"') { i++; fineUltimo = i; return { tipo: 'testo', da, a: i }; }
        if (c === '\n') break;
        if (c === '\\') {
          i++;
          if (!/["\\/bfnrtu]/.test(t[i] || '') || (t[i] === 'u' && !/^[0-9a-fA-F]{4}$/.test(t.slice(i + 1, i + 5)))) throw new Rotto(i - 1, 'fuga');
        }
      }
      throw new Rotto(da, 'virgolette');
    };
    const valore = () => {
      salta();
      const c = t[i];
      if (c === '"') return stringa();
      if (c === '{' || c === '[') return gruppo(c);
      NUMERO.lastIndex = i;
      const n = NUMERO.exec(t);
      if (n && n[0]) { const da = i; i += n[0].length; fineUltimo = i; return { tipo: 'numero', da, a: i }; }
      const p = /^(?:true|false|null)\b/.exec(t.slice(i, i + 6));
      if (p) { const da = i; i += p[0].length; fineUltimo = i; return { tipo: 'parola', da, a: i }; }
      throw new Rotto(i, 'valore');
    };
    function gruppo(apre) {
      if (++livello > 500) throw new Rotto(i, 'profondo');
      const chiude = apre === '{' ? '}' : ']';
      const nodo = { tipo: apre === '{' ? 'oggetto' : 'elenco', da: i, a: i, figli: [] };
      i++;
      fineUltimo = i;
      salta();
      while (t[i] !== chiude) {
        if (i >= t.length) throw new Rotto(i, chiude);
        let chiave = nodo.figli.length;
        if (apre === '{') {
          if (t[i] !== '"') throw new Rotto(i, 'chiave');
          const k = stringa();
          chiave = JSON.parse(t.slice(k.da, k.a).replace(/\t/g, '\\t'));
          salta();
          if (t[i] !== ':') throw new Rotto(i, ':');
          i++;
        }
        nodo.figli.push({ chiave, nodo: valore() });
        salta();
        if (t[i] === ',') {
          primaDelleVirgole.push(fineUltimo);
          const virgola = i++;
          salta();
          if (t[i] === chiude && !largo) throw new Rotto(virgola, 'in più');
          continue;
        }
        if (t[i] !== chiude) throw new Rotto(i, i >= t.length ? chiude : ',');
      }
      i++;
      fineUltimo = i;
      nodo.a = i;
      livello--;
      return nodo;
    }
    try {
      const radice = valore();
      salta();
      if (i < t.length) throw new Rotto(i, 'fine');
      return { ok: true, radice };
    } catch (e) {
      if (!(e instanceof Rotto)) throw e;
      return { ok: false, dove: Math.min(e.dove, t.length), manca: e.manca, fineUltimo, virgole: primaDelleVirgole.slice(-3).reverse() };
    }
  }

  const rigaDi = (t, o) => { let n = 1; for (let k = t.indexOf('\n'); k >= 0 && k < o; k = t.indexOf('\n', k + 1)) n++; return n; };

  // Perché non è valido e, se un segno solo basta, la correzione: { riga, correzione: { da, a, con, nome } | null }. null: è valido.
  function guasto(testo, opz = {}) {
    const t = String(testo);
    if (!t.trim()) return null;
    const e = leggi(t, opz);
    if (e.ok) return null;
    const prove = [];
    const metti = (dove, con, cosa) => prove.push({ da: dove, a: dove, con, cosa: `Rimetti ${cosa}` });
    const fineRiga = (o) => { const f = t.indexOf('\n', o); return f < 0 ? t.length : f; };
    metti(e.fineUltimo, ',', 'la virgola');
    if (e.manca === 'in più') prove.push({ da: e.dove, a: e.dove + 1, con: '', cosa: 'Togli la virgola in più' });
    if (e.manca === ':') metti(e.fineUltimo, ':', 'i due punti');
    // Virgolette lasciate aperte: si richiudono in fondo alla riga, prima della punteggiatura; o mancano in testa.
    for (const o of new Set([e.dove, e.fineUltimo])) {
      const fr = fineRiga(o);
      const coda = /[\s,}\]]*$/.exec(t.slice(o, fr))[0].length;
      metti(fr - coda, '"', 'le virgolette');
      metti(o, '"', 'le virgolette');
      const parola = /^[^\s:",{}[\]]+/.exec(t.slice(o, fr));
      if (parola) metti(o + parola[0].length, '"', 'le virgolette');
    }
    if (e.dove >= t.trimEnd().length) {
      const fine = t.trimEnd().length;
      if (e.manca === '}' || e.manca === ']') metti(fine, e.manca, e.manca === '}' ? 'la parentesi graffa' : 'la parentesi quadra');
    } else {
      metti(e.dove, '{', 'la parentesi graffa');
      metti(e.dove, '}', 'la parentesi graffa');
      metti(e.dove, ']', 'la parentesi quadra');
      metti(e.fineUltimo, '}', 'la parentesi graffa');
      metti(e.fineUltimo, ']', 'la parentesi quadra');
      for (const o of e.virgole) { metti(o, ']', 'la parentesi quadra'); metti(o, '}', 'la parentesi graffa'); }
      prove.push({ da: e.dove, a: e.dove + 1, con: '', cosa: `Togli «${t[e.dove]}» in più` });
    }
    for (const p of prove) {
      if (!leggi(t.slice(0, p.da) + p.con + t.slice(p.a), opz).ok) continue;
      const riga = rigaDi(t, p.da);
      return { riga, correzione: { da: p.da, a: p.a, con: p.con, nome: `${p.cosa} alla riga ${riga}` } };
    }
    return { riga: rigaDi(t, e.dove), correzione: null };
  }

  // Il testo di un valore scritto a mano, nella forma del file: un numero resta numero, una parola fra virgolette.
  function scriviValore(scritto, tipo) {
    const s = String(scritto);
    if (tipo !== 'testo') {
      const n = s.trim();
      if (/^(?:true|false|null)$/.test(n) || /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(n)) return n;
    }
    return JSON.stringify(s);
  }

  global.SN_JSON_POSTI = Object.freeze({ leggi, guasto, scriviValore, rigaDi });
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_JSON_POSTI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
