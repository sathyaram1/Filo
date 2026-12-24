// Parte di cmdClassify.js (#3599): cosa, in un comando che scarica (curl, wget, Invoke-WebRequest), è un testo mandato al
// sito o stampato e non un file. Lo usa solo il confine della cartella dati (cmdDatiFilo.js), che senza legge `%{http_code}`
// e `*/*` come jolly e ferma un download pubblico. Prove: tests/unit/datiFiloDownload.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    famigliaDi, valoreDiRete, opzioneDiRete, rigaDiRete, paroleIncerte, DI_RETE, TIPO_DI_RETE, PROGRAMMA_DI_RETE, PRIMA_DEL_PROGRAMMA, lanciatoDa,
  } = P;

  // Oltre ai file che l'opzione nomina (cmdOpzioniRete.js): uno splat di PowerShell, un'altra opzione, un file scritto come
  // indirizzo, una variabile di percorso già segnata si misurano.
  const NON_TESTO = /^\s*(?:[@-]|file:)|[\uE0F0\uE0F1]/i;
  // Con queste il programma ristampa ciò che manda (`curl -v`, `--trace`, `wget -d`).
  const RISTAMPA = { curl: /\s["']?-(?:[A-Za-z#]*v|-(?:v|tr|std|li))/, wget: /\s["']?-(?:[A-Za-z]*d|-d)/ };
  // Un nome ridefinito (`curl() { cat "$2"; }`) non è più quel programma.
  const RIDEFINITO = /\b(?:function|doskey|alias|sal|nal|param|gv|get-variable|(?:new|set)-(?:alias|item))\b|\b(?:alias|function|variable):|\b(?:curl|wget)(?:\.exe)?['"]?\s*\(\s*\)/i;
  // In sh gli argomenti del comando di prima tornano da qui: lì ogni testo può diventare un percorso.
  const RIUSA = /\$\{?_(?!\w)|![$*!:^]|\bBASH_[A-Z]|\b(?:hash|fc)\b/;

  // La riga senza quei testi, al loro posto `0`. Toglie solo ciò che legge con certezza: al primo dubbio (una virgoletta
  // spaiata o dopo un escape, una stringa che si espande) la riga, o il valore, resta com'era e si misura.
  function senzaTestiDiRete(riga, c) {
    const fam = famigliaDi(c);
    if (fam === 'tutte' || !DI_RETE.test(riga) || RIDEFINITO.test(riga)) return riga;
    const r = conStringheSemplici(riga, fam);
    if (fam === 'posix' ? /\$['"]/.test(r) || RIUSA.test(r) : /\\"|`['"]|\^"|--%|\$[$^]/.test(r)) return riga;
    const calma = rigaDiRete(fam === 'ps' ? senzaTabelle(r) : r, fam);
    const s = calma ?? (fam === 'ps' ? senzaTabelle(senzaBlocchi(r)) : r);
    return /\b(?:curl|wget)\b/i.test(s) ? senzaValori(s, fam, calma != null) : s;
  }

  // Le stringhe scritte in modo complicato ma dal valore certo, riscritte semplici: `$'%{http_code}\n'`, `"codice: $(…)"`,
  // e il JSON con le virgolette dentro le virgolette (`"{\"a\": 1}"`). Quelle dal valore incerto restano com'erano.
  const STRINGHE_SH = /'[^']*'|"(?<prima>[^"\\$`]*)\$\((?<dentro>(?:[^()"'`\\]|"[^"\\`()]*"|'[^'()]*'){0,1500})\)(?<dopo>[^"\\$`]*)"|"(?:[^"\\]|\\[\s\S])*"|\$'(?<ansi>(?:[^'\\\r\n]|\\[nrt"\\])*)'|\\[\s\S]/g;
  const STRINGHE_WIN = { ps: /'[^'\r\n]*'|"(?:[^"\\\r\n]|\\.)*"/g, cmd: /"(?:[^"\\\r\n]|\\.)*"/g };
  function conStringheSemplici(riga, fam) {
    if (fam === 'posix') {
      const fra = (x) => (x ? `"${x}"` : '');
      return riga.replace(STRINGHE_SH, (...a) => {
        const g = a[a.length - 1];
        if (g.dentro !== undefined) return `${fra(g.prima)}$(${g.dentro})${fra(g.dopo)}`;
        return g.ansi === undefined ? a[0] : `'${g.ansi.replace(/\\[nrt]/g, ' ').replace(/\\(.)/g, '$1')}'`;
      });
    }
    if (!riga.includes('\\"')) return riga;
    // Fra due `\"` la shell è fuori dalle virgolette: lì solo lettere, mai uno spazio (in PowerShell) o un separatore.
    const fuori = fam === 'ps' ? /^(?:%\{\w+\}|[\w.:/+-])*$/ : /^(?!.*\s[-/])(?:%\{\w+\}|[\w.:/+ -])*$/;
    return riga.replace(STRINGHE_WIN[fam], (s) => {
      const parti = s[0] === '"' ? s.slice(1, -1).split('\\"') : [s];
      return parti.length > 1 && parti.length % 2 && parti.every((p, i) => !(i % 2) || fuori.test(p)) ? `"${parti.join('0')}"` : s;
    });
  }

  // `calma`: la riga di rigaDiRete, dove nessuno riusa ciò che un download stampa.
  function senzaValori(riga, fam, calma) {
    const posix = fam === 'posix';
    const doppie = posix ? String.raw`"(?:[^"\\\r\n]|\\.)*"` : String.raw`"[^"\r\n]*"`;
    const singole = fam === 'cmd' ? '' : String.raw`|'[^'\r\n]*'`;
    const nuda = String.raw`${posix ? String.raw`\\.|\{\}|` : ''}[^\s"${fam === 'cmd' ? '' : "'"}${posix ? '\\\\' : ''}\u0060;|&<>(){}]`;
    const continua = { posix: String.raw`\\\r?\n`, ps: String.raw`\u0060\r?\n`, cmd: String.raw`\^\r?\n` }[fam];
    const TOKEN = new RegExp(String.raw`(?<spazio>(?:${continua}|[^\S\r\n])+)|(?<parola>(?:${doppie}${singole}|%\{\w+\}|${nuda})+)|(?<segno>[\s\S])`, 'g');
    const CHIUSA = new RegExp(`^(?:${doppie}${singole})$`);
    const FRA_VIRGOLETTE = new RegExp(`${doppie}${singole}`, 'g');
    const apre = fam === 'cmd' ? /[|&\r\n()]/ : /[;|&\r\n({]/;
    const senza = (p) => p.replace(fam === 'cmd' ? /"/g : /["']/g, '');
    // Il valore di un'opzione come si misura: quello che nomina un file, o che non è di certo suo, resta; un testo no.
    const valoreMisurato = (nome, parola) => {
      const v = senza(parola);
      const regola = valoreDiRete(prog, nome, v);
      if (!regola) return grezza(parola);
      // Il file nominato dentro il valore (`a=b;headers=@x`) si scrive anche da solo: chi misura non sa leggere le opzioni.
      const { file } = regola;
      if (dubbio || file.length || NON_TESTO.test(v)) return [parola, ...file.map((f) => `"${f.replace(/\\+$/, '')}"`)].join(' ');
      if (calma) return '0';
      // `` `n `` in una stringa di PowerShell è un a capo.
      const espande = parola[0] !== '\'' && /[$`]/.test(fam === 'ps' ? parola.replace(/`[nrt0]/g, '') : parola);
      const jolly = !CHIUSA.test(parola) && /[*?[\]~{}\\]/.test(parola.replace(FRA_VIRGOLETTE, '').replace(/%\{\w+\}/g, ''));
      if (espande || jolly) return parola;
      return nome === '-w' || nome === '--write-out' || RISTAMPA[prog].test(riga) ? `"${stampato(v)}"` : '0';
    };
    // Ciò che `-w` stampa, che un altro comando può aprire o eseguire (`cat $(curl -w '…')`, `curl -w '…' | sh`): si misura,
    // senza i segnaposto, i tipi MIME e la punteggiatura che non fanno un percorso.
    const stampato = (v) => v.replace(/%\{\w+\}|\\[nrt]|`[nrt0]/g, ' ').split(/(\s+)/)
      .map((p) => (/^[\\/|,:;.-]+$/.test(p) || (/\*\//.test(p) && p.split(',').every((x) => !x || TIPO_DI_RETE.test(x))) ? '0' : /[\\/]/.test(p) ? p : p.replace(/[{}]/g, '0')))
      .join('').replace(/\\$/, '0');
    const incerta = paroleIncerte(riga, fam);
    // curl mette al posto di `#1` in `-o` un pezzo dell'indirizzo, che fra graffe può essere un percorso.
    const PEZZO = /\{[^{}\s]*[\\/][^{}\s]*\}/.test(riga) ? '**' : '*';
    const grezza = (parola) => (prog === 'curl' ? parola.replace(/#\d/g, PEZZO) : parola);
    // Da una parola che non si sa a chi tocchi in poi, le parole del comando si misurano tutte.
    let dubbio = false;
    let out = '';
    let prog = null; // null: qui comincia un comando; '' un altro programma
    let attesa = ''; // l'opzione di cui la prossima parola è il valore
    let rivolto = false; // appena dopo `>` o `<`
    for (const m of riga.matchAll(TOKEN)) {
      const { spazio, parola, segno } = m.groups;
      if (spazio) {
        // Una riga continuata senza uno spazio attacca le due parole.
        if (!/[^\S\r\n]/.test(spazio)) dubbio = true;
        out += /\n/.test(spazio) ? ' ' : spazio;
        continue;
      }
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
        const p = lanciatoDa(out) ? (PROGRAMMA_DI_RETE.exec(d) || [])[1] : '';
        if (p || !PRIMA_DEL_PROGRAMMA[fam].test(d)) prog = p ? p.toLowerCase() : '';
        dubbio = false;
        // Il `/c` di `cmd /c curl` si leggerebbe come il disco C.
        if (p && fam !== 'posix') out = out.replace(/(^|[^\w.\\/-])cmd(?:\.exe)?\s+\/c\s+$/i, '$1');
        // Il segnaposto dichiarato a xargs (`-I{}`): chi lo usa come percorso lo scrive più avanti.
        out += fam === 'posix' && /^(?:-I)?\{\}$/.test(d) ? d.replace('{}', '0') : parola;
        continue;
      }
      // Il `2` di `2>x` non è una parola del comando.
      if (/^(?:\d+|\*)$/.test(parola) && /[<>]/.test(riga[m.index + parola.length] || '')) { out += parola; continue; }
      const indirizzo = !attesa && /^["']?https?:\/\/[^\s"'`$]*["']?$/i.test(parola);
      const o = attesa || indirizzo ? null : opzioneDiRete(prog, parola);
      dubbio = dubbio || (o ? !o.certa : false) || (indirizzo ? fam !== 'posix' && incerta(parola, true) : incerta(parola, !!attesa || !!o));
      // Col valore attaccato l'opzione si legge lo stesso: `-sT.config/x`, staccato, si misura come un percorso.
      if (dubbio && !(o && o.da > 0)) { out += grezza(parola); attesa = ''; continue; }
      if (attesa) {
        out += valoreDiRete(prog, attesa, '') ? testo(attesa, parola) : grezza(parola);
        attesa = '';
        continue;
      }
      if (indirizzo) { out += '0'; continue; }
      if (o && o.attende) attesa = o.nome;
      if (!o || o.da < 0) { out += grezza(parola); continue; }
      const valore = parola.slice(o.da);
      out += `${parola.slice(0, o.da)}${/^--/.test(parola) ? '' : ' '}${!dubbio && valoreDiRete(prog, o.nome, '') ? testo(o.nome, valore) : grezza(valore)}`;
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
  const TESTO_PS = new RegExp(String.raw`(\s(?:${INTESTAZIONI}|-(?:body|useragent|contenttype)(?::|\s)\s*))(?:${TABELLA}|${STRINGA})`, 'gi');
  const ASSEGNATA = new RegExp(String.raw`(\$(\w+)\s*=\s*)${TABELLA}`, 'g');
  function senzaTabelle(riga) {
    const soloLi = new Map();
    return riga.replace(TESTO_PS, (m, prima) => `${prima}0`).replace(ASSEGNATA, (m, prima, v) => {
      if (!soloLi.has(v)) {
        // Il parametro `-Headers` non è un uso di `$headers`.
        const usi = riga.match(new RegExp(String.raw`(?<!\s-)\b${v}\b`, 'gi')).length;
        const buoni = (riga.match(new RegExp(String.raw`\s${INTESTAZIONI}\$${v}(?![\w.[:])`, 'gi')) || []).length;
        soloLi.set(v, usi === buoni + 1);
      }
      return soloLi.get(v) ? `${prima}0` : m;
    });
  }

  Object.assign(P, { senzaTestiDiRete });
})(typeof globalThis !== 'undefined' ? globalThis : self);
