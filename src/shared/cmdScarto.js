// Parte di cmdClassify.js: le forme che non cambiano cosa fa un comando, tolte prima di misurarlo. Buttare via l'uscita
// (`2>/dev/null`) o unirne due (`2>&1`) non scrive su disco; un `if …; then …; fi` di sh vale i comandi che contiene.
// Nel dubbio il testo resta com'era, e quindi chiede. Prove: tests/unit/cmdClassify.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;

  const FINE = String.raw`(?=[\s;|&)]|$)`;
  // Il numero davanti a `>` è un canale solo se è una parola a sé: `ls x2>/dev/null` elenca `x2`.
  // `&>` è una redirezione solo in bash: per dash `&` chiude il comando e ciò che segue ne è un altro.
  const SCARTI = {
    bash: new RegExp(String.raw`(?:(?<=^|[^\\]\s)\d|&)?>(?:&(?:\d|-)|[>|]?\s*/dev/null)${FINE}`, 'y'),
    dash: new RegExp(String.raw`(?:(?<=^|[^\\]\s)\d)?(?<!&\s*)>(?:&(?:\d|-)|[>|]?\s*/dev/null)${FINE}`, 'y'),
    // Per PowerShell `>&1` senza il canale davanti non unisce niente: la `&` manda il comando in sottofondo.
    ps: new RegExp(String.raw`(?:(?<=^|\s)[\d*]>&1|(?:(?<=^|\s)[\d*])?>>?\s*\$null)${FINE}`, 'iy'),
    cmd: new RegExp(String.raw`(?:(?<=^|\s)\d)?>(?:&\d|>?\s*nul)${FINE}`, 'iy'),
  };
  const FUGA = { posix: '\\', ps: '`', cmd: '^' };

  // Il testo con ciò che sta fuori dalle virgolette passato a `fuori(k)`, che ritorna quanti caratteri diventano uno
  // spazio. null se le virgolette non si leggono con certezza.
  function fuoriDalleVirgolette(s, famiglia, fuori) {
    if (/\$'|<<|[\r\n\u2018-\u201f]/.test(s) || (famiglia !== 'posix' && s.includes('--%'))) return null;
    let out = '';
    for (let k = 0; k < s.length; k++) {
      const ch = s[k];
      if (ch === FUGA[famiglia]) {
        out += s.slice(k, k + 2);
        k += 1;
        continue;
      }
      if (ch === '"' || (ch === "'" && famiglia !== 'cmd')) {
        let j = k + 1;
        for (; j < s.length && s[j] !== ch; j++) {
          // Una sostituzione fra virgolette doppie ha virgolette sue.
          if (ch === '"' && ((s[j] === '$' && s[j + 1] === '(') || (s[j] === '`' && famiglia === 'posix'))) return null;
          if (ch === '"' && s[j] === FUGA[famiglia] && famiglia !== 'cmd') j += 1;
        }
        if (j >= s.length) return null;
        out += s.slice(k, j + 1);
        k = j;
        continue;
      }
      const n = fuori(k);
      if (n) { out += ' '; k += n - 1; } else out += ch;
    }
    return out;
  }

  function senzaScarti(s, famiglia, c) {
    const re = SCARTI[famiglia !== 'posix' ? famiglia : P.forseDash(c) ? 'dash' : 'bash'];
    if (!re || !s.includes('>')) return s;
    const r = fuoriDalleVirgolette(s, famiglia, (k) => { re.lastIndex = k; const m = re.exec(s); return m ? m[0].length : 0; });
    return r == null ? s : r;
  }

  // `if A; then B; elif C; then D; else E; fi` → `A; B; C; D; E`: tutto ciò che può partire, nell'ordine in cui può
  // partire. Solo istruzioni separate da `;`; con un cambio di cartella dentro, dopo non si saprebbe dove si è.
  const ORDINE = { if: ['then'], then: ['elif', 'else', 'fi'], elif: ['then'], else: ['fi'] };
  function senzaSe(s) {
    if (!/^\s*if\s|;\s*if\s/.test(s) || /[()`]|(?:^|[\s;&|])(?:cd|pushd|popd)(?=[\s;&|]|$)/.test(s)) return s;
    const tagli = [];
    if (fuoriDalleVirgolette(s, 'posix', (k) => { if (s[k] === ';') tagli.push(k); return 0; }) == null) return s;
    const istruzioni = [...tagli, s.length].map((f, i) => s.slice(i ? tagli[i - 1] + 1 : 0, f).trim());
    const aperti = [];
    const out = [];
    for (let t of istruzioni) {
      for (let m; (m = /^(if|then|elif|else|fi)(?=\s|$)/.exec(t));) {
        const parola = m[1];
        t = t.slice(parola.length).trim();
        if (parola === 'if') aperti.push('if');
        else {
          if (!aperti.length || !ORDINE[aperti[aperti.length - 1]].includes(parola)) return s;
          if (parola === 'fi') { aperti.pop(); if (t) return s; break; }
          aperti[aperti.length - 1] = parola;
        }
        if (!t) return s;
      }
      if (t) out.push(t);
    }
    return aperti.length ? s : out.join('; ');
  }

  // I commenti di PowerShell, `# …` fino a fine riga e `<# … #>`, solo dove comincia una parola. Dove un `#` o una virgoletta
  // non si leggono con certezza la riga resta com'è, e quindi chiede; `#requires` carica moduli, non è un commento.
  function senzaCommentiPs(s) {
    if (!s.includes('#') || s.includes('--%')) return s;
    let out = '';
    let parola = ''; // ciò che precede nella parola in corso
    for (let k = 0; k < s.length; k++) {
      const ch = s[k];
      const fine = ch === '#' ? s.slice(k).search(/[\r\n]|$/) : -1;
      if (fine >= 0 && !parola) {
        if (/^#\s*requires\b/i.test(s.slice(k))) return s;
        k += fine - 1;
      } else if (fine >= 0) {
        if (!/^[A-Za-z_.\\/][\w.\\/:-]*$/.test(parola)) return s;
        out += ch;
      } else if (ch === '<' && s[k + 1] === '#') {
        const f = s.indexOf('#>', k + 2);
        if (parola || f < 0) return s;
        out += ' ';
        k = f + 1;
      } else if (/[\u2018-\u201f]/.test(ch) || (ch === '@' && /['"]/.test(s[k + 1])) || (ch === '(' && /.\$$/.test(parola))
        || (ch === '{' && parola.endsWith('$'))) return s;
      else if (ch === '`') {
        out += s.slice(k, k + 2);
        parola += '`';
        k += 1;
      } else if (ch === '"' || ch === "'") {
        let j = k + 1;
        for (; j < s.length && s[j] !== ch; j++) {
          if (/[\u2018-\u201f]/.test(s[j]) || (ch === '"' && s[j] === '$' && s[j + 1] === '(')) return s;
          if (ch === '"' && s[j] === '`') j += 1;
        }
        if (j >= s.length) return s;
        out += s.slice(k, j + 1);
        parola += ch;
        k = j;
      } else {
        out += ch;
        parola = /[\s;|(]/.test(ch) || (ch === '{' && !parola.endsWith('$')) ? '' : parola + ch;
      }
    }
    return out;
  }
  // La riga senza i commenti della sua shell. cmd non ne ha: `rem` è un comando.
  function senzaCommenti(cmd, c) {
    if (c.sistemaIgnoto) return cmd;
    const famiglia = P.famigliaDi(c);
    return famiglia === 'posix' ? P.senzaCommentiPosix(cmd, c) : famiglia === 'ps' ? senzaCommentiPs(cmd) : cmd;
  }

  // Il comando come lo misura il classificatore. Senza contesto la shell non si sa: resta com'è.
  function senzaForme(cmd, c) {
    if (c.sistemaIgnoto || typeof cmd !== 'string') return cmd;
    const famiglia = P.famigliaDi(c);
    const s = senzaScarti(senzaCommenti(cmd, c), famiglia, c);
    return famiglia === 'posix' ? senzaSe(s) : s;
  }

  Object.assign(P, { senzaForme, senzaCommenti });
})(typeof globalThis !== 'undefined' ? globalThis : self);
