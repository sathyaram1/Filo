// Parte di cmdClassify.js (#1908): cosa cancella per sempre un comando, per nome e per percorso, letto come lo legge la shell.
// Non decide il costo: serve al riquadro, che mostra i fatti dal disco. Quello che non si sa nominare si dichiara, mai si indovina.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    argomenti, dove, assolutoDi, contesto, mascheraSeparatori, rimettiSeparatori, famigliaDi, SPOSTAMENTI, CANCELLANO,
    ADMIN, LANCIATORI, senzaCommenti,
  } = P;

  // Svuotano un disco o il cestino intero: non hanno un file da nominare.
  const SENZA_FILE = new Set(['format', 'diskpart', 'clear-recyclebin']);
  const DAVANTI = new Set([...ADMIN, ...LANCIATORI]);
  // Le opzioni che prendono la parola dopo, programma per programma: `sudo -n` non ne prende, `nice -n` sì.
  const VALORE_CORTO = { sudo: 'ugpCDhrtTR', 'sudo-rs': 'ugpD', doas: 'uC', gsudo: 'u', run0: 'ugD', nice: 'n', ionice: 'cnpP', env: 'uC', timeout: 'ks', stdbuf: 'ioe', exec: 'a' };
  const VALORE_LUNGO = /^--(?:user|group|chdir|prompt|host|role|type|unset|adjustment|signal|kill-after|input|output|error|class|classdata)$/;
  // Prima del comando questi vogliono un numero: la durata, la maschera, la priorità.
  const PRIMA_UN_NUMERO = new Set(['timeout', 'taskset', 'chrt']);
  const PS_FILTRO = /^-(?:filter|include|exclude|stream)$/i;
  const PS_ALTRO_VALORE = /^-(?:erroraction|ea|credential)$/i;
  const CONFINE = /&&|\|\||[;|\r\n]|(?<![<>\d])&(?!>)/;
  const REDIREZIONE = /\d?&?>>?\s*(?:&\d|"[^"]*"|'[^']*'|[^\s;&|<>()]+)/g;
  const nomeDi = (t) => String(t || '').replace(/^.*[\\/]/, '').replace(/\.(?:exe|cmd|bat|ps1|com)$/i, '').toLowerCase();

  // Il comando che parte davvero, dietro chi lo lancia: { i, assegnate }, o { dentro } quando `su -c` e `runas` lo
  // prendono scritto in una parola sola.
  function dietroChiLancia(tok) {
    let i = 0;
    const assegnate = [];
    while (i < tok.length) {
      if (/^\w+=/.test(tok[i].testo)) { assegnate.push(tok[i].testo); i += 1; continue; }
      const chi = nomeDi(tok[i].testo);
      if (!DAVANTI.has(chi)) break;
      i += 1;
      if (chi === 'su') {
        const k = tok.findIndex((t, n) => n >= i && /^(?:-[a-z]*c|--command)$/.test(t.testo));
        const uguale = tok.slice(i).map((t) => /^--command=([\s\S]+)$/.exec(t.testo)).find(Boolean);
        return { dentro: uguale ? uguale[1] : k >= 0 && tok[k + 1] ? tok[k + 1].testo : '', altrove: tok.slice(i).some((t) => /^(?:-|-l|--login)$/.test(t.testo)) };
      }
      if (chi === 'runas') return { dentro: tok.slice(i).filter((t) => !t.testo.startsWith('/')).map((t) => t.testo).join(' '), altrove: true };
      while (i < tok.length && tok[i].testo.startsWith('-') && tok[i].testo !== '-') {
        const o = tok[i].testo;
        i += 1;
        if (o === '--') break;
        const lettere = VALORE_CORTO[chi] || '';
        if (VALORE_LUNGO.test(o) || (/^-[A-Za-z]+$/.test(o) && lettere.includes(o[o.length - 1]))) i += 1;
      }
      if (PRIMA_UN_NUMERO.has(chi)) i += 1;
    }
    return { i, assegnate };
  }

  // Un nome con un jolly solo in fondo si conta sul disco: { cartella, modello, cosa }. Altrove non si sa quali prende.
  function jollyDi(uno, prog, opzioni, c) {
    const sep = c.win ? /^(.*[\\/])?([^\\/]+)$/ : /^(.*\/)?([^/]+)$/;
    const m = sep.exec(uno);
    if (!m || /[[\]{}]/.test(uno) || /[*?]/.test(m[1] || '')) return null;
    if (/^(?:rmdir|rd|deltree)$/.test(prog) || opzioni.some((o) => /^\/s$/i.test(o))) return null;
    const r = dove(m[1] || '.', c);
    if (!r || typeof r !== 'object') return null;
    const ps = c.win && c.shell !== 'cmd' && !/^(?:sh|bash)$/.test(c.shell);
    const tutto = ps || opzioni.some((o) => /^-[A-Za-z]*[rR]|^--recursive$/.test(o));
    return { cartella: assolutoDi(r, c), modello: m[2], cosa: tutto ? 'tutto' : 'file', maiuscole: !!c.maiuscole, nascosti: !!c.win && !/^(?:sh|bash)$/.test(c.shell) };
  }

  // { bersagli: [{ nome, percorso, jolly }], completo }: `percorso` è '' quando dal comando non si sa dove sta (una cartella
  // ignota, un altro computer); `completo` è false se cancella anche qualcosa che il comando non nomina.
  function bersagliCancellati(cmd, ctx, cancella) {
    const out = [];
    const visti = new Set();
    let completo = true;
    const scorri = (testoCmd, c0, profondita) => {
      let c = c0;
      const pulito = senzaCommenti(testoCmd, famigliaDi(c));
      if (pulito === null) completo = false;
      for (const pezzo of mascheraSeparatori(pulito === null ? String(testoCmd || '').replace(/(^|\s)#[^\r\n]*/g, '$1') : pulito, famigliaDi(c)).split(CONFINE)) {
        const raw = rimettiSeparatori(pezzo).replace(REDIREZIONE, ' ').trim();
        if (!raw) continue;
        const tok = argomenti(raw, c);
        const { i = 0, dentro = null, altrove } = dietroChiLancia(tok);
        if (dentro !== null) {
          if (dentro && profondita < 3) scorri(dentro, altrove ? { ...c, cwd: null } : c, profondita + 1);
          else if (cancella(raw)) completo = false;
          continue;
        }
        const prog = tok[i] ? nomeDi(tok[i].testo) : '';
        if (SPOSTAMENTI.has(prog)) {
          const meta = tok.slice(i + 1).find((t) => !t.testo.startsWith('-'));
          const r = meta && !meta.variabile && prog !== 'popd' ? dove(meta.testo, c) : null;
          c = { ...c, cwd: r && typeof r === 'object' ? r : null };
          continue;
        }
        if (!CANCELLANO.has(prog) || SENZA_FILE.has(prog)) {
          if (cancella(raw)) completo = false;
          continue;
        }
        let trovati = 0;
        let finiteLeOpzioni = false;
        const opzioni = tok.slice(i + 1).map((t) => t.testo).filter((t) => /^-/.test(t) || (c.win && /^\/[a-z?](?::\S*)?$/i.test(t)));
        for (let k = i + 1; k < tok.length; k++) {
          const { testo, variabile, ignoto } = tok[k];
          if (!testo) continue;
          if (!finiteLeOpzioni && testo === '--') { finiteLeOpzioni = true; continue; }
          if (!finiteLeOpzioni && testo.startsWith('-')) {
            if (PS_FILTRO.test(testo)) { completo = false; k += 1; } else if (PS_ALTRO_VALORE.test(testo)) k += 1;
            continue;
          }
          if (c.win && /^\/[a-z?](?::\S*)?$/i.test(testo)) continue;
          for (const uno of c.win && c.shell !== 'cmd' ? testo.split(',') : [testo]) {
            const nome = uno.replace(/[\\/]+$/, '').split(c.win ? /[\\/]/ : /\//).pop();
            if (!nome || /^\.+$/.test(nome) || variabile || ignoto || /[`]|\$\(/.test(uno)) { completo = false; continue; }
            const conJolly = /[*?[\]{}]/.test(uno);
            const jolly = conJolly ? jollyDi(uno, prog, opzioni, c) : null;
            if (conJolly && !jolly) completo = false;
            const r = conJolly ? null : dove(uno, c);
            const percorso = r && typeof r === 'object' ? assolutoDi(r, c) : '';
            const chiave = percorso || (jolly ? `${jolly.cartella}\u0000${jolly.modello}` : uno);
            trovati += 1;
            if (!visti.has(chiave)) { visti.add(chiave); out.push({ nome, percorso, ...(jolly ? { jolly } : {}) }); }
          }
        }
        if (!trovati) completo = false;
      }
    };
    scorri(cmd, contesto(ctx), 0);
    return { bersagli: out, completo: completo && out.length > 0 };
  }

  Object.assign(P, { bersagliCancellati, dietroChiLancia, CONFINE_COMANDI: CONFINE, REDIREZIONE_USCITA: REDIREZIONE, nomeDelProgramma: nomeDi });
})(typeof globalThis !== 'undefined' ? globalThis : self);
