// Password e chiavi dentro un file di testo o di codice (#3493): dove stanno, per coprirle sullo schermo e per non
// mandarle a un modello, e come rimettere al suo posto ciò che il modello ha visto oscurato. Logica pura.
// Le frasi della chat restano di pavimento.js. Sentinella: tests/unit/segretiFile.test.mjs.

(function (global) {
  'use strict';

  const SEGNAPOSTO = '[dato riservato]';
  // Il nome di una voce che porta un segreto: «password», «DB_PASS», «apiKey». «passwordHash» e «tokenLimit» no.
  const NOME = '(?:[\\w.-]*(?:passw(?:or)?d|passwort|passphrase|pwd|secret|segreto|api[_-]?key|access[_-]?key|private[_-]?key|auth[_-]?(?:key|token)|client[_-]?secret|bearer)|[\\w.-]*[_.-]?(?:pass|token|psw)|(?:SECURE_AUTH|LOGGED_IN|NONCE|AUTH)_(?:KEY|SALT))';
  const FRA = `(["'\`])((?:\\\\.|(?!\\2)[^\\\\\\n])*)\\2`;
  // nome = valore, nome: valore, 'nome' => 'valore', $x['nome'] = "valore", define('NOME', 'valore').
  const ASSEGNA = new RegExp(`(?:^|[^\\w])["'\`]?(${NOME})["'\`]?\\s*\\]?\\s*(?:=>|:=|=|:|,)\\s*${FRA}`, 'gimu');
  const NUDO = new RegExp(`^[ \\t]*(?:export[ \\t]+|set[ \\t]+)?["']?(${NOME})["']?[ \\t]*[=:][ \\t]*([^\\s"'\`#;,(){}\\[\\]<>$][^\\s#;,"'()]*)[ \\t]*[,;]?[ \\t]*(?:[#;].*)?$`, 'gim');
  const ETICHETTA = new RegExp(`<(${NOME})>([^<\\n]+)</\\1>`, 'gi');
  const NEL_LINK = /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@"']+:([^\s:/@"']+)@/gi;
  const FORME = [
    /\bsk-[A-Za-z0-9_-]{16,}/g, /\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}/g, /\bAKIA[0-9A-Z]{16}\b/g,
    /\bAIza[0-9A-Za-z_-]{30,}/g, /\bxox[abprs]-[0-9A-Za-z-]{10,}/g, /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g,
  ];
  const PEM = /-----BEGIN [A-Z ]*PRIVATE KEY-----([\s\S]*?)-----END [A-Z ]*PRIVATE KEY-----/g;
  // Un valore che non è un segreto: vuoto, un interruttore, una variabile, il nome di un'altra cosa.
  const NON_SEGRETO = /^(?:|true|false|null|none|nil|undefined|yes|no|on|off|string|text|password|\$\{?[\w.]+\}?|%[\w]+%|\{\{.*\}\}|<.*>|process\.env.*|os\.environ.*|getenv.*|(?:[A-Za-z_]\w*\.)+[A-Za-z_]\w*\(?.*)$/i;

  function trova(testo) {
    const t = String(testo == null ? '' : testo);
    const presi = [];
    const metti = (da, a) => {
      const v = t.slice(da, a);
      if (a > da && !NON_SEGRETO.test(v.trim())) presi.push({ da, a });
    };
    for (const m of t.matchAll(ASSEGNA)) { const fine = m.index + m[0].length - 1; metti(fine - m[3].length, fine); }
    for (const m of t.matchAll(NUDO)) { const da = m.index + m[0].indexOf(m[2], m[0].indexOf(m[1]) + m[1].length); metti(da, da + m[2].length); }
    for (const m of t.matchAll(ETICHETTA)) { const da = m.index + m[0].indexOf('>') + 1; metti(da, da + m[2].length); }
    for (const m of t.matchAll(NEL_LINK)) { const da = m.index + m[0].length - 1 - m[1].length; metti(da, da + m[1].length); }
    for (const re of FORME) for (const m of t.matchAll(re)) presi.push({ da: m.index, a: m.index + m[0].length });
    for (const m of t.matchAll(PEM)) {
      const da = m.index + m[0].indexOf(m[1]);
      let o = da;
      for (const r of m[1].split('\n')) { if (r.trim()) presi.push({ da: o, a: o + r.length }); o += r.length + 1; }
    }
    presi.sort((x, y) => x.da - y.da || y.a - x.a);
    const out = [];
    for (const p of presi) {
      const u = out[out.length - 1];
      if (u && p.da < u.a) u.a = Math.max(u.a, p.a);
      else out.push({ ...p });
    }
    return out;
  }

  // Il testo che può leggere un modello.
  function oscura(testo, trovati = trova(testo)) {
    const t = String(testo == null ? '' : testo);
    let out = '';
    let da = 0;
    for (const p of trovati) { out += t.slice(da, p.da) + SEGNAPOSTO; da = p.a; }
    return out + t.slice(da);
  }

  // Il pezzo che un modello ha citato dal testo oscurato, nel testo vero: { da, a, segreti: [valori] }, o null se non c'è
  // o c'è più volte. Un solo giro sul testo oscurato: le posizioni si riportano con gli scarti dei segnaposti.
  function posto(testo, citato, trovati = trova(testo)) {
    const t = String(testo == null ? '' : testo);
    const c = String(citato == null ? '' : citato);
    if (!c) return null;
    const unico = (dove) => { const i = dove.indexOf(c); return i >= 0 && dove.indexOf(c, i + 1) < 0 ? i : -1; };
    const vero = unico(t);
    if (vero >= 0) return { da: vero, a: vero + c.length, segreti: [] };
    if (!c.includes(SEGNAPOSTO)) return null;
    const i = unico(oscura(t, trovati));
    if (i < 0) return null;
    const dentro = [];
    let scarto = 0;
    let da = -1;
    let a = -1;
    for (const p of trovati) {
      const qui = p.da - scarto;
      if (da < 0 && qui >= i) da = i + scarto;
      if (a < 0 && qui >= i + c.length) a = i + c.length + scarto;
      if (qui >= i && qui < i + c.length) dentro.push(t.slice(p.da, p.a));
      scarto += (p.a - p.da) - SEGNAPOSTO.length;
    }
    if (da < 0) da = i + scarto;
    if (a < 0) a = i + c.length + scarto;
    return { da, a, segreti: dentro };
  }

  // Il testo nuovo del modello coi valori veri: quelli appena scritti dall'utente vincono, se no tornano quelli che
  // c'erano. null quando un segnaposto non ha un valore certo: scriverlo nel file cancellerebbe la password.
  function rimetti(nuovo, { detti = [], cerano = [] } = {}) {
    const n = String(nuovo == null ? '' : nuovo);
    const quanti = n.split(SEGNAPOSTO).length - 1;
    if (!quanti) return n;
    const valori = detti.length === quanti ? detti
      : detti.length === 1 && cerano.length <= 1 ? new Array(quanti).fill(detti[0])
        : !detti.length && cerano.length === quanti ? cerano : null;
    if (!valori) return null;
    let k = 0;
    return n.split(SEGNAPOSTO).reduce((out, pezzo) => out + valori[k++] + pezzo);
  }

  global.SN_SEGRETI_FILE = Object.freeze({ SEGNAPOSTO, trova, oscura, posto, rimetti });
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_SEGRETI_FILE;
})(typeof globalThis !== 'undefined' ? globalThis : this);
