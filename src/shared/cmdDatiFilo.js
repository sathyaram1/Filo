// Parte di cmdClassify.js (#810.14, decisione D-26): il confine della cartella dati di Filo, dove stanno le chiavi. Un
// comando o un percorso che la tocca si ferma a ogni livello e anche dopo un OK; qui nessun livello, solo il sì o il no.
// La cartella e i suoi altri nomi li dà il main (services/datiFilo.js); prove: tests/unit/datiFiloConfine.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const {
    argomenti, dove, contesto, nomeNorm, JOLLY, SPOSTAMENTI, STAMPANO, STAMPANO_CARTELLA, SOLO_NOMI, LETTORI, programOf, dequote,
    mascheraSeparatori, rimettiSeparatori, famigliaDi, comeLaShell, cartellaDa, assolutoDi, qualeFind, lettureDi, filtroDelTubo,
    realeDi, combacia,
  } = P;

  // Le variabili di un percorso si sostituiscono con un segno prima di leggere il comando, e il valore torna dopo, parola per
  // parola: un valore con gli spazi («C:\Users\agenti AI») resta una parola sola.
  const SEGNO_A = '\uE0F0';
  const SEGNO_B = '\uE0F1';
  const SEGNO_RE = /\uE0F0(\d+)\uE0F1/g;
  const VARIABILE_RE = new RegExp([
    String.raw`\$\{env:([A-Za-z_]\w*)\}`, String.raw`\$env:([A-Za-z_]\w*)`, String.raw`%([A-Za-z_]\w*)%`, String.raw`\$\{([A-Za-z_]\w*)\}`,
    String.raw`\$([A-Za-z_]\w*)`, String.raw`\[(?:System\.)?Environment\]::GetEnvironmentVariable\(\s*['"]([A-Za-z_]\w*)['"][^)]*\)`,
    String.raw`\[(?:System\.)?Environment\]::GetFolderPath\(\s*['"]?(?:\[(?:System\.)?Environment\+SpecialFolder\]::)?(\w+)['"]?\s*\)`,
  ].join('|'), 'gi');
  // Le cartelle speciali di .NET che portano alla cartella dati o sopra di lei, col nome della variabile che le vale.
  const CARTELLE_SPECIALI = { applicationdata: 'APPDATA', localapplicationdata: 'LOCALAPPDATA', userprofile: 'USERPROFILE' };

  function conVariabili(testo, variabili) {
    const nomi = Object.keys(variabili || {});
    const valori = [];
    const segno = (nome) => {
      const k = nome && nomi.find((n) => n.toLowerCase() === nome.toLowerCase());
      if (k === undefined || !variabili[k]) return null;
      valori.push(String(variabili[k]));
      return `${SEGNO_A}${valori.length - 1}${SEGNO_B}`;
    };
    const out = String(testo).replace(VARIABILE_RE, (m, ...g) => {
      const speciale = g[6] ? CARTELLE_SPECIALI[g[6].toLowerCase()] : '';
      return segno(speciale || g.slice(0, 6).find(Boolean)) ?? m;
    });
    return { testo: out, ripristina: (s) => String(s).replace(SEGNO_RE, (m, i) => valori[+i] ?? m) };
  }

  // Un nome corto 8.3 di Windows (`AGENTI~1`, `APPLIC~1.JSO`) per il nome lungo `nome`: il disco non si chiede.
  function nomeCorto(corto, nome) {
    const m = /^([^~.\s]{1,6})~\d{1,6}(?:\.([^.]{1,3}))?$/.exec(corto);
    if (!m) return false;
    const pieno = nome.toUpperCase().replace(/\s+/g, '');
    const k = pieno.lastIndexOf('.');
    const base = (k > 0 ? pieno.slice(0, k) : pieno).replace(/\./g, '');
    if (!base.startsWith(m[1].toUpperCase())) return false;
    return !m[2] || (k > 0 && pieno.slice(k + 1).startsWith(m[2].toUpperCase()));
  }

  function stessoNome(pezzo, nome, c) {
    // Un flusso alternativo di NTFS (`storage.json::$DATA`) è lo stesso file.
    const s = c.win ? pezzo.replace(/:.*$/, '') : pezzo;
    if (JOLLY.test(s)) return combacia(s, nome, c);
    if (c.maiuscole ? nomeNorm(s) === nomeNorm(nome) : s === nome) return true;
    return c.win && nomeCorto(s, nome);
  }

  // Dove sta il punto `p` rispetto alla cartella `d`: 'dentro' (o lei), 'antenato' (la contiene), '' altrove.
  function relazione(p, d, c) {
    if (!p || typeof p !== 'object' || !d || String(p.radice).toLowerCase() !== String(d.radice).toLowerCase()) return '';
    for (let i = 0; i < d.segs.length; i++) {
      const s = p.segs[i];
      if (s === undefined) return 'antenato';
      if (s.includes('**')) return 'dentro';
      if (!stessoNome(s, d.segs[i], c)) return '';
    }
    return 'dentro';
  }

  const peggiore = (a, b) => (a === 'dentro' || b === 'dentro' ? 'dentro' : a || b);

  // Dove si montano i dischi degli altri computer: lì anche chiedere dove porta un percorso li contatta (#1499).
  const MONTAGGI = new Set(['volumes', 'net', 'mnt', 'media', 'run']);

  // Rispetto a tutti i nomi della cartella; una cartella dell'utente lì dentro (`dati.aperte`, la cartella Download
  // delle prove) resta sua.
  function rispettoAiDati(p, dati, c) {
    let r = '';
    for (const d of dati) r = peggiore(r, relazione(p, d, c));
    return r === 'dentro' && dati.aperte.some((a) => relazione(p, a, c) === 'dentro') ? '' : r;
  }

  // Con la sonda del main il punto vale anche per dove porta davvero: giunzioni, collegamenti, nomi corti. Si chiede al
  // disco solo sul disco della cartella dati, fuori dai montaggi.
  function relazioneVera(p, dati, c, sonda) {
    const r = rispettoAiDati(p, dati, c);
    if (r === 'dentro' || !sonda || !p || typeof p !== 'object') return r;
    if (!dati.some((d) => d.radice === p.radice) || (p.radice === '/' && MONTAGGI.has(String(p.segs[0] || '').toLowerCase()))) return r;
    return peggiore(r, rispettoAiDati(dove(realeDi(assolutoDi(p, c), c.win), { ...c, cwd: null }), dati, c));
  }

  // Le forme in cui una parola porta un percorso: intera, valore di un'opzione (`--file=x`, `-Path:x`, `if=x`, `-fx`),
  // in un elenco, dopo `@`, come `file://`, `\\?\C:\`, condivisione amministrativa `\\host\C$\`, `/c/` di Git Bash.
  function formeDi(parola, c) {
    const forme = new Set([parola]);
    const valore = /^[^=]*=(.+)$/.exec(parola) || /^-{1,2}[A-Za-z][\w-]*:(.+)$/.exec(parola) || /^-[A-Za-z]([~\\/.].+)$/.exec(parola);
    if (valore) forme.add(valore[1]);
    for (const f of [...forme]) for (const x of f.split(/[,;]/)) forme.add(x);
    for (const f of [...forme]) if (/\s/.test(f)) for (const x of f.split(/\s+/)) forme.add(x);
    const out = new Set();
    for (const f0 of forme) {
      let f = f0.replace(/^@/, '').trim();
      if (!f) continue;
      const url = /^file:\/\/(?:localhost)?(\/.*)$/i.exec(f);
      if (url) { try { f = decodeURIComponent(url[1]); } catch (_) { f = url[1]; } if (/^\/[A-Za-z]:/.test(f)) f = f.slice(1); }
      f = f.replace(/^(?:[\\/]{2}[?.]|[\\/]\?\?)[\\/](?=[A-Za-z]:)/, '');
      const condivisa = /^(?:[\\/]{2}[?.][\\/]UNC[\\/]|[\\/]{2})[^\\/]+[\\/]([A-Za-z])\$(?:[\\/](.*))?$/i.exec(f);
      if (condivisa) f = `${condivisa[1]}:\\${condivisa[2] || ''}`;
      out.add(f);
      if (c.win && /^\/[A-Za-z](\/|$)/.test(f)) out.add(`${f[1]}:\\${f.slice(3)}`);
    }
    return [...out];
  }

  function puntiDi(parola, c) {
    const out = [];
    for (const f of formeDi(parola, c)) {
      const r = dove(f, c);
      if (r && typeof r === 'object') out.push(r);
    }
    return out;
  }

  // Programmi che di una cartella guardano al più i nomi, o il testo che ricevono, senza scendere nell'albero: con una
  // cartella che contiene quella dei dati non la aprono. Tutti gli altri, anche quelli che non si conoscono, sì.
  const APRONO = new Set(['explorer', 'open', 'xdg-open', 'invoke-item', 'ii']);
  const TESTO = new Set(['tr', 'sed', 'awk', 'sort', 'uniq', 'wc', 'cut', 'test-path', 'resolve-path', 'convert-path', 'split-path',
    'join-path', 'select-object', 'select', 'sort-object', 'measure-object', 'measure', 'where-object', 'format-table', 'ft',
    'format-list', 'fl', 'format-wide', 'fw', 'out-string', 'get-date']);
  const CERCANO_DENTRO = new Set(['grep', 'findstr', 'select-string', 'sls', 'rg', 'git']);
  const ESEGUE_TROVATI = /^-(exec|execdir|ok|okdir|delete|fprint\w*|fls)$/;
  function scendeNellAlbero(pezzo, prog, parole, c) {
    if (CERCANO_DENTRO.has(prog) || (prog === 'find' && qualeFind(c) === 'windows')) {
      const l = lettureDi(pezzo, prog, c);
      return !l || l.some((x) => x.tipo === 'cartella');
    }
    if (prog === 'find') return qualeFind(c) !== 'posix' || parole.some((t) => ESEGUE_TROVATI.test(t));
    return !(SPOSTAMENTI.has(prog) || STAMPANO.has(prog) || STAMPANO_CARTELLA.has(prog) || APRONO.has(prog) || SOLO_NOMI.has(prog)
      || LETTORI.has(prog) || TESTO.has(prog));
  }

  // Le righe di un comando in sequenze di tubi; `parentesi`: anche gruppi, blocchi e sostituzioni fanno da confine.
  function tubiDi(riga, c, parentesi) {
    const m = mascheraSeparatori(riga, famigliaDi(c));
    const confine = parentesi ? /&&|\|\||[;&\r\n<>(){}`]/ : /&&|\|\||[;&\r\n<>]/;
    return m.split(confine).map((seq) => seq.split('|').map((s) => rimettiSeparatori(s).trim()).filter(Boolean)).filter((t) => t.length);
  }

  // La cartella dopo un `cd`: l'ultima parola che non è un'opzione. Se il `cd` può fallire vale anche la vecchia, come
  // per la shell; con la sonda del main una cartella che c'è prende il posto della vecchia (`cd progetto; rg x`).
  function dopoIlCd(parole, c) {
    const dest = parole.slice(1).filter((t) => t && !/^-/.test(t) && !/^\/[A-Za-z]$/.test(t)).pop();
    // `cd` da solo porta alla casa in sh e in PowerShell 7: vale come una cartella in più.
    if (!dest) return c.home && /^(cd|chdir|set-location|sl)$/i.test(parole[0] || '') ? { c: { ...c, cwd: c.home }, certa: false } : null;
    const r = cartellaDa(dove(dest, c));
    if (!r || r.rete || r.provider) return null;
    let certa = false;
    try { certa = typeof c.esiste === 'function' && c.esiste(assolutoDi(r, c)) === 'cartella'; } catch (_) { certa = false; }
    return { c: { ...c, cwd: r }, certa };
  }

  const CWD_MAX = 8;

  function rigaTocca(riga, c0, dati, sonda, ripristina, parentesi) {
    let cands = [c0];
    for (const tubo of tubiDi(riga, c0, parentesi)) {
      for (let k = 0; k < tubo.length; k++) {
        const pezzo = tubo[k];
        const prog = programOf(dequote(ripristina(pezzo)));
        const nuove = [];
        let restano = true;
        for (const cc of cands) {
          const qui = cc.cwd && !cc.cwd.rete && !cc.cwd.provider ? relazioneVera(cc.cwd, dati, cc, sonda) : '';
          if (qui === 'dentro' && !SPOSTAMENTI.has(prog)) return true;
          const parole = argomenti(pezzo, cc).map((a) => ripristina(a.testo));
          const punti = parole.flatMap((w) => puntiDi(w, cc));
          // Chi cerca dentro i file senza dire dove legge la cartella di lavoro (rg anche quando non si legge il resto).
          if (qui === 'antenato' && CERCANO_DENTRO.has(prog)) {
            const l = lettureDi(pezzo, prog, cc);
            if (l ? l.some((x) => x.tipo === 'cartella' && x.op === '.') : prog === 'rg') punti.push(cc.cwd);
          }
          let sopra = false;
          for (const p of punti) {
            const r = relazioneVera(p, dati, cc, sonda);
            if (r === 'dentro') return true;
            if (r === 'antenato') sopra = true;
          }
          if (sopra && (scendeNellAlbero(pezzo, prog, parole, cc) || !tubo.slice(k + 1).every((f) => filtroDelTubo(f, cc)))) return true;
          if (SPOSTAMENTI.has(prog)) {
            const n = dopoIlCd(parole, cc);
            if (n) nuove.push(n.c);
            if (n && n.certa) restano = false;
          }
        }
        if (nuove.length) cands = (restano ? cands.concat(nuove) : nuove).slice(0, CWD_MAX);
      }
    }
    return false;
  }

  // Il percorso scritto per intero da qualche parte nel comando, anche dentro una stringa che un'altra shell o un
  // interprete leggerà (`bash -c '…'`, `python -c "open('…')"`): la cartella, o le sue ultime due parti.
  function scrittaNelTesto(testo, ctx, c, dati) {
    const casa = String(ctx.home || '');
    let t = String(testo);
    if (casa) t = t.replace(/(^|[\s'"=(:,;|&<>@])~(?=[\\/]|$|[\s'"])/g, (m, a) => a + casa);
    const norma = (s) => {
      const x = s.replace(/["'`^]/g, '').replace(/[\\/]+/g, '/');
      return c.maiuscole ? x.toLowerCase() : x;
    };
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let tn = norma(t);
    for (const a of dati.aperte) tn = tn.replace(new RegExp(`${esc(norma(assolutoDi(a, c)))}(?=$|/|[^\\w.-])`, 'g'), '');
    for (const d of elencoDati(ctx)) {
      const dn = norma(d).replace(/\/+$/, '');
      const parti = dn.split('/').filter(Boolean);
      const aghi = [dn];
      if (parti.length >= 2) aghi.push(`/${parti.slice(-2).join('/')}`);
      for (const ago of aghi) {
        if (new RegExp(`${esc(ago)}${c.win ? '[ .]*' : ''}(?=$|/|[^\\w.-])`).test(tn)) return true;
      }
    }
    return false;
  }

  const elenco = (v) => (Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string' && x.trim());
  const elencoDati = (ctx) => elenco(ctx && ctx.datiFilo);
  const assoluti = (l, c) => l.map((x) => dove(x, { ...c, cwd: null })).filter((r) => r && typeof r === 'object' && r.segs.length);

  function datiDi(ctx, c) {
    const dati = assoluti(elencoDati(ctx), c);
    // Solo una cartella più in basso della cartella dati: una che la contiene (la casa) aprirebbe tutto.
    dati.aperte = assoluti(elenco(ctx.datiFiloAperte), c)
      .filter((a) => dati.some((d) => a.segs.length > d.segs.length && relazione(a, d, c) === 'dentro'));
    return dati;
  }

  // true se il comando tocca la cartella dati di Filo (`ctx.datiFilo`, uno o più nomi della stessa cartella; `ctx.variabili`
  // i valori delle variabili d'ambiente che portano un percorso). Senza la cartella nel contesto non si sa: false.
  function toccaDatiFilo(cmd, ctx) {
    if (typeof cmd !== 'string' || !cmd.trim() || !ctx || typeof ctx !== 'object') return false;
    const c0 = contesto(ctx);
    const dati = datiDi(ctx, c0);
    if (!dati.length) return false;
    const sonda = typeof ctx.esiste === 'function';
    const { testo, ripristina } = conVariabili(cmd, ctx.variabili);
    if (scrittaNelTesto(ripristina(testo), ctx, c0, dati)) return true;
    const righe = comeLaShell(testo, c0) || [testo];
    return righe.some((riga) => rigaTocca(riga, c0, dati, sonda, ripristina, true) || rigaTocca(riga, c0, dati, sonda, ripristina, false));
  }

  // Un percorso solo (un documento, una cartella da cercare, un file da aprire): 'dentro', 'antenato' o ''.
  function percorsoEDatiFilo(percorso, ctx) {
    if (typeof percorso !== 'string' || !percorso.trim() || !ctx || typeof ctx !== 'object') return '';
    const c = contesto(ctx);
    const dati = datiDi(ctx, c);
    if (!dati.length) return '';
    const { testo, ripristina } = conVariabili(percorso, ctx.variabili);
    let r = '';
    for (const p of puntiDi(ripristina(testo).trim(), c)) r = peggiore(r, relazioneVera(p, dati, c, typeof ctx.esiste === 'function'));
    return r;
  }

  Object.assign(P, { toccaDatiFilo, percorsoEDatiFilo });
})(typeof globalThis !== 'undefined' ? globalThis : self);
