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

  // Un file del computer scritto come indirizzo. `file://altro-computer/…` invece su Windows ne contatta uno.
  const FILE_LOCALE = /^file:(?:\/\/(?:localhost|127\.0\.0\.1)?)?\/(?![\\/])|^file:\/\/[a-z][:|]/i;
  // Vanno in rete solo con queste parole: `certutil -hashfile` legge un file.
  const CHIEDE_LA_RETE = { certutil: /^[-/](?:urlcache|url|ping|verifyctl|syncwithwu)$/i, bitsadmin: /^\/(?:transfer|addfile)$/i, 'start-bitstransfer': /./ };
  // Un programma di rete nominato in un testo dove può partire. Le `PAROLE_COMUNI` da sole non dicono niente (`{host, port}`),
  // e una sonda conta se quello che segue ha la forma di un nome (`ping "+x+".sito.com`).
  const SCHEMA = /\b[a-z][a-z0-9+.-]*:\/\//gi;
  const PAROLE_COMUNI = /^(?:host|https?|links)$/;
  const SONDE = /^(?:ping|dig|ftp)$/;
  // Scrivono un testo senza lanciarlo, oltre a quelli che il classificatore conosce.
  const SCRIVONO = new Set(['printf', 'print', 'set-content', 'add-content', 'out-file', 'sc', 'ac', 'hash']);
  // Eseguono quello che ricevono, oltre alle shell e ai linguaggi che il classificatore conosce.
  const ESEGUONO = /^(?:iex|invoke-expression|eval|source|at|batch|crontab)$/;
  // I sotto-comandi di git dove una frase è un messaggio, un testo cercato o un nome.
  const GIT_DI_TESTO = new Set(['commit', 'tag', 'merge', 'notes', 'stash', 'log', 'show', 'grep', 'diff', 'blame', 'revert', 'cherry-pick', 'checkout', 'switch', 'branch',
    'add', 'rm', 'mv', 'status', 'describe', 'shortlog']);
  const NOMI_GIT = new Set(['branch', 'shallow-exclude', 'prefix']);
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
    const senzaSchemi = (testo) => testo.replace(/[\^`]/g, '')
      .replace(/(?<![a-z0-9+.-])(["'])\s*([a-z][a-z0-9+.-]*:\/\/[^"']*?)\s*\1/gi, (_m, _q, u) => { conSchema(u); return ' '; })
      .replace(/["']/g, '')
      .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s<>()|;]+/gi, (m) => { conSchema(m); return ' '; });
    // Il classificatore lo carica il loader prima di questo file: chiesto da qui finirebbe nel preload delle pagine web.
    const C = global.SN_CMD_CLASSIFY && global.SN_CMD_CLASSIFY.perLaRete && global.SN_CMD_CLASSIFY.perLaRete();
    const contesto = C && C.contesto(a._perimetro);
    let resto = '';
    for (const testo of new Set(C ? C.pezzi(comando, contesto).map((l) => l.testo) : [comando])) resto = senzaSchemi(testo);
    const DUE_PAROLE = C && `(?:${[...C.gitColValore].join('|')})\\s`;
    const LANCIATO = C && new RegExp(`(?<![\\w.$-])(${[...C.nomi].join('|')}|git(?:\\.exe)?\\s+(?:${DUE_PAROLE}\\s*\\S+\\s+|(?!${DUE_PAROLE})-\\S+\\s+)*(?:${[...C.git].join('|')}))(?=\\.exe\\b|[^\\w./=-]|$)`, 'i');
    const tld = global.SN_STESSO_SITO && global.SN_STESSO_SITO.dominioDiPrimoLivello;
    // Senza il classificatore non si sa quali parole lancino un programma: ogni comando conta come uno di rete.
    if (!C) {
      esito.rete = true;
      for (const p of resto.split(/[\s<>()|;&,]+/)) { const sito = p && !p.startsWith('-') && leggiSito(p, (x) => sitoDellArgomento(x, tld)); if (sito) metti(sito); }
      return esito;
    }
    const N = global.SN_URL_NAV;
    const qui = (url) => !!(N && N.restaSulComputer && N.restaSulComputer(url));
    // Le letture che contattano un altro computer (`lsof -i @host`, `Get-Service -ComputerName srv`) lo nominano senza
    // schema, e anche con una parola sola (#3782).
    for (const h of C.hostNelleLetture(comando, a._perimetro)) {
      let url = '';
      try { url = /[$*%]/.test(h) ? '' : new URL(`http://${h}`).href.replace(/\/$/, ''); } catch (_) { /* non è un nome: non si sa dire */ }
      if (url && qui(url)) continue;
      esito.rete = true;
      if (url) metti(url); else esito.illeggibile = true;
    }

    // Dopo curl e wget ogni argomento è un indirizzo: uno che non si legge è un sito che non si sa dire.
    function certo(parola, tieni) {
      const t = parola.testo.trim();
      if (!t || t === '}') return false;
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

    // `--interface dati.sito.com`: il nome di un computer si cerca in rete, e chi possiede il sito lo legge. Una scheda di
    // rete (`eth0`), un IP di qui e `-` no.
    function daCercare(parola, valore) {
      const v = valore.split('!').pop();
      if (parola.variabile || parola.ignoto) { if (!v.includes('.')) return false; esito.illeggibile = true; return true; }
      const sito = leggiSito(v, (x) => sitoDellArgomento(x, tld));
      if (!sito || /^http:\/\/(?:[\d.]+|\[.*\])(?:[:/]|$)/.test(sito) || qui(sito)) return false;
      metti(sito);
      return true;
    }

    function scaricatore(prog, parole, c, prof) {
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
        // I siti di `-K file` e `-i file` li dice un file, o quello che stampa il comando prima.
        else if (o.espansa || o.nome === (prog === 'curl' ? 'config' : 'input-file')) { esito.illeggibile = true; fuori = true; } else if (o.classe === 'sito') fuori = certo({ ...args[o.i], testo: o.valore }, metti) || fuori;
        else if (o.classe === 'nome') fuori = daCercare(args[o.i], o.valore) || fuori;
        else if (o.classe === 'comando') lanciato(o.valore, c, prof);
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
        else if (o.classe === 'testo' && o.valore.trim()) testi.push({ opzione: NOMI_GIT.has(o.nome) ? 'ref' : o.nome, valore: o.valore });
      }
      if (fuori) esito.testi.push(...testi);
    }

    // `sicuro`: il programma parte davvero da qui, e una variabile al posto del sito è un sito che non si sa dire.
    function altro(prog, parole, sicuro) {
      const chiede = CHIEDE_LA_RETE[prog];
      if (chiede && !parole.some((p) => chiede.test(p.testo))) return;
      const file = C.fileNegliAltri[prog];
      let trovato = false;
      let primo = null;
      for (let i = 0; i < parole.length && !(chiede && trovato); i++) {
        const t = parole[i].testo;
        if (prog === 'aria2c' && /^(?:-i|--input-file(?:=|$))/.test(t)) { esito.illeggibile = true; trovato = true; }
        if (file && file.test(t)) { i += 1; continue; }
        if (file && t.includes('=') && file.test(t.split('=')[0])) continue;
        const parola = t.replace(/^-{1,2}[a-z-]*=/i, '').replace(/^@/, '');
        if (!parola || parola.startsWith('-')) continue;
        if (/^[a-z][a-z0-9+.-]+:\/\//i.test(parola)) { trovato = true; continue; }
        if (!primo && !/^\d+$/.test(parola)) primo = parole[i];
        // Per scp e rsync il computer ha i due punti: senza, è un file di questo, o il programma che li collega (`-e "curl x"`).
        if ((prog === 'scp' || prog === 'rsync') && !/^[^/\\]*:/.test(parola) && !(/\s/.test(parola) && C.nominaRete(parola.replace(/^ssh\b/, '')))) continue;
        for (const scritto of parola.split(/[\s,]+/)) {
          const pezzo = scritto.replace(/^-{1,2}[a-z-]*=/i, '');
          const sito = pezzo && leggiSito(pezzo, (x) => sitoDellArgomento(x, tld));
          if (!sito) continue;
          trovato = true;
          if (!qui(sito)) metti(sito);
        }
      }
      if (!trovato && (chiede || (sicuro && primo && (primo.variabile || primo.ignoto)))) esito.illeggibile = true;
    }

    // Quello che un pezzo può lanciare senza che il programma di rete stia al posto del programma: si raccoglie qui, e il
    // giudizio si dà in fondo, quando tutti i pezzi sono letti.
    const inerti = []; // il testo di chi scrive soltanto (`echo "curl x"`): conta se un altro pezzo lo può lanciare
    let lancia = false;
    let leggeIngresso = false;
    let nominato = false; // un programma di rete nominato e non letto (`c=curl`)
    let chiamato = false; // un programma che non si conosce riceve un sito (`$c sito`, `./c sito`)
    const nomina = (t) => t.replace(SCHEMA, ' ').search(LANCIATO) >= 0;
    const sembraSito = (t) => {
      const sito = leggiSito(t, (x) => sitoDellArgomento(x, tld));
      return sito && (/[/?#]/.test(t) || !ESTENSIONI.test(t.split('.').pop())) ? sito : null;
    };

    // I programmi di rete dentro il codice di un altro linguaggio (`os.system('curl x')`): ognuno vuole il suo sito nel testo
    // che segue. `dichiara`: se manca, il sito c'è e non si legge.
    function nelTesto(testo, dichiara) {
      const colpi = [...testo.matchAll(new RegExp(LANCIATO.source, 'gi'))].filter((m) => !/^:\/\//.test(testo.slice(m.index + m[0].length)));
      colpi.forEach((m, k) => {
        const coda = testo.slice(m.index + m[0].length, (colpi[k + 1] || { index: testo.length }).index).replace(/^\.exe\b/i, '');
        let trovato = false;
        for (const parola of coda.split(/[\s,"'`()[\]{}<>;|]+/)) {
          if (!parola || /^-[^=]*$/.test(parola)) continue;
          const p = parola.replace(/^-{1,2}[a-z-]*=/i, '').replace(/^@/, '');
          if (/^[a-z][a-z0-9+.-]+:\/\/[^$%{]/i.test(p) || /^(?:localhost|127(?:\.\d+){1,3}|\[::1\])(?=[:/?#]|$)/i.test(p)) { trovato = true; continue; }
          const sito = sembraSito(p);
          if (sito) { trovato = true; if (!qui(sito)) metti(sito); }
        }
        const nome = m[1].toLowerCase();
        if (trovato) esito.rete = true;
        else if (dichiara && !PAROLE_COMUNI.test(nome) && /[\w$%]/.test(coda) && (!SONDE.test(nome) || /[.$%+]/.test(coda)) && (!/^git/.test(nome) || /[:$%]/.test(coda))) illeggibile();
        else if (!PAROLE_COMUNI.test(nome)) nominato = true;
      });
    }
    // Un testo che un programma lancia come comando, anche scritto dopo un nome (`core.pager=curl x`, `--to-command=curl x`).
    function lanciato(testo, c, prof, codice) {
      const m = /^(?:[\w.:-]+=)+(?=\s*\S)/.exec(testo);
      const valore = m ? testo.slice(m[0].length) : testo;
      const t = m && nomina(valore) ? valore : testo;
      if (prof < 4) comandoIntero(t, c, prof + 1, codice);
      else if (C.nominaRete(t)) illeggibile();
    }

    // Il programma di un pezzo è la prima parola, o dopo uno che ne lancia altri (sudo, xargs, `bash -c`) quella che ne ha il nome.
    const illeggibile = () => { esito.rete = true; esito.illeggibile = true; };
    function pezzo(parole, aperta, c, prof, tubo) {
      const nomi = parole.map((p) => C.nomeProgramma(p.testo.toLowerCase().replace(/^[{(@!]+/, '')));
      const rete = (n) => C.nomi.has(n) || n === 'git';
      let i = 0;
      if (!rete(nomi[0])) {
        const testi = parole.map((p) => p.testo);
        if (SCRIVONO.has(nomi[0]) || C.nonLanciaAltro(testi.map((t) => t.toLowerCase()), testi)) {
          const testo = testi.slice(1).join(' ');
          if (nomina(testo)) { nominato = true; inerti.push(testo); }
          return;
        }
        lancia = true;
        const esegue = (n) => C.eInterprete(n) || ESEGUONO.test(n);
        const interprete = nomi.findIndex(esegue);
        const originali = testi.slice(interprete + 1);
        if (tubo && interprete >= 0 && (C.eInterprete(nomi[interprete]) ? C.leggeLoStdin({ prog: nomi[interprete], resto: originali.map((t) => t.toLowerCase()), originali })
          : originali.every((t) => /^-|^\/dev\/stdin$/.test(t)))) leggeIngresso = true;
        const daVariabile = parole.findIndex((p) => p.variabile);
        if (daVariabile >= 0 && parole.slice(daVariabile + 1).some((p) => (daVariabile === 0 && p.variabile) || sembraSito(p.testo))) chiamato = true;
        else if (parole.slice(1).some((p) => /^[^/\\]+[/?#:]/.test(p.testo) && sembraSito(p.testo))) chiamato = true;
        const dentro = C.shellInterna(nomi[0]);
        const codice = nomi.some((n) => C.linguaggi.test(n)) && !nomi.some((n) => esegue(n) && !C.linguaggi.test(n));
        for (const t of testi.slice(1)) if (/\s/.test(t)) lanciato(t, dentro ? { ...c, senzaAnsi: false, shell: dentro } : c, prof, codice);
        i = nomi.findIndex((n, k) => k > 0 && rete(n));
        const scritto = testi.slice(0, i < 0 ? undefined : i).filter((t, k) => !k || !/\s/.test(t)).join(' ');
        nelTesto(scritto, true);
        if (/^(?:alias|set-alias|new-alias|sal|nal|doskey)$/.test(nomi[0]) && nomina(testi.slice(1).join(' '))) { illeggibile(); return; }
        if (i < 0) return;
        // xargs aggiunge in fondo quello che legge: il sito può stare lì.
        if (nomi.slice(0, i).some((n) => n === 'xargs' || n === 'parallel')) esito.illeggibile = nomi[i] !== 'git' || esito.illeggibile;
      }
      const args = parole.slice(i + 1);
      if (!args.length && !PAROLE_COMUNI.test(nomi[i])) nominato = true;
      if (nomi[i] === 'git') {
        const testi = args.map((p) => p.testo);
        const k = C.indiceGit(testi);
        const sub = String(testi[k] || '').toLowerCase();
        const soloTesto = GIT_DI_TESTO.has(sub) && !(sub === 'grep' && testi.some((t) => /^(?:-O|--open)/.test(t)));
        for (const t of soloTesto ? testi.slice(0, k) : testi) {
          const valore = t.replace(/^(?:-{1,2}[\w-]+=|-[Ou]|[\w.-]+=)/, '');
          if (!nomina(` ${valore} `)) continue;
          if (/\s/.test(valore.trim())) lanciato(valore, c, prof);
          // `core.sshCommand=curl`: gli argomenti li mette git.
          else if (/^core\.sshcommand=/i.test(t) && !/^ssh(?:\.exe)?$/i.test(valore)) illeggibile();
        }
        const lanciaGit = C.gitLancia(testi);
        if (lanciaGit && lanciaGit.length && prof < 4) pezzo(lanciaGit.flatMap((t) => String(t).split(/\s+/)).filter(Boolean).map((testo) => ({ testo })), aperta, c, prof + 1);
        else if (sub === 'bisect' && testi[k + 1] === 'run' && prof < 4 && args.length > k + 2) pezzo(args.slice(k + 2), aperta, c, prof + 1);
        const prima = esito.rete;
        esito.rete = false;
        git(args);
        if (esito.rete && aperta) esito.illeggibile = true;
        esito.rete = esito.rete || prima;
        return;
      }
      esito.rete = true;
      if (aperta) esito.illeggibile = true;
      if (nomi[i] === 'curl' || nomi[i] === 'wget') scaricatore(nomi[i], args, c, prof); else altro(nomi[i], args, !i || !PAROLE_COMUNI.test(nomi[i]));
    }

    // Ogni modo in cui la shell può leggere il comando conta: un sito visto da una lettura sola è un sito.
    const visti = new Set();
    function comandoIntero(testo, c0, prof, diLinguaggio = false) {
      const mandati = new Set();
      for (const { c, pezzi } of C.pezzi(testo, c0, diLinguaggio)) {
        const chiave = JSON.stringify([c.shell, c.win, !!c.senzaAnsi, prof, pezzi]);
        if (visti.has(chiave)) continue;
        visti.add(chiave);
        const da = esito.testi.length;
        for (const { testo: t, aperta, tubo, dubbio, codice } of pezzi) {
          // Una riga di un altro linguaggio: il programma di rete sta fra le sue parole, intero o no.
          if (codice) { lancia = true; if (nomina(t)) nelTesto(t, true); else if (C.nominaRete(t)) illeggibile(); continue; }
          // Una virgoletta che non si chiude, o un testo che non si divide: il programma di rete che c'è dentro può partire.
          if ((aperta || dubbio) && C.nominaRete(t)) illeggibile();
          if (dubbio) continue;
          // Per cmd anche `,` e `=` separano il programma da quello che segue.
          const intero = t.replace(/^\s*(?:\[[\w.]+\]\s*)?\$[\w:]+\s*=\s*/, '');
          // `curl/s sito`: per cmd una barra chiude il nome del programma.
          const perCmd = () => intero.replace(/^[\s,=]*[^\s"]*/, (m) => m.replace(/[,=]/g, ' '))
            .replace(/^(\s*@?)([\w.-]+)(?=\/)/, (m, a0, n) => (C.nomi.has(C.nomeProgramma(n.toLowerCase())) ? `${m} ` : m));
          const parole = C.argomenti(c.win && c.shell === 'cmd' ? perCmd() : intero, c);
          // Una variabile può essere il programma che un altro lancia (`PAGER="curl x" git log`, `c=curl; $c x`).
          while (parole.length && /^[A-Za-z_]\w*=/.test(parole[0].testo)) {
            const valore = parole.shift().testo.replace(/^\w+=/, '');
            if (!nomina(` ${valore} `)) continue;
            nominato = true;
            if (/\s/.test(valore.trim())) lanciato(valore, c, prof);
          }
          if (intero !== t && parole.length === 1 && nomina(` ${parole[0].testo} `)) nominato = true;
          if (parole.length) pezzo(parole, aperta, c, prof, tubo);
        }
        // Due letture dello stesso comando non fanno due testi.
        const nuovi = JSON.stringify(esito.testi.slice(da));
        if (mandati.has(nuovi)) esito.testi.length = da;
        mandati.add(nuovi);
      }
    }
    comandoIntero(comando, contesto, 0);
    if (nominato && chiamato) illeggibile();
    if (lancia) for (const t of inerti) nelTesto(t, leggeIngresso);
    // Un proxy scritto in una variabile (`https_proxy=sito curl …`, `set`, `export`, `$env:`) riceve tutto quello che passa.
    if (esito.rete) for (const testo of C.proxyNellAmbiente(comando)) certo({ testo }, metti);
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
    if (opzione === 'request' || opzione === 'method') return /^(?:get|head|post|put|patch|delete|options)$/i.test(v);
    if (opzione === 'filter') return /^(?:blob:none|blob:limit=\d{1,9}[kmg]?|tree:\d{1,3})$/i.test(v);
    if (opzione === 'format') return /^(?:tar|zip|tgz|tar\.gz)$/i.test(v);
    if (opzione === 'shallow-since') return /^\d{4}-\d{2}-\d{2}$/.test(v);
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
