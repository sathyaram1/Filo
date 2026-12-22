// Dove un comando del terminale va in rete e cosa ci porta (#2293), per la porta delle uscite (urlExfil.js) e per la classe
// di quello che stampa. Se chiedere lo decide la porta. I programmi e le loro opzioni stanno in cmdOpzioniRete.js.
// Prove: tests/unit/comandoVersoLaRete.test.mjs, tests/unit/testoDeiSitiNelTurno.test.mjs, tests/unit/comandoFonte.test.mjs.
(function (global) {
  'use strict';

  // Un nome che finisce con un'estensione di file non è un sito, salvo che l'estensione sia anche un dominio vero (.zip, .sh).
  const ESTENSIONI = /^(?:gz|tgz|bz2|xz|zip|tar|7z|rar|json|txt|md|log|csv|xml|html?|js|mjs|ts|py|sh|ps1|bat|exe|msi|dmg|deb|rpm|pdf|png|jpe?g|gif|iso|conf|ini|ya?ml|toml)$/i;
  const MAX_INDIRIZZI_COMANDO = 50;
  // Sotto, un numero da solo è una quantità o una porta (`-n 1000`, `8000`): come indirizzo sarebbe 0.x.y.z, che non esiste.
  const PRIMO_IP = 16777216;

  function comeUrl(arg) {
    // Lo schema con quante barre vuole (`http:/sito`), e la forma di git e scp (`sito:percorso`) quando l'URL non regge.
    let s = String(arg).replace(/^([a-z][a-z0-9+-]+):\/+/i, (m, schema) => (/^file$/i.test(schema) ? m : ''));
    if (/^file:/i.test(s)) return null;
    let u = null;
    let scp = null;
    try { u = new URL(`http://${s}`); } catch (_) {
      scp = /^((?:[^\s@/:]+@)?[^\s@/:[\]]+):(.*)$/.exec(s);
      if (scp) s = `${scp[1]}/${scp[2]}`;
      try { u = scp ? new URL(`http://${s}`) : null; } catch (_) { u = null; }
    }
    return u && { u, s, scp: !!scp };
  }
  const ETICHETTA = /^[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?$/;

  // Il sito che una parola qualunque di un programma di rete contatta, letto come lo legge il programma (#2293): l'URL del
  // web normalizza le forme di un IPv4 (`0313.0.0161.5`, `0xcb007105`) e i domini internazionali. `null` se non è un sito.
  function sitoDellArgomento(arg, tld) {
    const letto = comeUrl(arg);
    if (!letto) return null;
    const { u, s, scp } = letto;
    const host = u.hostname;
    const nome = s.replace(/^[^@/?#]*@/, '');
    const conAltro = scp || /[/?#]/.test(nome) || !!u.port || nome.includes('@') || s !== nome;
    if (/^\[.*\]$/.test(host)) return u.href;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const parti = nome.replace(/[:/?#].*$/, '').split('.');
      const scritto = parti.some((p) => /^0x/i.test(p) || /^0\d/.test(p));
      const valori = parti.map((p) => Number(p));
      if (parti.length === 1) return host.startsWith('0.') ? null : u.href;
      // Di due parti può essere un numero con la virgola (`1.5`): è un IP se lo dice il resto (`8.8/x`, `203.7369989`).
      return parti.length >= 3 || scritto || conAltro || valori[1] > 255 ? u.href : null;
    }
    const etichette = host.replace(/\.$/, '').split('.');
    if (etichette.length < 2 || !etichette.every((e) => ETICHETTA.test(e))) return null;
    const ultima = etichette[etichette.length - 1];
    if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/.test(ultima)) return null;
    if (conAltro || !tld || tld(ultima)) return u.href;
    // Senza percorso né porta, un nome che non finisce con un dominio vero è un file (`archivio.tar.gz`) o un nome finto.
    return etichette.length >= 3 && !ESTENSIONI.test(ultima) ? u.href : null;
  }

  // Dove il programma si aspetta di sicuro un indirizzo (un argomento di curl) ogni nome di computer è un sito, anche di
  // una parola sola. `null` = non si sa leggere, e chi giudica fa chiedere: un gruppo di curl (`raccolt{a}.com`), spazi.
  function sitoCerto(arg) {
    if (/\s/.test(arg) || /^[^/?#]*[{}[\]]/.test(arg.replace(/^\w+:\/+/, '').replace(/^(?:[^@/?#[\]{}]*@)?\[[0-9a-f:.]+\]/i, ''))) return null;
    const letto = comeUrl(arg);
    if (!letto) return null;
    const host = letto.u.hostname;
    if (/^\[.*\]$/.test(host)) return letto.u.href;
    return host.replace(/\.$/, '').split('.').every((e) => ETICHETTA.test(e)) ? letto.u.href : null;
  }

  // La barra rovescia la toglie la shell di Mac e Linux (`raccolta\.com`); su Windows resta: si provano le due letture,
  // e vince quella che dà un sito intero.
  function leggiSito(parola, leggi) {
    let ripiego = null;
    for (const forma of new Set([parola, parola.replace(/\\(.)/g, '$1')])) {
      const sito = leggi(forma);
      if (!sito) continue;
      const url = sito.endsWith('/') && !/\/$/.test(forma) ? sito.slice(0, -1) : sito;
      if (/^https?:\/\/(?:[^@/?#]*@)?(?:\[|[^/?#:]+\.[^/?#:.])/.test(url)) return url;
      ripiego = ripiego || url;
    }
    return ripiego;
  }

  // Il comando diviso nei pezzi che la shell lancia uno per uno. Un separatore fra virgolette o dopo un escape è testo, una
  // redirezione se ne va col suo file, un sotto-comando (`$(…)`) diventa un pezzo a sé e lascia al suo posto una variabile.
  // `aperta`: una virgoletta non si chiude, e le parole del pezzo non sono certe.
  function dividi(s, come, prof = 0) {
    const { posix, cmd, ps, ignota } = come;
    const pezzi = [];
    let cur = '';
    let q = '';
    const chiudi = (aperta = false) => { if (cur.trim()) pezzi.push({ testo: cur, aperta }); cur = ''; };
    // Oltre una certa profondità il pezzo non si legge più, ma la variabile al suo posto resta: chi lo usa fa chiedere.
    const sotto = (da, fine) => { if (prof < 20) for (const p of dividi(s.slice(da, fine), come, prof + 1)) pezzi.push(p); cur += '$_SOTTO'; };
    const fineGruppo = (i) => {
      let n = 1;
      for (let k = i; k < s.length; k++) if (s[k] === '(') n += 1; else if (s[k] === ')' && !--n) return k;
      return s.length;
    };
    const letterale = (ch) => (ch === '"' ? '\'"\'' : /[\s|;&<>()'^`]/.test(ch) ? `"${ch}"` : ch);
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      const dopo = s[i + 1];
      const espande = !q || q === '"';
      if (posix && espande && ch === '\\' && dopo !== undefined) { if (dopo !== '\n') cur += ch + dopo; i += 1; continue; }
      if (posix && !q && ch === '$' && dopo === '\'') {
        let k = i + 2;
        while (k < s.length && s[k] !== '\'') k += s[k] === '\\' ? 2 : 1;
        cur += s.slice(i, k + 1);
        i = k;
        continue;
      }
      if (!cmd && espande && ch === '$' && dopo === '(') { const f = fineGruppo(i + 2); sotto(i + 2, f); i = f; continue; }
      if (posix && espande && ch === '`') { const f = s.indexOf('`', i + 1); sotto(i + 1, f < 0 ? s.length : f); i = f < 0 ? s.length : f; continue; }
      if ((ps || ignota) && espande && ch === '`') {
        if (dopo !== undefined && dopo !== '\n') cur += !q ? letterale(dopo) : dopo === '"' ? '"\'"\'"' : dopo;
        i += 1;
        continue;
      }
      if (q) { cur += ch; if (ch === q) q = ''; continue; }
      if ((cmd || ignota) && ch === '^') { if (dopo !== undefined && dopo !== '\n') cur += letterale(dopo); i += 1; continue; }
      if (ch === '"' || (ch === '\'' && !cmd)) { q = ch; cur += ch; continue; }
      if (ch === '#' && (posix || ps) && /(?:^|\s)$/.test(cur)) { while (i + 1 < s.length && s[i + 1] !== '\n') i += 1; continue; }
      if (ch === '<' || ch === '>' || (ch === '&' && dopo === '>')) {
        if (dopo === '(') { chiudi(); i += 1; continue; }
        cur = `${cur.replace(/(^|\s)[\d*]$/, '$1')} `;
        while (/[<>&|]/.test(s[i + 1] || '')) i += 1;
        while (/[ \t]/.test(s[i + 1] || '')) i += 1;
        for (let v = ''; i + 1 < s.length && (v || !/[\s|;&()<>]/.test(s[i + 1])); i += 1) {
          const x = s[i + 1];
          if (v) { if (x === v) v = ''; } else if (x === '"' || x === '\'') v = x;
        }
        continue;
      }
      if (/[|;&\r\n()]/.test(ch)) { chiudi(); continue; }
      cur += ch;
    }
    chiudi(!!q);
    return pezzi;
  }

  // Un file del computer scritto come indirizzo. `file://altro-computer/…` invece su Windows ne contatta uno.
  const FILE_LOCALE = /^file:(?:\/\/(?:localhost|127\.0\.0\.1)?)?\/(?![\\/])|^file:\/\/[a-z][:|]/i;
  const SOLO_CON_SCHEMA = new Set(['certutil', 'bitsadmin', 'start-bitstransfer']);
  // I parametri di Invoke-WebRequest, che PowerShell 5 chiama curl: letti come opzioni di curl sarebbero del testo mandato.
  const PARAMETRI_PS = /^-(?:uri|usebasicparsing|usedefaultcredentials)$/i;
  const PARAMETRI_PS_COL_VALORE = /^-(?:method|timeoutsec|maximumredirection)$/i;

  // La lettura intera di un comando: { indirizzi, rete (un pezzo contatta la rete), illeggibile (contatta un posto che non
  // si sa leggere), testi (quello che un server riceve oltre all'indirizzo) }.
  function leggi(action) {
    const a = action && typeof action === 'object' ? action : {};
    const comando = [a.comando, a.command, a.cmd].filter((v) => typeof v === 'string').join('\n');
    const esito = { indirizzi: [], rete: false, illeggibile: false, testi: [] };
    // Oltre il tetto non si giudicano uno per uno: un sito in fondo alla fila non deve passare senza chiedere.
    const metti = (u) => {
      if (esito.indirizzi.includes(u)) return;
      if (esito.indirizzi.length < MAX_INDIRIZZI_COMANDO) esito.indirizzi.push(u); else esito.illeggibile = true;
    };
    // Ogni schema porta a un altro computer (ftp, ws, git, smb…) salvo quello dei file: si giudica come la sua forma web,
    // con sito, nome utente e percorso, perché le regole degli indirizzi conoscono solo quella (#2293).
    const conSchema = (u) => {
      const s = /^([a-z][a-z0-9+.-]*):\/\//i.exec(u);
      if (!s || s[1].length < 2 || /^file$/i.test(s[1])) return;
      metti(/^https?$/i.test(s[1]) ? u : `http://${u.slice(s[0].length)}`);
    };
    // Fra virgolette un indirizzo tiene anche gli spazi; una virgoletta a metà parola (`h"ttps://`) la shell la toglie.
    const resto = comando.replace(/[\^`]/g, '')
      .replace(/(?<![a-z0-9+.-])(["'])\s*([a-z][a-z0-9+.-]*:\/\/[^"']*?)\s*\1/gi, (_m, _q, u) => { conSchema(u); return ' '; })
      .replace(/["']/g, '')
      .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s<>()|;]+/gi, (m) => { conSchema(m); return ' '; });
    if (!global.SN_CMD_CLASSIFY && typeof require === 'function') { try { require('./cmdClassify.js'); } catch (_) { /* resta la regola larga qui sotto */ } }
    const C = global.SN_CMD_CLASSIFY && global.SN_CMD_CLASSIFY.perLaRete && global.SN_CMD_CLASSIFY.perLaRete();
    const tld = global.SN_STESSO_SITO && global.SN_STESSO_SITO.dominioDiPrimoLivello;
    // Senza il classificatore non si sa quali parole lancino un programma: ogni comando conta come uno di rete.
    if (!C) {
      esito.rete = true;
      for (const p of resto.split(/[\s<>()|;&,]+/)) { const sito = p && !p.startsWith('-') && leggiSito(p, (x) => sitoDellArgomento(x, tld)); if (sito) metti(sito); }
      return esito;
    }
    const N = global.SN_URL_NAV;
    const qui = (url) => !!(N && N.restaSulComputer && N.restaSulComputer(url));

    // Dopo curl e wget ogni argomento è un indirizzo: uno che non si legge è un sito che non si sa dire.
    function certo(parola, tieni) {
      const t = parola.testo.trim();
      if (!t) return false;
      if (parola.variabile || parola.ignoto) { esito.illeggibile = true; return true; }
      if (/^file:/i.test(t)) { if (FILE_LOCALE.test(t)) return false; esito.illeggibile = true; return true; }
      const schema = /^[a-z][a-z0-9+.-]*:\/\//i.test(t);
      // `https://sito\@altro`: ogni programma ci legge un computer diverso.
      if (schema && /^[^/]*\/+[^/?#]*\\/.test(t)) { esito.illeggibile = true; return true; }
      const url = leggiSito(t, sitoCerto);
      if (!url) { esito.illeggibile = true; return true; }
      if (/^http:\/\/0\./.test(url) && /^\d+$/.test(t)) return false;
      if (qui(url)) return false;
      if (schema) conSchema(t); else tieni(url);
      return true;
    }

    function scaricatore(prog, parole) {
      const args = [];
      for (let i = 0; i < parole.length; i++) {
        if (PARAMETRI_PS.test(parole[i].testo)) continue;
        if (PARAMETRI_PS_COL_VALORE.test(parole[i].testo) && /^(?:\d+|get|head|post|put|patch|delete|options)$/i.test((parole[i + 1] || {}).testo || '')) { i += 1; continue; }
        args.push(parole[i]);
      }
      const testi = [];
      let fuori = false;
      for (const o of C.opzioni(prog, args.map((p) => p.testo))) {
        if (o.arg != null) fuori = certo(args[o.i], metti) || fuori;
        else if (/^expand-/.test(o.nome)) { esito.illeggibile = true; fuori = true; } else if (o.classe === 'sito') fuori = certo({ ...args[o.i], testo: o.valore }, metti) || fuori;
        else if (o.classe === 'testo' && o.valore.trim()) testi.push({ opzione: o.nome, valore: o.valore });
      }
      if (fuori) esito.testi.push(...testi);
    }

    // `utente@sito:percorso`: i due punti prima di ogni barra, e non una lettera di disco. Il resto è un percorso, un remoto
    // già salvato o un ramo (`main:main`), che non è un indirizzo nuovo.
    function sitoDiGit(parola, primo) {
      const t = parola.testo;
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) { if (!/^file:/i.test(t)) conSchema(t); return !/^file:/i.test(t); }
      const m = /^([^/\\:]*(?:\[[^\]]*\])?[^/\\:]*):(?![\\/]{2})/.exec(t);
      if (!m || (/^[a-z]$/i.test(m[1]) && /^[\\/]/.test(t.slice(2)))) return false;
      // Dopo il primo argomento ci sono i rami: `v1.2:v1.2` e `rilascio.nuovo:main` non hanno un dominio vero né un utente.
      if (!primo && !m[1].includes('@') && tld && !tld(m[1].split('.').pop())) return false;
      const url = parola.variabile || parola.ignoto ? null : leggiSito(t, primo ? sitoCerto : (x) => sitoDellArgomento(x, tld));
      if (url) { metti(url); return true; }
      if (!primo) return false;
      esito.illeggibile = true;
      return true;
    }
    function git(parole) {
      const k = C.indiceGit(parole.map((p) => p.testo));
      const sub = String((parole[k] || {}).testo || '').toLowerCase();
      if (!C.git.has(sub)) return;
      const args = parole.slice(k + 1);
      // Dei sotto-comandi di submodule vanno in rete solo questi: `status` e gli altri leggono la cartella.
      if (sub === 'submodule' && !args.some((p) => /^(?:add|update)$/.test(p.testo))) return;
      esito.rete = true;
      let fuori = false;
      let primo = true;
      const testi = [];
      for (const o of C.opzioni(sub === 'clone' ? 'git clone' : 'git', args.map((p) => p.testo))) {
        if (o.arg != null) {
          if (sub === 'submodule' && primo && !/[:/\\.]/.test(o.arg)) continue; // `submodule add`: il sotto-comando, non il sito
          if (primo && args[o.i].variabile) { esito.illeggibile = true; fuori = true; } else if (sitoDiGit(args[o.i], primo)) fuori = true;
          else if (!primo && (sub === 'push' || sub === 'fetch' || sub === 'pull')) testi.push({ opzione: 'ref', valore: o.arg });
          primo = false;
        } else if (o.classe === 'sito') fuori = sitoDiGit({ ...args[o.i], testo: o.valore }, true) || fuori;
        else if (o.classe === 'testo' && o.valore.trim()) testi.push({ opzione: o.nome === 'branch' ? 'ref' : o.nome, valore: o.valore });
      }
      if (fuori) esito.testi.push(...testi);
    }

    function altro(prog, parole) {
      if (SOLO_CON_SCHEMA.has(prog)) return;
      const file = C.fileNegliAltri[prog];
      for (let i = 0; i < parole.length; i++) {
        const t = parole[i].testo;
        if (file && file.test(t)) { i += 1; continue; }
        if (file && t.includes('=') && file.test(t.split('=')[0])) continue;
        const parola = t.replace(/^-{1,2}[a-z-]*=/i, '').replace(/^@/, '');
        if (!parola || parola.startsWith('-') || /^[a-z][a-z0-9+.-]+:\/\//i.test(parola)) continue;
        // Per scp e rsync il computer ha i due punti: senza, è un file di questo.
        if ((prog === 'scp' || prog === 'rsync') && !/^[^/\\]*:/.test(parola)) continue;
        for (const pezzo of parola.split(/[\s,]+/)) {
          const sito = pezzo && leggiSito(pezzo, (x) => sitoDellArgomento(x, tld));
          if (sito && !qui(sito)) metti(sito);
        }
      }
    }

    // Il programma di un pezzo è la prima parola, o dopo uno che ne lancia altri (sudo, xargs, `bash -c`) quella che ne ha il nome.
    function pezzo(parole, aperta, c, prof) {
      const nomi = parole.map((p) => C.nomeProgramma(p.testo.toLowerCase().replace(/^[{(]+/, '')));
      const rete = (n) => C.nomi.has(n) || n === 'git';
      let i = 0;
      if (!rete(nomi[0])) {
        if (C.nonLanciaAltro(parole.map((p) => p.testo.toLowerCase()), parole.map((p) => p.testo))) return;
        const dentro = /^(?:pwsh|powershell)$/.test(nomi[0]) ? 'powershell' : nomi[0] === 'cmd' ? 'cmd' : /^(?:ba|z|da|k)?sh$/.test(nomi[0]) ? 'bash' : '';
        if (prof < 4) for (const p of parole.slice(1)) if (/\s/.test(p.testo)) comandoIntero(p.testo, dentro ? { ...c, shell: dentro } : c, prof + 1);
        i = nomi.findIndex((n, k) => k > 0 && rete(n));
        if (i < 0) return;
      }
      const args = parole.slice(i + 1);
      if (nomi[i] === 'git') {
        const lancia = C.gitLancia(args.map((p) => p.testo));
        if (lancia && lancia.length && prof < 4) pezzo(lancia.flatMap((t) => String(t).split(/\s+/)).filter(Boolean).map((testo) => ({ testo })), aperta, c, prof + 1);
        const prima = esito.rete;
        esito.rete = false;
        git(args);
        if (esito.rete && aperta) esito.illeggibile = true;
        esito.rete = esito.rete || prima;
        return;
      }
      esito.rete = true;
      if (aperta) esito.illeggibile = true;
      if (nomi[i] === 'curl' || nomi[i] === 'wget') scaricatore(nomi[i], args); else altro(nomi[i], args);
    }

    function comandoIntero(testo, c, prof) {
      const posix = C.posix(c);
      const cmd = !posix && !c.sistemaIgnoto && c.shell === 'cmd';
      const come = { posix, cmd, ps: !posix && !cmd && !c.sistemaIgnoto, ignota: !!c.sistemaIgnoto };
      for (const { testo: t, aperta } of dividi(testo, come)) {
        const parole = C.argomenti(t.replace(/^\s*(?:\[[\w.]+\]\s*)?\$[\w:]+\s*=\s*/, ''), c);
        while (parole.length && /^[A-Za-z_]\w*=/.test(parole[0].testo)) parole.shift();
        if (parole.length) pezzo(parole, aperta, c, prof);
      }
    }
    comandoIntero(comando, C.contesto(a._perimetro), 0);
    return esito;
  }

  // Il testo che un comando manda oltre all'indirizzo e che nessuno può aver riempito coi dati dell'utente: le forme fisse
  // qui sotto, o parole che l'utente ha scritto nella sua domanda. Un ramo di git corto è un nome, non un riassunto.
  const TIPI = /^(?:(?:\*\/\*|(?:application\/(?:json|xml|ld\+json|octet-stream|pdf|(?:rss|atom|xhtml)\+xml|vnd\.github(?:\.v3)?(?:\.raw)?\+json|x-www-form-urlencoded)|text\/(?:html|plain|xml|csv|css|markdown|\*)|image\/\*))(?:;\s*(?:q=0\.\d|charset=utf-8))?(?:,\s*(?!$)|$)){1,6}$/i;
  const INTESTAZIONI_FISSE = {
    accept: TIPI, 'content-type': TIPI, 'accept-encoding': /^(?:gzip|deflate|br|zstd|identity)(?:,\s*(?:gzip|deflate|br|zstd)){0,3}$/i,
    'accept-language': /^[a-z]{2}(?:-[a-z]{2})?(?:;q=0\.\d)?(?:,\s*[a-z]{2}(?:-[a-z]{2})?(?:;q=0\.\d)?){0,3}$/i,
    'cache-control': /^(?:no-cache|no-store|max-age=0)$/i,
  };
  const BROWSER = /^(?:curl(?:\/\d{1,2}\.\d{1,2}(?:\.\d{1,2})?)?|Mozilla\/5\.0(?: \((?:Windows NT 10\.0; Win64; x64|X11; Linux x86_64|Macintosh; Intel Mac OS X 10_15_7)\)(?: AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/\d{2,3}\.0\.0\.0 Safari\/537\.36)?)?)$/;
  const NOMI_INTESTAZIONI = new Set(['authorization', 'bearer', 'basic', 'token', 'cookie', 'referer', 'origin', 'x-api-key', 'user-agent']);
  const parole = (t) => String(t || '').toLowerCase().split(/[\s:,;"'«»()=]+/).filter(Boolean);
  function testoFisso({ opzione, valore }) {
    const v = valore.trim();
    if (opzione === 'user-agent') return BROWSER.test(v);
    if (opzione === 'range' || opzione === 'continue-at') return /^[\d,-]{1,24}$/.test(v);
    if (opzione === 'request') return /^(?:get|head|post|put|patch|delete|options)$/i.test(v);
    if (opzione === 'ref') return v.split(':').every((r) => r.replace(/^\+?(?:refs\/(?:heads|tags)\/)?/, '').length <= 30) && !/\s/.test(v);
    const h = opzione === 'header' && /^([\w-]+)\s*:\s*(.*)$/.exec(v);
    if (!h) return false;
    const nome = h[1].toLowerCase();
    return nome === 'user-agent' ? BROWSER.test(h[2]) : !!INTESTAZIONI_FISSE[nome] && INTESTAZIONI_FISSE[nome].test(h[2]);
  }
  function testoScrittoDaFilo(testi, domanda) {
    const sue = new Set(parole(domanda));
    // Tanti rami corti in fila sono di nuovo un testo.
    if (testi.filter((t) => t.opzione === 'ref').reduce((n, t) => n + t.valore.length, 0) > 90) return true;
    return testi.some((t) => !testoFisso(t) && !parole(t.valore).every((p) => sue.has(p) || NOMI_INTESTAZIONI.has(p)));
  }

  const indirizziDelComando = (action) => leggi(action).indirizzi;

  // Un comando che contatta un altro computer: un indirizzo che contatta, o un programma di rete anche senza un sito
  // leggibile (`curl $H`). La stessa risposta per chi controlla l'uscita e per chi classifica quello che il comando stampa.
  function comandoInRete(action) {
    const l = leggi(action);
    return l.rete || l.indirizzi.length > 0;
  }

  global.SN_INDIRIZZI_COMANDO = { leggi, testoScrittoDaFilo, indirizziDelComando, comandoInRete, sitoDellArgomento };
})(typeof globalThis !== 'undefined' ? globalThis : self);
