// Parte di cmdClassify.js (#3599): cosa, in un comando che scarica (curl, wget, Invoke-WebRequest), è un testo mandato al
// sito o stampato e non un file. Lo usa solo il confine della cartella dati (cmdDatiFilo.js), che senza legge `%{http_code}`
// e `*/*` come jolly e ferma un download pubblico. Prove: tests/unit/datiFiloDownload.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { famigliaDi, OPZIONI_CON_VALORE } = P;

  // Le opzioni il cui valore è un testo; quelle che aprono o scrivono file (`-o`, `-T`, `-K`, `-b`…) non ci stanno.
  const TESTI = {
    curl: { corte: 'AdeFHmuwX', lunghe: /^--(?:header|user-agent|referer|user|write-out|request|max-time|connect-timeout|retry|retry-delay|data(?:-raw|-binary|-ascii|-urlencode)?|json|form(?:-string)?)$/ },
    wget: { corte: 'TtU', lunghe: /^--(?:header|user-agent|referer|user|password|method|tries|timeout|post-data|body-data)$/ },
  };
  // Un valore che nomina un file (`@x`, `campo=<x`, `%output{x}`), o una variabile di percorso già segnata, si misura.
  const NOMINA_UN_FILE = /^\s*[@-]|=\s*[@<]|%output\{|[\uE0F0\uE0F1]/i;
  const SCARICA_RE = /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b/i;
  // Un nome ridefinito (`curl() { cat "$2"; }`) non è più quel programma.
  const RIDEFINITO = /\b(?:function|doskey|alias|sal|nal|param|gv|get-variable|(?:new|set)-(?:alias|item))\b|\b(?:alias|function|variable):|\b(?:curl|wget)(?:\.exe)?['"]?\s*\(\s*\)/i;
  const PROGRAMMA = /^(?:[A-Za-z]:[\\/]windows[\\/]system32[\\/]|\/(?:usr\/(?:local\/)?)?bin\/)?(curl|wget)(?:\.exe)?$/i;
  // Le parole prima del programma che lo lanciano com'è: `$r = curl.exe …`, `cmd /c curl …`, `do curl …`, `timeout 40 curl …`.
  const PRIMA = { ps: /^(?:\$\w+|=|cmd(?:\.exe)?|\/c)$/i, cmd: /^(?:cmd(?:\.exe)?|\/c)$/i, posix: /^(?:do|then|else|time|timeout|!|\d+[smh]?)$/ };

  // La riga senza quei testi, al loro posto `0`. Toglie solo ciò che legge con certezza: al primo dubbio (una virgoletta
  // spaiata o dopo un escape, una stringa che si espande) la riga, o il valore, resta com'era e si misura.
  function senzaTestiDiRete(riga, c) {
    const fam = famigliaDi(c);
    if (fam === 'tutte' || !SCARICA_RE.test(riga) || RIDEFINITO.test(riga)) return riga;
    if (fam === 'posix' ? /\$['"]/.test(riga) : /\\"|`['"]|\^"|--%/.test(riga)) return riga;
    const s = fam === 'ps' ? senzaTabelle(senzaBlocchi(riga)) : riga;
    return /\b(?:curl|wget)\b/i.test(s) ? senzaValori(s, fam) : s;
  }

  function senzaValori(riga, fam) {
    const posix = fam === 'posix';
    const doppie = posix ? String.raw`"(?:[^"\\\r\n]|\\.)*"` : String.raw`"[^"\r\n]*"`;
    const singole = fam === 'cmd' ? '' : String.raw`|'[^'\r\n]*'`;
    const nuda = String.raw`${posix ? String.raw`\\.|` : ''}[^\s"${fam === 'cmd' ? '' : "'"}${posix ? '\\\\' : ''}\u0060;|&<>(){}]`;
    const continua = { posix: String.raw`\\\r?\n`, ps: String.raw`\u0060\r?\n`, cmd: String.raw`\^\r?\n` }[fam];
    const TOKEN = new RegExp(String.raw`(?<spazio>(?:${continua}|[^\S\r\n])+)|(?<parola>(?:${doppie}${singole}|%\{\w+\}|${nuda})+)|(?<segno>[\s\S])`, 'g');
    const CHIUSA = new RegExp(`^(?:${doppie}${singole})$`);
    const apre = fam === 'cmd' ? /[|&\r\n(]/ : /[;|&\r\n({]/;
    const senza = (p) => p.replace(fam === 'cmd' ? /"/g : /["']/g, '');
    let nome = '';
    const testo = (parola) => {
      const v = senza(parola);
      // `` `n `` in una stringa di PowerShell è un a capo.
      const espande = parola[0] !== '\'' && /[$`]/.test(fam === 'ps' ? parola.replace(/`[nrt0]/g, '') : parola);
      const jolly = !CHIUSA.test(parola) && /[*?[\]~{}\\]/.test(parola.replace(/%\{\w+\}/g, ''));
      const daFile = NOMINA_UN_FILE.test(v) || (nome === '--data-urlencode' && v.includes('@'));
      return daFile || espande || jolly ? parola : '0';
    };
    let out = '';
    let prog = null; // null: qui comincia un comando; '' un altro programma
    let attesa = ''; // la prossima parola: 'testo', 'valore' di un'altra opzione, '' un operando o un'opzione
    let rivolto = false; // appena dopo `>` o `<`
    for (const m of riga.matchAll(TOKEN)) {
      const { spazio, parola, segno } = m.groups;
      if (spazio) { out += /\n/.test(spazio) ? ' ' : spazio; continue; }
      if (segno) {
        if (segno === '"' || (segno === '\'' && fam !== 'cmd')) return riga;
        // Dopo `>` e `<` il comando continua: la parola dopo è un file, non un programma.
        const freccia = /[<>]/.test(segno);
        rivolto = freccia || (rivolto && segno === '&');
        if (freccia) prog = prog || '';
        else if (!rivolto) { prog = apre.test(segno) ? null : ''; attesa = ''; }
        out += segno;
        continue;
      }
      if (rivolto || prog === '') { rivolto = false; out += parola; continue; }
      if (prog === null) {
        const d = senza(parola);
        const p = (PROGRAMMA.exec(d) || [])[1];
        if (p || !PRIMA[fam].test(d)) prog = p ? p.toLowerCase() : '';
        // Il `/c` di `cmd /c curl` si leggerebbe come il disco C.
        if (p && fam !== 'posix') out = out.replace(/(^|[^\w.\\/-])cmd(?:\.exe)?\s+\/c\s+$/i, '$1');
        out += parola;
        continue;
      }
      if (attesa) {
        out += attesa === 'testo' ? testo(parola) : parola;
        attesa = '';
        continue;
      }
      if (/^["']?https?:\/\/[^\s"'`$]*["']?$/i.test(parola)) { out += '0'; continue; }
      const lunga = /^(--[A-Za-z][\w-]*)(=)?/.exec(parola);
      if (lunga) {
        nome = lunga[1];
        const eTesto = TESTI[prog].lunghe.test(nome);
        if (lunga[2]) out += eTesto ? `${nome}=${testo(parola.slice(lunga[0].length))}` : parola;
        else { out += parola; attesa = eTesto ? 'testo' : OPZIONI_CON_VALORE[prog].lunghe.test(nome) ? 'valore' : ''; }
        continue;
      }
      nome = '';
      const corte = /^-([A-Za-z0-9#]+)/.exec(parola);
      const k = corte && !(prog === 'wget' && /^-n[a-zA-Z]$/.test(parola))
        ? [...corte[1]].findIndex((x) => OPZIONI_CON_VALORE[prog].corte.includes(x)) : -1;
      if (k < 0) { out += parola; continue; }
      const eTesto = TESTI[prog].corte.includes(corte[1][k]);
      const testa = parola.slice(0, k + 2);
      if (parola.length > testa.length) out += eTesto ? testa + testo(parola.slice(testa.length)) : parola;
      else { out += parola; attesa = eTesto ? 'testo' : 'valore'; }
    }
    return out;
  }

  // PowerShell: le graffe di `try { … } catch { … }` e di `if (…) { … }` racchiudono comandi come farebbe un `;`. Quelle dei
  // cicli e di `% { … }` no: lì `$_` può essere ogni cartella, e restano a misurarsi.
  const BLOCCO = String.raw`(?<![\w$.-])(?:try|finally|else|catch(?:\s*\[[\w.]+\])?|(?:else)?if\s*\([^(){}]*\)|(?<!\|\s*)measure-command)\s*\{`;
  const PEZZI_PS = new RegExp(String.raw`'[^'\r\n]*'|"[^"\r\n]*"|${BLOCCO}|[{}'"]`, 'gi');
  function senzaBlocchi(riga) {
    const aperte = [];
    const togli = [];
    for (const m of riga.matchAll(PEZZI_PS)) {
      const t = m[0];
      if (t === '\'' || t === '"') return riga;
      if (t === '}') {
        const a = aperte.pop();
        if (!a) return riga;
        if (a.blocco) togli.push(a.i, m.index);
      } else if (t.endsWith('{')) aperte.push({ i: m.index + t.length - 1, blocco: t.length > 1 });
    }
    if (aperte.length || !togli.length) return riga;
    const via = new Set(togli);
    return riga.split('').map((ch, i) => (via.has(i) ? ';' : ch)).join('');
  }

  // PowerShell: la tabella di intestazioni (`-Headers @{ Accept = '*/*' }`, anche tenuta in una variabile usata solo lì) e
  // il testo di `-Body`. Un valore con una sottoespressione può leggere un file: la tabella resta.
  const STRINGA = '(?:\'[^\'\\r\\n]*\'|"(?:[^"$`\\r\\n]|\\$(?!\\())*")';
  const COPPIA = String.raw`(?:${STRINGA}|[\w-]+)[ \t]*=[ \t]*(?:${STRINGA}|\$\w+(?:\.\w+)*)`;
  const TABELLA = String.raw`@\{\s*(?:${COPPIA}(?:[ \t]*[;\r\n][;\s]*${COPPIA})*)?[;\s]*\}`;
  const INTESTAZIONI = '-he(?:a(?:d(?:e(?:rs?)?)?)?)?(?::|\\s)\\s*';
  const TESTO_PS = new RegExp(String.raw`(\s(?:${INTESTAZIONI}|-body(?::|\s)\s*))(?:${TABELLA}|${STRINGA})`, 'gi');
  const ASSEGNATA = new RegExp(String.raw`(\$(\w+)\s*=\s*)${TABELLA}`, 'g');
  function senzaTabelle(riga) {
    const soloLi = new Map();
    return riga.replace(TESTO_PS, (m, prima) => `${prima}0`).replace(ASSEGNATA, (m, prima, v) => {
      if (!soloLi.has(v)) {
        const usi = riga.match(new RegExp(String.raw`\b${v}\b`, 'gi')).length;
        const buoni = (riga.match(new RegExp(String.raw`\s${INTESTAZIONI}\$${v}(?![\w.[:])`, 'gi')) || []).length;
        soloLi.set(v, usi === buoni + 1);
      }
      return soloLi.get(v) ? `${prima}0` : m;
    });
  }

  Object.assign(P, { senzaTestiDiRete });
})(typeof globalThis !== 'undefined' ? globalThis : self);
