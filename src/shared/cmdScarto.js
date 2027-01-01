// Parte di cmdClassify.js: le forme che non cambiano cosa fa un comando, tolte prima di misurarlo. Buttare via l'uscita
// (`2>$null`) o unirne due (`2>&1`) non scrive su disco.
// Nel dubbio il testo resta com'era, e quindi chiede. Prove: tests/unit/cmdClassify.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;

  // Gli spazi si scrivono uno per uno: U+FEFF, che per JavaScript è uno spazio, per PowerShell e cmd sta dentro la parola.
  const FINE = String.raw`(?=[ \t;|&)]|$)`;
  const INIZIO = String.raw`(?<=^|[ \t])`;
  // Il numero davanti a `>` è un canale solo se è una parola a sé: `ls x2>$null` elenca `x2`. In sh, bash e zsh lo sa la
  // grammatica (cmdAlbero.js).
  const SCARTI = {
    // Per PowerShell `>&1` senza il canale davanti non unisce niente: la `&` manda il comando in sottofondo.
    ps: new RegExp(String.raw`(?:${INIZIO}[\d*]>&1|(?:${INIZIO}[\d*])?>>?[ \t]*\$null)${FINE}`, 'iy'),
    cmd: new RegExp(String.raw`(?:${INIZIO}\d)?>(?:&\d|>?[ \t]*nul)${FINE}`, 'iy'),
  };
  const FUGA = { ps: '`', cmd: '^' };

  // Il testo con ciò che sta fuori dalle virgolette passato a `fuori(k)`, che ritorna quanti caratteri diventano uno
  // spazio. null se le virgolette non si leggono con certezza.
  function fuoriDalleVirgolette(s, famiglia, fuori) {
    if (/\$'|<<|--%|[\r\n\u2018-\u201f]/.test(s)) return null;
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
          if (ch === '"' && s[j] === '$' && s[j + 1] === '(') return null;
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

  function senzaScarti(s, famiglia) {
    const re = SCARTI[famiglia];
    if (!re || !s.includes('>')) return s;
    const r = fuoriDalleVirgolette(s, famiglia, (k) => { re.lastIndex = k; const m = re.exec(s); return m ? m[0].length : 0; });
    return r == null ? s : r;
  }

  // In PowerShell il `#` al posto `k` apre un commento? 'commento' in testa a una parola, 'testo' dentro un nome, '' dove non è
  // certo. È la sola regola: chi misura il livello nel dubbio tiene la riga, chi cerca i siti (cmdPezzi.js) la legge nei due modi.
  const PAROLA_MAX = 300;
  const INIZIA_PAROLA = /[ \t\r\n;|({]/;
  function cancellettoPs(s, k) {
    let da = k;
    while (da > 0 && k - da < PAROLA_MAX && !INIZIA_PAROLA.test(s[da - 1])) da -= 1;
    if (k - da === PAROLA_MAX || s[da - 2] === '`') return '';
    return da === k ? 'commento' : /^[A-Za-z_.\\/][\w.\\/:-]*$/.test(s.slice(da, k)) ? 'testo' : '';
  }
  // I commenti di PowerShell, `# …` fino a fine riga e `<# … #>`, solo dove comincia una parola. Dove un `#` o una virgoletta
  // non si leggono con certezza la riga resta com'è, e quindi chiede; `#requires` carica moduli, non è un commento.
  function senzaCommentiPs(s) {
    if (!s.includes('#') || s.includes('--%')) return s;
    let out = '';
    let parola = ''; // ciò che precede nella parola in corso
    for (let k = 0; k < s.length; k++) {
      const ch = s[k];
      if (ch === '#') {
        const che = cancellettoPs(s, k);
        if (!che || (che === 'commento' && /^#\s*requires\b/i.test(s.slice(k)))) return s;
        if (che === 'commento') k += s.slice(k).search(/[\r\n]|$/) - 1;
        else { out += ch; parola += ch; }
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
        parola = INIZIA_PAROLA.test(ch) ? '' : parola + ch;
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

  // PowerShell e JavaScript non concordano su due caratteri: U+FEFF per PowerShell non divide le parole, U+0085 sì. Una riga che
  // ne ha uno si leggerebbe divisa altrove: chiede, e per il blocco sulle chiavi U+0085 vale lo spazio che è.
  const altriSpazi = (cmd, c) => P.forsePowerShell(c) && /[\uFEFF\u0085]/.test(cmd);
  const conSpaziVeri = (cmd, c) => (P.forsePowerShell(c) ? cmd.replace(/\u0085/g, ' ') : cmd);

  // Il comando come lo misura il classificatore. Senza contesto la shell non si sa: resta com'è.
  function senzaForme(cmd, c) {
    if (c.sistemaIgnoto || typeof cmd !== 'string') return cmd;
    return senzaScarti(senzaCommenti(cmd, c), P.famigliaDi(c));
  }

  Object.assign(P, { senzaForme, senzaCommenti, cancellettoPs, altriSpazi, conSpaziVeri });
})(typeof globalThis !== 'undefined' ? globalThis : self);
