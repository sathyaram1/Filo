// Parte di cmdClassify.js (#2493): un comando diviso nei pezzi che la shell lancia uno per uno (#2293.1), per chi cerca dove
// va in rete (indirizziDelComando.js). Quelli di sh, bash e zsh li dà la grammatica (cmdAlbero.js); qui si dividono PowerShell
// e cmd: dove le letture possibili sono più d'una si danno tutte. Prove: tests/unit/comandoVersoLaRete.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;

  const PROF_MAX = 20;
  // Oltre, i livelli di `"$("$(…` annidati riempirebbero lo stack.
  const ANNIDATE_MAX = 200;

  // Il nome di un programma di rete ovunque nel testo, anche spezzato da virgolette e segni di escape: la rete di sicurezza
  // per un testo che non si sa dividere.
  const nominaRete = (testo) => P.PROGRAMMI_RETE.test(String(testo).replace(/[\^"'`\\\u2018-\u201E]/g, ''));

  // Dove non è certo che un `#` apra un commento (cmdScarto.js) lo dice la lettura, `come`.
  const commento = (s, k, { cancelletto }) => (P.cancellettoPs(s, k) || (cancelletto ? 'commento' : '')) === 'commento';
  const fino = (s, k, segno) => { const f = s.indexOf(segno, k); return f < 0 ? s.length : f; };

  function fineDoppie(s, k, come, prof) {
    for (; k < s.length; k++) {
      if (s[k] === '"') return k;
      if (s[k] === '`') k += 1;
      else if (s[k] === '$' && s[k + 1] === '(') k = fineGruppo(s, k + 2, come, prof + 1);
    }
    return s.length;
  }
  // La parentesi che chiude `$(`: una fra virgolette, dopo un escape o in un commento non chiude niente.
  function fineGruppo(s, k, come, prof = 0, [apre, chiude] = '()') {
    if (prof > ANNIDATE_MAX) return s.length;
    let n = 1;
    for (; k < s.length; k++) {
      const ch = s[k];
      if (ch === '`') k += 1;
      else if (ch === '\'') k = fino(s, k + 1, '\'');
      else if (ch === '"') k = fineDoppie(s, k + 1, come, prof);
      else if (ch === '#' && commento(s, k, come)) k = fino(s, k, '\n');
      else if (ch === apre) n += 1;
      else if (ch === chiude && !--n) return k;
    }
    return s.length;
  }
  const STRINGA_PS = /^\s*(?:'[^']*'|"[^"$`]*")\s*$/;

  // Un carattere che un escape rende testo: fra virgolette, così chi legge le parole dopo non lo prende per un segno.
  const letterale = (ch) => (ch === '"' ? '\'"\'' : /[\s|;&<>()'^`]/.test(ch) ? `"${ch}"` : ch);

  // I pezzi: { testo, aperta (una virgoletta non si chiude, e le parole non sono certe), tubo (legge quello che stampa il
  // pezzo prima), dubbio (non si divide più), codice (una riga di un altro linguaggio) }. Un separatore fra virgolette o dopo
  // un escape è testo, una redirezione se ne va col suo file, un sotto-comando (`$(…)`) diventa un pezzo a sé e lascia al suo
  // posto una variabile.
  function dividi(s, come, prof = 0) {
    const { cmd } = come;
    const ps = !cmd;
    const pezzi = [];
    let cur = '';
    let q = '';
    let prima = null; // il pezzo prima di una redirezione, mentre si legge il nome del file
    let crudo = false; // dopo `--%`
    let tubo = false;
    const senzaFile = () => { if (prima !== null) { cur = `${prima} `; prima = null; } };
    const chiudi = (aperta = false) => { senzaFile(); if (cur.trim()) { pezzi.push({ testo: cur, aperta, tubo }); tubo = false; } cur = ''; };
    const dentro = (testo) => { if (prof < PROF_MAX) for (const p of dividi(testo, come, prof + 1)) pezzi.push(p); else pezzi.push({ testo, dubbio: true }); };
    // Nel testo di una stringa su più righe le virgolette non proteggono niente: un sotto-comando parte lo stesso.
    const sottoComandi = (testo) => {
      for (let k = 0; k < testo.length; k++) {
        if (testo[k] === '`') k += 1;
        else if (testo[k] === '$' && testo[k + 1] === '(') { const f = fineGruppo(testo, k + 2, come); dentro(testo.slice(k + 2, f)); k = f; }
      }
    };
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      const dopo = s[i + 1];
      const espande = !q || q === '"';
      if (crudo) {
        if (ch === '\n') { chiudi(!!q); crudo = false; q = ''; } else if (ch === '"') { q = q ? '' : '"'; cur += ch; } else if (!q && /[|;&]/.test(ch)) { chiudi(); crudo = ch === ';'; } else cur += !q && ch === '\'' ? letterale(ch) : ch;
        continue;
      }
      // cmd chiude una virgoletta a fine riga.
      if (cmd && ch === '\n') { chiudi(!!q); q = ''; continue; }
      if (ps && espande && ch === '$' && dopo === '(') { const f = fineGruppo(s, i + 2, come); dentro(s.slice(i + 2, f)); cur += '$_SOTTO'; i = f; continue; }
      if (ps && espande && ch === '`') {
        if (dopo !== undefined && dopo !== '\n') cur += !q ? letterale(dopo) : dopo === '"' ? '"\'"\'"' : dopo;
        i += 1;
        continue;
      }
      if (q) { cur += ch; if (ch === q) q = ''; continue; }
      if (cmd && ch === '^') {
        // `^` a fine riga continua la riga, e il primo carattere di quella dopo è testo anche lui.
        if (dopo === '\n') i += 1;
        if (s[i + 1] !== undefined && s[i + 1] !== '\n') cur += letterale(s[i + 1]);
        i += 1;
        continue;
      }
      if (ps && ch === '@' && (!cur || /[\s,=]$/.test(cur))) {
        const m = /^@(['"])[^\S\n]*\n/.exec(s.slice(i, i + 200));
        const f = m ? s.indexOf(`\n${m[1]}@`, i + m[0].length - 1) : -1;
        if (f >= 0) {
          const testo = s.slice(i + m[0].length, f);
          if (m[1] === '"') sottoComandi(testo);
          cur += `'${testo.replace(/'/g, ' ')}'`;
          i = f + 2;
          continue;
        }
      }
      if (ps && come.crudo && s.startsWith('--%', i) && !/\S/.test(s[i + 3] || ' ') && /(?:^|\s)$/.test(cur)) { crudo = true; i += 2; continue; }
      if (ch === '"' || (ps && ch === '\'')) { q = ch; cur += ch; continue; }
      if (ps && ch === '<' && dopo === '#') { i = fino(s, i + 2, '#>') + 1; continue; }
      if (ps && ch === '#' && commento(s, i, come)) { i = fino(s, i, '\n') - 1; continue; }
      if (ch === '<' || ch === '>' || (ch === '&' && dopo === '>')) {
        if (dopo === '(') { chiudi(); i += 1; continue; }
        senzaFile();
        prima = cur.replace(/(^|\s)[\d*]$/, '$1');
        cur = '';
        while (/[<>&|]/.test(s[i + 1] || '')) i += 1;
        while (/[ \t]/.test(s[i + 1] || '')) i += 1;
        continue;
      }
      // PowerShell apre un blocco anche attaccato alla parola prima (`%{curl x}`), e una parentesi dopo una parola è un suo
      // argomento (`iwr("sito")`): il contenuto è un comando a sé, e al suo posto resta una variabile, o la stringa che è.
      if (ps && ch === '{' && !/[$@]$/.test(cur)) {
        const f = fineGruppo(s, i + 1, come, 0, '{}');
        dentro(s.slice(i + 1, f));
        cur += ' $_SOTTO ';
        i = f;
        continue;
      }
      if (ps && ch === '(' && (cur.trim() || /&\s*$/.test(s.slice(Math.max(0, i - 20), i)))) {
        const f = fineGruppo(s, i + 1, come);
        const interno = s.slice(i + 1, f);
        const stringa = STRINGA_PS.test(interno);
        if (!stringa) dentro(interno);
        cur += stringa ? ` ${interno} ` : ' $_SOTTO ';
        i = f;
        continue;
      }
      if (/[|;&\n\r()]/.test(ch)) {
        const vuoto = !cur.trim() && prima === null;
        chiudi();
        if (ch === '|') tubo = dopo !== '|' && s[i - 1] !== '|';
        else if (!vuoto) tubo = false;
        continue;
      }
      if (prima !== null && cur && /\s/.test(ch)) { senzaFile(); continue; }
      cur += ch;
    }
    chiudi(!!q);
    return pezzi;
  }

  // Dove le virgolette seguono regole che qui non si seguono: dentro `${…}`, una stringa su più righe dentro una parentesi, una
  // variabile di cmd che può portarne una.
  function nonSiDivide(s, { cmd }) {
    if (cmd) return (s.match(/"[^"\n]*[%!][^"\n]*(?:"|$)/gm) || []).some(nominaRete);
    return /\$[{[][^}\]]*(?:["'`\\]|\s#)/.test(s) || (/\(/.test(s) && /@['"][^\S\n]*\n/.test(s));
  }

  // Le letture di un comando nella shell del contesto `c`, una per ogni modo in cui può dividerlo: { testo, c, pezzi }. Senza
  // contesto la shell non si sa, e valgono tutte. `codice`: il testo è dato a un linguaggio, e può non essere un comando.
  function letture(testo, c, codice = false) {
    if (c.sistemaIgnoto) {
      const base = { ...c, sistemaIgnoto: false };
      return [{ ...base, win: false, shell: 'sh' }, { ...base, win: true, shell: 'powershell' }, { ...base, win: true, shell: 'cmd' }].flatMap((x) => letture(testo, x, codice));
    }
    if (P.shellPosix(c)) return P.pezziPosix(testo, c, codice).map((l) => ({ testo, ...l }));
    const modi = [];
    const t = testo.replace(/\r\n?/g, '\n');
    const win = { ...c, win: true };
    if (c.shell === 'cmd') modi.push({ testo: t, come: { cmd: true }, c: win });
    else {
      // PowerShell legge le virgolette tipografiche come quelle dritte, anche fuori da Windows.
      // Legge come spazio anche U+0085, che per una regexp non lo è.
      const [dritto] = P.comeLaShell(t.replace(/\u0085/g, ' '), win);
      const crudi = /(?:^|\s)--%(?:\s|$)/.test(dritto) ? [false, true] : [false];
      const cancelletti = [...dritto.matchAll(/#/g)].some((m) => !P.cancellettoPs(dritto, m.index)) ? [false, true] : [false];
      for (const crudo of crudi) for (const cancelletto of cancelletti) modi.push({ testo: dritto, come: { crudo, cancelletto }, c: win });
    }
    return modi.map(({ testo: t, come, c: cc }) => ({ testo: t, c: cc, pezzi: dividi(t, come).concat(nonSiDivide(t, come) ? [{ testo: t, dubbio: true }] : []) }));
  }

  Object.assign(P, { pezziDelComando: letture, nominaRete });
})(typeof globalThis !== 'undefined' ? globalThis : self);
