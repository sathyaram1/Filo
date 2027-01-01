// Parte di cmdClassify.js (#3599): una parola scritta nella riga è una sola anche per il programma che la riceve? Se può
// diventarne nessuna o più d'una (`$x`, `{a,b}`, `a,b` in PowerShell), l'opzione di prima e quelle dopo non si sa più a chi
// tocchino, e chi le legge deve misurare tutto. Prove: tests/unit/datiFiloDownload.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;

  // Un `${…}` vale un testo solo in queste forme. Le altre leggono o eseguono anche dentro le virgolette doppie, e senza
  // `$(`: `${C:percorso}` in PowerShell è il contenuto di quel file, `${ comando; }` in bash 5.3 e zsh ciò che stampa.
  const FRA_GRAFFE = {
    posix: String.raw`\$\{#?\w+(?:\.\w+|\[\d+\]|%%?[\w.]+|##?[\w.]+|:-\w+)*\}`,
    ps: String.raw`\$\{(?:env:)?[\w()]+\}`,
  };
  // Lo stesso senza graffe: `$C:nome` in PowerShell; `$[…]` e un `$` staccato da un a capo cancellato in sh.
  const SENZA_GRAFFE = { posix: String.raw`\$\[|\$\\\r?\n`, ps: String.raw`\$(?!(?:env|global|script|local|private|using):)\w+:[\w?]` };
  const IGNOTA = {};
  for (const f of ['posix', 'ps']) IGNOTA[f] = new RegExp(`(?!${FRA_GRAFFE[f]})\\$\\{|${SENZA_GRAFFE[f]}`, 'i');
  // Guarda tutta la riga, anche fra apici singoli: chi sbaglia a contare le virgolette non deve poterne nascondere una.
  const espansioneIgnota = (cmd, fam) => (fam === 'tutte' ? ['posix', 'ps'] : [fam]).some((f) => !!IGNOTA[f] && IGNOTA[f].test(cmd));

  const STRINGHE = { posix: /'[^']*'|"(?:[^"\\]|\\[\s\S])*"/g, ps: /'[^']*'|"[^"]*"/g, cmd: /"[^"]*"/g };
  const VARIABILE = { posix: /\$\{(\w+)\}|\$([A-Za-z_]\w*)/g, ps: /\$(\w+)(?![\w:.[])/g, cmd: /%%?([A-Za-z])(?![\w%{])/g };

  // I valori che una variabile può avere, quando la riga li scrive tutti: nessuno con uno spazio, un jolly o un `-` davanti.
  const LETTERALE = {
    posix: String.raw`(?:'[^'\r\n]*'|"[^"$\\\u0060\r\n]*"|\{\d+\.\.\d+\}|[\w.:/?=%+@,~#-]+)`,
    ps: String.raw`(?:'[^'\r\n]*'|"(?:\$env:\w+[\\/])?[^"$\u0060\r\n]*"|join-path\s+\$env:\w+\s+(?:'[^'$\r\n]*'|"[^"$\u0060\r\n]*")|\d+)`,
    cmd: String.raw`[\w.:/\\=+-]+`,
  };
  const SEMPLICE = /^(?:\{\d+\.\.\d+\}|[\w.:/\\][\w.:/\\?=&%+@,~#-]*)$/;
  function valoreScritto(nome, riga, fam) {
    const L = LETTERALE[fam];
    const come = fam === 'posix' ? 'g' : 'gi';
    const conta = (re) => (riga.match(new RegExp(re, come)) || []).length;
    const prendi = (re) => [...riga.matchAll(new RegExp(re, come))].map((m) => m[1]);
    let assegna = [];
    let cicli;
    let altri; // ogni punto che le dà un valore: devono essere tutti fra quelli letti
    if (fam === 'posix') {
      assegna = prendi(String.raw`(?:^|[;\n]|\bdo\s)[^\S\n]*${nome}=(${L})(?=[^\S\n]*(?:[;\n]|&&))`);
      cicli = prendi(String.raw`\bfor\s+${nome}\s+in((?:[^\S\n]+${L})+)[^\S\n]*[;\n]`);
      altri = conta(String.raw`(?:^|[\s;|&("'])${nome}(?=$|[\s=+[;"'])`);
    } else if (fam === 'ps') {
      assegna = prendi(String.raw`\$${nome}\s*=\s*(${L})(?=[^\S\r\n]*(?:[;\r\n]|$))`);
      cicli = prendi(String.raw`\(\s*\$${nome}\s+in\s+(${L}(?:\s*,\s*${L})*)\s*\)`);
      altri = conta(String.raw`\$${nome}\s*(?:[-+*/%]?=|\+\+|--|\s+in\b)|(?:^|[\s;|&("'])${nome}(?=$|[\s;"')])`);
    } else {
      cicli = prendi(String.raw`\bfor\s+%%?${nome}\s+in\s+\(\s*(${L}(?:\s+${L})*)\s*\)`);
      altri = conta(String.raw`%%?${nome}\s+in\b`);
    }
    const divisi = cicli.flatMap((x) => (fam === 'ps' ? x.split(/\s*,\s*/) : x.trim().split(/\s+/)));
    return !!altri && altri === assegna.length + cicli.length
      && [...assegna, ...divisi].every((v) => SEMPLICE.test(v.replace(/^join-path\s+\S+\s+/i, '').replace(/^(['"])([\s\S]*)\1$/, '$2').replace(/^\$env:\w+/i, '')));
  }

  // PowerShell 5.1 passa a un programma le virgolette dentro una stringa senza proteggerle: `'a" --x "b'` arriva spezzata.
  function spezzataDaPs(parola) {
    // Una stringa vuota non arriva proprio.
    if (/^(?:""|'')$|\\"/.test(parola)) return true;
    const m = /^(?:'((?:[^']|'')*)'|"((?:[^"]|"")*)")$/.exec(parola);
    if (!m) return /""|''|'[^']*"/.test(parola);
    const testo = m[1] === undefined ? m[2].replace(/""/g, '"') : m[1].replace(/''/g, '\'');
    if (/\s/.test(testo) && /\\$/.test(testo)) return true;
    const parti = testo.split('"');
    // Spezzata in parole che non sono né opzioni né percorsi, quelle dopo restano al loro posto (`'{"a": "b c"}'`).
    return parti.length % 2 === 0 || (/[-\\/]/.test(testo) && parti.some((p, i) => i % 2 && /\s/.test(p)));
  }

  // Una funzione per riga: `(parola, valore)` è vero se la parola può essere nessuna, più d'una o, quando non è il valore di
  // un'opzione, un'opzione lei stessa.
  function paroleIncerte(riga, fam) {
    const note = new Map();
    const nota = (nome) => {
      if (!note.has(nome)) note.set(nome, valoreScritto(nome, riga, fam));
      return note.get(nome);
    };
    const conVirgolette = fam === 'ps' && /'[^'\r\n]*"[^'\r\n]*'|""/.test(riga);
    const deciseQui = /\$env:\w+\s*[+]?=/i.test(riga);
    // Le variabili di sistema sono un percorso, sempre pieno.
    const DI_SISTEMA = /%(?:te?mp|(?:local)?appdata|userprofile|homepath|homedrive|systemroot|windir|public|cd)%/gi;
    const cicloCmd = fam === 'cmd' && /\bfor\b/i.test(riga);
    return (parola, valore) => {
      if (fam === 'ps' && spezzataDaPs(parola)) return true;
      const p = parola.replace(VARIABILE[fam], (m, a, b) => (nota(fam === 'posix' ? a || b : a) ? 'x' : m))
        .replace(/%\{\w+\}/g, '0').replace(fam === 'cmd' ? DI_SISTEMA : /$^/, 'x');
      const fuori = p.replace(STRINGHE[fam], '');
      if (!valore && (fam === 'cmd' ? /^"?[%!^]/ : /^["']?[$\\@~{]/).test(p)) return true;
      // `[]` è letterale, se dopo non c'è un'altra `]` che lo chiuda.
      if (fam === 'posix') return /[$*?[]/.test(fuori.replace(/\[\]([^\]]*)$/, '$1')) || /\$(?:[@*]|\{!?\w*[@*])|\[[@*]\]/.test(p.replace(/'[^']*'/g, ''));
      // `%C3%A9` in un indirizzo è una lettera accentata, non una variabile.
      if (fam === 'cmd') return /%(?![0-9A-F]{2}%)[A-Za-z_][^%\s"]*%|!\w+!/.test(p) || (cicloCmd && /%%?~?[A-Za-z]/.test(p));
      // `https://x.y/a,b` arriva in due parole: la seconda non è un'opzione né un percorso.
      if (!valore && /^https?:/i.test(p) ? /,(?!\w[\w.%=&,-]*$)/.test(p) : fuori.includes(',')) return true;
      return /^@/.test(p) || (/^\$/.test(p) && !/[\\/]/.test(p))
        || (conVirgolette && (deciseQui ? p : p.replace(/\$env:\w+/gi, '')).replace(/'[^']*'/g, '').includes('$'));
    };
  }

  // La cartella personale è un percorso solo, anche scritta con la sua variabile.
  const CASA_SCRITTA = { posix: /\$HOME\b/g, altre: /\$(?:env:)?(?:home|userprofile|appdata|localappdata)\b/gi };
  // Per ogni parola di `argomenti(raw, c)`: vero se la shell può darne al programma nessuna o più d'una (un jolly, una
  // variabile, un elenco di PowerShell). Quella che segue può essere allora qualunque nome scelto da chi ha fatto la cartella.
  function incerteDi(raw, c) {
    const fam = P.famigliaDi(c);
    const prove = (fam === 'tutte' ? ['posix', 'ps', 'cmd'] : [fam]).map((f) => paroleIncerte(raw, f));
    const posix = P.shellPosix(c);
    const casa = posix ? CASA_SCRITTA.posix : CASA_SCRITTA.altre;
    // Un jolly attaccato al nome dell'opzione (`--workspace=packages/*`) può dare solo altre opzioni con quel nome.
    const resta = (t) => posix && /^--?[\w-]+=[^$]*$/.test(t);
    return P.argomenti(raw, c).map(({ scritta }) => !resta(scritta) && prove.some((incerta) => incerta(scritta.replace(casa, 'x'), true)));
  }

  Object.assign(P, { paroleIncerte, incerteDi, espansioneIgnota, FRA_GRAFFE });
})(typeof globalThis !== 'undefined' ? globalThis : self);
