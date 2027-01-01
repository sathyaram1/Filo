// Parte di cmdClassify.js (#2493): un comando diviso nei pezzi che la shell lancia uno per uno (#2293.1), per chi cerca dove
// va in rete (indirizziDelComando.js). Un pezzo che qui sembra testo e per la shell è un comando nasconde un sito: dove le
// letture possibili sono più d'una si danno tutte. Prove: tests/unit/comandoVersoLaRete.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;

  const PROF_MAX = 20;
  // Oltre, i livelli di `"$("$(…` annidati riempirebbero lo stack.
  const ANNIDATE_MAX = 200;

  // Il nome di un programma di rete ovunque nel testo, anche spezzato da virgolette e segni di escape: la rete di sicurezza
  // per un testo che non si sa dividere.
  const nominaRete = (testo) => P.PROGRAMMI_RETE.test(String(testo).replace(/[\^"'`\\\u2018-\u201E]/g, ''));

  // Il `#` apre un commento solo all'inizio di una parola. Uno spazio dopo una barra rovescia fa parte della parola.
  function inizioParola(cur, { posix, cancelletto }) {
    if (!cur) return true;
    if (!posix) return /\s$/.test(cur) || (!!cancelletto && /(?:["')}\]]|\$_SOTTO)$/.test(cur));
    const m = /(\\*)[ \t\n]$/.exec(cur.slice(-64));
    return !!m && m[1].length % 2 === 0;
  }
  const fino = (s, k, segno) => { const f = s.indexOf(segno, k); return f < 0 ? s.length : f; };
  const fineAnsi = (s, k) => { while (k < s.length && s[k] !== '\'') k += s[k] === '\\' ? 2 : 1; return k; };
  // L'accento che chiude: la shell lo cerca prima di guardare le virgolette.
  const fineAccento = (s, k) => { while (k < s.length && s[k] !== '`') k += s[k] === '\\' ? 2 : 1; return k; };

  function fineDoppie(s, k, come, prof) {
    const fuga = come.posix ? '\\' : '`';
    for (; k < s.length; k++) {
      if (s[k] === '"') return k;
      if (s[k] === fuga) k += 1;
      else if (s[k] === '$' && s[k + 1] === '(') k = fineGruppo(s, k + 2, come, prof + 1);
      else if (come.posix && s[k] === '`') k = fineAccento(s, k + 1);
    }
    return s.length;
  }
  // La parentesi che chiude `$(`: una fra virgolette, dopo un escape o in un commento non chiude niente.
  function fineGruppo(s, k, come, prof = 0, [apre, chiude] = '()') {
    if (prof > ANNIDATE_MAX) return s.length;
    let n = 1;
    for (; k < s.length; k++) {
      const ch = s[k];
      if (ch === (come.posix ? '\\' : '`')) k += 1;
      else if (come.posix && ch === '$' && s[k + 1] === '$') k += 1;
      else if (come.ansi && ch === '$' && s[k + 1] === '\'') k = fineAnsi(s, k + 2);
      else if (ch === '\'') k = fino(s, k + 1, '\'');
      else if (ch === '"') k = fineDoppie(s, k + 1, come, prof);
      else if (come.posix && ch === '`') k = fineAccento(s, k + 1);
      else if (ch === '#' && /[\s;(|&]/.test(s[k - 1] || ' ')) k = fino(s, k, '\n');
      else if (ch === apre) n += 1;
      else if (ch === chiude && !--n) return k;
    }
    return s.length;
  }
  // La parola dopo `<<<`, com'è scritta.
  function fineParola(s, k, come) {
    for (; k < s.length && !/[\s|;&<>()]/.test(s[k]); k++) {
      if (s[k] === '\\') k += 1;
      else if (s[k] === '\'') k = fino(s, k + 1, '\'');
      else if (s[k] === '"') k = fineDoppie(s, k + 1, come, 0);
      else if (s[k] === '`') k = fineAccento(s, k + 1);
      else if (s[k] === '$' && s[k + 1] === '(') k = fineGruppo(s, k + 2, come);
    }
    return Math.min(k, s.length);
  }
  // Non enumerabili: i pezzi che si passano l'uscita a vicenda sarebbero un cerchio per chi li scrive in JSON.
  const nuovo = (p = {}) => Object.defineProperties(p, { verso: { value: [] }, file: { value: [] } });
  const STRINGA_PS =/^\s*(?:'[^']*'|"[^"$`]*")\s*$/;

  // Un carattere che un escape rende testo: fra virgolette, così chi legge le parole dopo non lo prende per un segno.
  const letterale = (ch) => (ch === '"' ? '\'"\'' : /[\s|;&<>()'^`]/.test(ch) ? `"${ch}"` : ch);

  // I pezzi: { testo, aperta (una virgoletta non si chiude, e le parole non sono certe), tubo (legge quello che stampa il
  // pezzo prima), dubbio (non si divide più), file (i nomi delle sue redirezioni), verso (i pezzi che possono ricevere quello
  // che stampa: il vicino nel tubo, chi contiene il suo `$(…)`), documento (una riga di `<<FINE`) }. Un
  // separatore fra virgolette o dopo un escape è testo, una redirezione se ne va dal testo col suo file, un sotto-comando
  // (`$(…)`) diventa un pezzo a sé e lascia al suo posto una variabile.
  function dividi(s, come, prof = 0) {
    const { posix, ansi, cmd } = come;
    const ps = !posix && !cmd;
    const pezzi = [];
    let cur = '';
    let q = '';
    let prima = null; // il pezzo prima di una redirezione, mentre si legge il nome del file
    let crudo = false; // dopo `--%`
    let documenti = []; // i `<<FINE` di cui si aspetta il testo
    let tubo = false;
    let mio = nuovo(); // il pezzo che si sta leggendo
    let ultimo = null;
    let sorgenti = []; // chi ha davanti un tubo aperto
    let parentesi = null; // chi usa `<(…)` o `>(…)`
    const senzaFile = () => { if (prima !== null) { if (cur.trim()) mio.file.push(cur.trim()); cur = `${prima} `; prima = null; } };
    const chiudi = (aperta = false) => {
      senzaFile();
      if (cur.trim()) {
        pezzi.push(Object.assign(mio, { testo: cur, aperta, tubo }));
        for (const p of sorgenti) p.verso.push(mio);
        if (parentesi) { mio.verso.push(parentesi); parentesi.verso.push(mio); }
        ultimo = mio;
        mio = nuovo();
        sorgenti = [];
        tubo = false;
      }
      cur = '';
    };
    // Lo stesso testo si divide una volta: un documento dentro l'altro ci arriva da due strade, e raddoppierebbe a ogni livello.
    const dentro = (testo, chi = mio) => {
      let suoi = come.visti.get(testo);
      if (!suoi) {
        suoi = [];
        come.visti.set(testo, suoi);
        for (const p of prof < PROF_MAX ? dividi(testo, come, prof + 1) : [nuovo({ testo, dubbio: true })]) { pezzi.push(p); if (!p.verso.length) suoi.push(p); }
      }
      if (chi) for (const p of suoi) p.verso.push(chi);
      return suoi;
    };
    // Nel testo di un documento le virgolette non proteggono niente: un sotto-comando parte lo stesso.
    const sottoComandi = (testo, chi = mio) => {
      for (let k = 0; k < testo.length; k++) {
        if (testo[k] === (posix ? '\\' : '`')) k += 1;
        else if (testo[k] === '$' && testo[k + 1] === '(') { const f = fineGruppo(testo, k + 2, come); dentro(testo.slice(k + 2, f), chi); k = f; } else if (posix && testo[k] === '`') { const f = fineAccento(testo, k + 1); dentro(testo.slice(k + 1, f).replace(/\\([\\$`])/g, '$1'), chi); k = f; }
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
      if (posix && espande && ch === '\\' && dopo !== undefined) { if (dopo !== '\n') cur += ch + dopo; i += 1; continue; }
      if (posix && espande && ch === '$' && dopo === '$') { cur += '$$'; i += 1; continue; }
      if (ansi && !q && ch === '$' && dopo === '\'') { const f = fineAnsi(s, i + 2); cur += s.slice(i, f + 1); i = f; continue; }
      if (!cmd && espande && ch === '$' && dopo === '(') { const f = fineGruppo(s, i + 2, come); dentro(s.slice(i + 2, f)); cur += '$_SOTTO'; i = f; continue; }
      if (posix && espande && ch === '`') {
        const f = fineAccento(s, i + 1);
        dentro(s.slice(i + 1, f).replace(q ? /\\([\\$`"])/g : /\\([\\$`])/g, '$1'));
        cur += '$_SOTTO';
        i = f;
        continue;
      }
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
      if (ps && come.crudo && s.startsWith('--%', i) && !/\S/.test(s[i + 3] || ' ') && inizioParola(cur, come)) { crudo = true; i += 2; continue; }
      if (ch === '"' || (ch === '\'' && !cmd)) { q = ch; cur += ch; continue; }
      if (ps && ch === '<' && dopo === '#') { i = fino(s, i + 2, '#>') + 1; continue; }
      if (ch === '#' && !cmd && inizioParola(cur, come)) { i = fino(s, i, '\n') - 1; continue; }
      if (ch === '<' || ch === '>' || (ch === '&' && dopo === '>')) {
        if (dopo === '(') { chiudi(); parentesi = ultimo; i += 1; continue; }
        senzaFile();
        // `sh <<< testo` è `echo testo | sh`.
        if (posix && s.startsWith('<<<', i)) {
          let da = i + 3;
          while (/[ \t]/.test(s[da] || '')) da += 1;
          const f = fineParola(s, da, come);
          dentro(`echo ${s.slice(da, f)}`);
          tubo = true;
          cur += ' ';
          i = f - 1;
          continue;
        }
        const m = posix && /^<<(-?)[ \t]*((?:\\[^\n]|'[^']*'|"[^"]*"|[^\s|;&()<>'"\\])+)/.exec(s.slice(i, i + 1000));
        if (m && s[i + 2] !== '<') {
          documenti.push({ chi: mio, fine: m[2].replace(/\\(.)|["']/g, '$1'), tab: !!m[1], espande: !/["'\\]/.test(m[2]) });
          cur += ' ';
          i += m[0].length - 1;
          continue;
        }
        prima = cur.replace(/(^|\s)[\d*]$/, '$1');
        cur = '';
        while (/[<>&|]/.test(s[i + 1] || '')) i += 1;
        while (/[ \t]/.test(s[i + 1] || '')) i += 1;
        continue;
      }
      if (ch === '\n' && documenti.length) {
        chiudi();
        for (const d of documenti) {
          const da = i + 1;
          let riga = da;
          let f = s.length;
          while (riga < s.length) {
            f = fino(s, riga, '\n');
            const testo = s.slice(riga, f);
            if ((d.tab ? testo.replace(/^\t+/, '') : testo) === d.fine) break;
            riga = f + 1;
          }
          const testo = s.slice(da, Math.min(riga, s.length));
          // Il testo può essere un programma (`bash <<FINE`): si divide anche lui.
          for (const p of dentro(testo, d.chi)) p.documento = true;
          if (d.espande) sottoComandi(testo, d.chi);
          i = Math.max(i, riga < s.length ? f : s.length);
        }
        documenti = [];
        continue;
      }
      // PowerShell apre un blocco anche attaccato alla parola prima (`%{curl x}`), e una parentesi dopo una parola è un suo
      // argomento (`iwr("sito")`): il contenuto è un comando a sé, e al suo posto resta una variabile, o la stringa che è.
      if (ps && ch === '{' && !/[$@]$/.test(cur)) {
        const f = fineGruppo(s, i + 1, come, 0, '{}');
        // Un blocco riceve anche quello che arriva a chi lo esegue (`gc f | % { curl $_ }`).
        for (const p of dentro(s.slice(i + 1, f))) mio.verso.push(p);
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
      if (/[|;&\n()]/.test(ch) || (!posix && ch === '\r')) {
        const vuoto = !cur.trim() && prima === null;
        chiudi();
        if (ch === ')') parentesi = null;
        if (ch === '|') {
          tubo = dopo !== '|' && s[i - 1] !== '|';
          // Dopo un gruppo (`(a; b) | c`, `done | c`) l'uscita può essere di ognuno dei pezzi prima.
          const gruppo = vuoto || /^\s*(?:\}|done|fi|esac)\s*$/.test(ultimo ? ultimo.testo : '');
          sorgenti = !tubo ? [] : gruppo ? pezzi.filter((p) => !p.verso.length) : [ultimo].filter(Boolean);
        } else if (!vuoto) { tubo = false; sorgenti = []; }
        continue;
      }
      if (prima !== null && cur && /\s/.test(ch)) { senzaFile(); continue; }
      cur += ch;
    }
    chiudi(!!q);
    return pezzi;
  }

  // Dove le virgolette seguono regole che qui non si seguono: dentro `${…}`, un `case` o un documento dentro `$(…)`, una
  // variabile di cmd che può portarne una.
  function nonSiDivide(s, { posix, cmd }) {
    if (cmd) return (s.match(/"[^"\n]*[%!][^"\n]*(?:"|$)/gm) || []).some(nominaRete);
    if (/\$[{[][^}\]]*(?:["'`\\]|\s#)/.test(s)) return true;
    // bash espande due volte il file di `>&`, anche fra apici.
    if (posix && /[<>]&[ \t]*(?![\d-])[^\s;|&]*["'\\]/.test(s)) return true;
    return posix ? /\$\(|`|[<>]\(/.test(s) && /\bcase\b|<</.test(s) : /\(/.test(s) && /@['"][^\S\n]*\n/.test(s);
  }

  // Le letture di un comando nella shell del contesto `c`, una per ogni modo in cui può dividerlo: { testo, c, pezzi }. Senza
  // contesto la shell non si sa, e valgono tutte.
  function letture(testo, c) {
    if (c.sistemaIgnoto) {
      const base = { ...c, sistemaIgnoto: false };
      return [{ ...base, win: false, shell: 'sh' }, { ...base, win: true, shell: 'powershell' }, { ...base, win: true, shell: 'cmd' }].flatMap((x) => letture(testo, x));
    }
    const modi = [];
    if (P.shellPosix(c)) {
      modi.push({ testo, come: { posix: true, ansi: true }, c });
      if (P.forseDash(c) && P.APICE_CHE_DASH_CHIUDE.test(testo)) modi.push({ testo, come: { posix: true }, c: { ...c, senzaAnsi: true } });
    } else {
      const t = testo.replace(/\r\n?/g, '\n');
      const win = { ...c, win: true };
      if (c.shell === 'cmd') modi.push({ testo: t, come: { cmd: true }, c: win });
      else {
        // PowerShell legge le virgolette tipografiche come quelle dritte, anche fuori da Windows.
        // Legge come spazio anche U+0085, che per una regexp non lo è.
        const [dritto] = P.comeLaShell(t.replace(/\u0085/g, ' '), win);
        const crudi = /(?:^|\s)--%(?:\s|$)/.test(dritto) ? [false, true] : [false];
        const cancelletti = /["')}\]]#/.test(dritto) ? [false, true] : [false];
        for (const crudo of crudi) for (const cancelletto of cancelletti) modi.push({ testo: dritto, come: { crudo, cancelletto }, c: win });
      }
    }
    return modi.map(({ testo: t, come, c: cc }) => ({
      testo: t, c: cc, pezzi: dividi(t, { ...come, visti: new Map() }).concat(nonSiDivide(t, come) ? [nuovo({ testo: t, dubbio: true })] : []),
    }));
  }

  Object.assign(P, { pezziDelComando: letture, nominaRete });
})(typeof globalThis !== 'undefined' ? globalThis : self);
