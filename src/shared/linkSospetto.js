// Link sospetti: euristica sull'indirizzo e le frasi con cui si dicono a chi legge.
// Non apre il link e non interroga nessun servizio: guarda solo l'indirizzo.
// Regole e frasi: tests/unit/linkSospetto.test.mjs.

(function (global) {
  'use strict';

  // #725.8 — chi imita un marchio lo decide il controllo che gira all'apertura della pagina: un elenco solo
  // di marchi e domini ufficiali, e un link non è pulito qui e sospetto quando lo apri.
  // Nelle pagine (#1816) il controllo coi suoi elenchi non si carica: il menu chiede l'esame al main.
  let imitazione = null;
  let primaDellaChiocciola = null;
  let LEGIT_DOMAINS = null;
  let destinazioni = () => [];
  // Un dominio sta in più marchi (google.com anche in Gmail): lo nomina quello di cui è il sito principale.
  const PRINCIPALI = new Map();
  try {
    if (typeof require === 'function' && !(typeof process === 'object' && process && process.type === 'renderer')) {
      ({ imitazione, primaDellaChiocciola } = require('../main/services/safebrowse/engine.js'));
      ({ destinazioni } = require('../main/services/safebrowse/rimandi.js'));
      const marchi = require('../main/services/safebrowse/brands.js');
      LEGIT_DOMAINS = marchi.LEGIT_DOMAINS;
      for (const b of marchi.BRANDS) if (!PRINCIPALI.has(b.domains[0])) PRINCIPALI.set(b.domains[0], b);
    }
  } catch (e) { console.error('[linkSospetto] controllo dei marchi non caricato', e); }

  // Codici: 'url_invalido' | 'side_effect' | 'token_in_url' | 'alfabeto_ingannevole'
  // | 'typosquatting:<dominio>' | 'omografo:<dominio>' | 'nome_altrui:<dominio>|<dove porta>'
  // | 'rinvio:<host>' (lo aggiunge il main quando un rinvio porta a un indirizzo sospetto, #1307.1).
  function analizza(rawUrl) {
    return esame(rawUrl).codici;
  }

  // I codici e la gravità: `grave` solo per i casi sicuri (D17, #725.3), cioè ciò che l'apertura bloccherebbe, le
  // lettere di un altro alfabeto e il nome di un sito vero prima della «@». Il resto è un dubbio, e lo dice in giallo.
  function esame(rawUrl, dentroUnRinvio = false) {
    const flags = [];
    let grave = false;
    let u;
    try { u = new URL(rawUrl); } catch (_) { return { codici: ['url_invalido'], grave }; }
    if (eseguibile(u)) flags.push('side_effect');
    if (haCredenziale((u.search || '').toLowerCase())) flags.push('token_in_url');

    const aggiungi = (c) => { if (c && !flags.includes(c)) flags.push(c); };
    const conta = (r) => { if (r) { aggiungi(r.codice); grave = grave || r.grave; } };
    // #725.2 — il nome come lo vede chi legge (unicode), non come viaggia (punycode).
    const host = daPunycode(u.hostname.toLowerCase().replace(/\.$/, ''));
    conta(codiceImitazione(imitazione ? imitazione(u.href) : null));
    conta(codiceChiocciola(u.href));
    if (!flags.some(imita) && alfabetoIngannevole(host)) { flags.push('alfabeto_ingannevole'); grave = true; }

    // Un rinvio porta dove dice l'indirizzo che si porta dentro: si giudica anche quello, come fa l'apertura
    // sull'indirizzo d'arrivo (#725.8). I rinvii annidati li apre già `destinazioni`, la stessa lettura del clic.
    if (!dentroUnRinvio) {
      for (const dentro of destinazioni(u.href)) {
        const r = esame(dentro, true);
        for (const c of r.codici) if (c !== 'url_invalido') aggiungi(c);
        grave = grave || r.grave;
      }
    }
    return { codici: flags, grave };
  }

  function imita(codice) {
    return /^(typosquatting|omografo|nome_altrui):/.test(codice);
  }

  // #725.3 — aprire un link esegue qualcosa da sé solo se è un comando: scritto come tale (?do=confirm), o un'uscita o
  // una disiscrizione, che bastano a sé. Cancellare, confermare o reimpostare nel percorso vogliono anche su chi (un
  // codice, un numero). Una parola cercata (?q=delete) o il nome di una pagina di manuale (/man/1/reset) non comandano
  // niente. Il percorso resta com'è: «/wiki/Delete» è un titolo.
  const AZIONI_DA_SOLE = /^(unsubscribe|optout|opt-out|logout|log-out|signout|sign-out)$/;
  const AZIONI_SU_QUALCOSA = /^(delete|remove|confirm|verify|reset|cancel)$/;
  const COMANDI = /^(action|act|do|op|operation|cmd|command|mode|task|a|azione)$/i;
  const RICERCHE = /^(q|query|search|s|k|keyword|keywords|term|terms|text|wd|word|p|cerca|ricerca|search_query)$/i;
  function eseguibile(u) {
    const parametri = [...u.searchParams];
    const comandi = parametri.filter(([k]) => COMANDI.test(k)).map(([, v]) => v.toLowerCase());
    if (comandi.some((p) => AZIONI_DA_SOLE.test(p) || AZIONI_SU_QUALCOSA.test(p))) return true;
    const parole = [
      ...u.pathname.split('/').filter(Boolean),
      ...parametri.filter(([k]) => !RICERCHE.test(k)).map(([k]) => k.toLowerCase()),
    ];
    if (parole.some((p) => AZIONI_DA_SOLE.test(p))) return true;
    const percorso = u.pathname.split('/').filter(Boolean).map(decodifica);
    if (!parole.some((p) => AZIONI_SU_QUALCOSA.test(p.toLowerCase()))) return false;
    // Il «su chi» è un codice, nel percorso (/ordini/48213/cancel) o in un parametro: non la vista o la provenienza che
    // ogni link condiviso si porta dietro (?activeTab=readme, ?view=graph-rest-1.0, ?utm_source=newsletter).
    return percorso.some((p) => !AZIONI_SU_QUALCOSA.test(p.toLowerCase()) && codice(p))
      || parametri.some(([k, v]) => !COMANDI.test(k) && !RICERCHE.test(k) && codice(v));
  }
  function codice(v) {
    return /^\d{3,}$/.test(v) || (v.length >= 6 && /^[\w-]+$/.test(v) && /\d/.test(v) && /[a-z]/i.test(v));
  }

  // `dove` è il sito a cui il link porta: un altro da quello giudicato quando il nome sta prima della «@».
  function codiceImitazione(imp, dove) {
    if (!imp) return null;
    const dominio = dominioImitato(imp);
    const grave = !!imp.grave || imp.straniero;
    if (imp.somiglia) return { codice: (imp.straniero ? 'omografo:' : 'typosquatting:') + dominio, grave };
    return { codice: 'nome_altrui:' + dominio + '|' + (dove || imp.dove), grave };
  }

  // Il nome di un altro sito prima della «@»: la regola è del controllo dell'apertura, la stessa del clic (#1816).
  function codiceChiocciola(url) {
    const c = primaDellaChiocciola ? primaDellaChiocciola(url) : null;
    if (!c) return null;
    if (c.imp) return { codice: codiceImitazione(c.imp, c.dove).codice, grave: c.grave };
    return { codice: 'nome_altrui:' + c.sito + '|' + c.dove, grave: c.grave };
  }

  function decodifica(s) {
    try { return decodeURIComponent(s || ''); } catch (_) { return s || ''; }
  }

  // Il dominio vero da nominare: per un sosia il nome del marchio nello stesso Paese, se c'è (arnazon.it somiglia ad
  // amazon.it), altrimenti il sito principale (ariba.com somiglia ad aruba.it, paypal.com.verifica.co.uk usa paypal.com).
  function dominioImitato(imp) {
    const domini = imp.brand.domains;
    return domini.find((d) => imp.somiglia && imp.publicSuffix && d === imp.brand.token + '.' + imp.publicSuffix) || domini[0];
  }

  const STRANIERE = /[\u0370-\u03ff\u0400-\u04ff\u0500-\u052f\u0530-\u058f]/;
  // Domini dei Paesi che scrivono in cirillico, greco o armeno: lì una parola
  // intera come «рост» è una parola, non un travestimento.
  const TLD_LOCALI = new Set(['ru', 'su', 'by', 'ua', 'kz', 'bg', 'mk', 'rs', 'me', 'ba', 'kg', 'mn', 'tj', 'uz', 'gr', 'cy', 'am']);
  // Un'etichetta che mescola il latino con un alfabeto che gli somiglia, o che
  // sotto un dominio latino è fatta solo di lettere che sembrano latine.
  function alfabetoIngannevole(host) {
    const etichette = host.split('.');
    const tld = etichette[etichette.length - 1];
    const travestibile = /^[a-z]+$/.test(tld) && !TLD_LOCALI.has(tld);
    return etichette.some((e) => {
      if (!STRANIERE.test(e)) return false;
      if (/[a-z]/.test(e)) return true;
      if (!travestibile) return false;
      for (const ch of e) {
        if (ch.charCodeAt(0) >= 0x80 && !CONFONDIBILI.has(ch)) return false;
      }
      return true;
    });
  }

  // Sottoinsieme UTS-39 (stessa tabella del controllo di navigazione).
  const CONFONDIBILI = (() => {
    try {
      // eslint-disable-next-line no-undef
      if (typeof require === 'function') return require('../main/services/safebrowse/confusables.js').MAP;
    } catch (_) {}
    return new Map();
  })();

  // RFC 3492, solo decodifica: un'etichetta che non torna resta com'è.
  function daPunycode(host) {
    return host.split('.').map((l) => (l.startsWith('xn--') ? (decodificaPunycode(l.slice(4)) || l) : l)).join('.');
  }
  function decodificaPunycode(input) {
    const BASE = 36, T_MIN = 1, T_MAX = 26;
    const adatta = (delta, punti, primo) => {
      delta = primo ? Math.floor(delta / 700) : delta >> 1;
      delta += Math.floor(delta / punti);
      let k = 0;
      while (delta > ((BASE - T_MIN) * T_MAX) >> 1) { delta = Math.floor(delta / (BASE - T_MIN)); k += BASE; }
      return k + Math.floor(((BASE - T_MIN + 1) * delta) / (delta + 38));
    };
    const cifra = (c) => {
      if (c >= 48 && c <= 57) return c - 22;
      if (c >= 65 && c <= 90) return c - 65;
      if (c >= 97 && c <= 122) return c - 97;
      return BASE;
    };
    const out = [];
    let n = 128, i = 0, bias = 72;
    const b = Math.max(0, input.lastIndexOf('-'));
    for (let j = 0; j < b; j++) {
      const c = input.charCodeAt(j);
      if (c >= 0x80) return null;
      out.push(c);
    }
    for (let idx = b > 0 ? b + 1 : 0; idx < input.length;) {
      const vecchio = i;
      let w = 1;
      for (let k = BASE; ; k += BASE) {
        if (idx >= input.length) return null;
        const d = cifra(input.charCodeAt(idx++));
        if (d >= BASE) return null;
        i += d * w;
        const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
        if (d < t) break;
        w *= BASE - t;
        if (w > 0x7fffffff || i > 0x7fffffff) return null;
      }
      bias = adatta(i - vecchio, out.length + 1, vecchio === 0);
      n += Math.floor(i / (out.length + 1));
      i %= out.length + 1;
      if (n > 0x10ffff) return null;
      out.splice(i, 0, n);
      i++;
    }
    try { return String.fromCodePoint(...out); } catch (_) { return null; }
  }

  // #725 — il nome del parametro da solo non basta: un VALORE che possa essere una credenziale, lungo e non un numero.
  // `hash` non c'è (#725.3): è l'impronta di un file nella cache, e chi la riceve non entra da nessuna parte.
  const MIN_CREDENZIALE = 12;
  function haCredenziale(query) {
    for (const m of query.matchAll(/[?&](token|key|sig|signature|auth|access_token)=([^&#]*)/g)) {
      const valore = m[2];
      if (valore.length >= MIN_CREDENZIALE && !/^\d+$/.test(valore)) return true;
    }
    return false;
  }

  // #725 — il codice interno («typosquatting:paypal.com») finiva davanti
  // all'utente così com'era. Chi legge un avviso di sicurezza deve capire, in
  // una frase, cosa c'è che non va e cosa rischia.
  const FRASI = {
    url_invalido: 'Questo non è un indirizzo valido: Filo non riesce a capire dove porterebbe.',
    side_effect: 'Aprirlo può bastare a eseguire qualcosa sul sito — disiscriverti, uscire, confermare o cancellare — senza chiederti altro.',
    token_in_url: 'Nell’indirizzo c’è un codice che può valere come una chiave d’accesso. Chi lo riceve potrebbe entrare al posto tuo.',
    alfabeto_ingannevole: 'Nel nome del sito ci sono lettere di un altro alfabeto che a schermo sembrano le nostre: potrebbe essere un’imitazione.',
  };

  function frasePerCodice(codice) {
    if (FRASI[codice]) return FRASI[codice];
    // #1307.1 — il menu ha seguito un rinvio: chi legge deve sapere dove porta davvero il link.
    if (codice.startsWith('rinvio:')) {
      const dove = daPunycode(codice.slice('rinvio:'.length).trim().toLowerCase());
      if (dove) return `Il link rimanda a ${dove}.`;
    }
    if (codice.startsWith('typosquatting:')) {
      const dominio = codice.slice('typosquatting:'.length).trim();
      if (dominio) return `L’indirizzo somiglia ${/^a/i.test(dominio) ? 'ad' : 'a'} ${dominio} ma non è quello: potrebbe essere un’imitazione.`;
    }
    if (codice.startsWith('omografo:')) {
      const dominio = codice.slice('omografo:'.length).trim();
      if (dominio) return `L’indirizzo sembra ${dominio}, ma alcune sue lettere sono solo simili a quelle vere: potrebbe essere un’imitazione.`;
    }
    if (codice.startsWith('nome_altrui:')) {
      const [dominio, dove] = codice.slice('nome_altrui:'.length).split('|').map((x) => (x || '').trim());
      if (dominio && dove) return `L’indirizzo usa il nome di ${conMarchio(dominio)}, ma il sito a cui porta è ${dove}: potrebbe essere un’imitazione.`;
    }
    return '';
  }

  // poste.it si legge meglio col nome di chi lo gestisce: «Poste Italiane (poste.it)».
  function conMarchio(dominio) {
    const brand = PRINCIPALI.get(dominio) || (LEGIT_DOMAINS && LEGIT_DOMAINS.get(dominio));
    return brand ? `${brand.display} (${dominio})` : dominio;
  }

  // Codici → frasi, senza doppioni e senza vuoti. Un codice che non conosciamo
  // si tace: meglio nessun avviso che un avviso incomprensibile.
  function frasi(codici) {
    const out = [];
    for (const c of (Array.isArray(codici) ? codici : [])) {
      if (typeof c !== 'string') continue;
      const f = frasePerCodice(c);
      if (f && !out.includes(f)) out.push(f);
    }
    return out;
  }

  // L'avviso intero, pronto da mostrare (stringa vuota se non c'è niente da dire).
  function avviso(codici) {
    const f = frasi(codici);
    return f.length ? '⚠️ ' + f.join(' ') : '';
  }

  // Le parole di un link che fa un'azione invece di mostrare una pagina, senza trattini: le usa il precarico (#1985),
  // che le cerca anche dentro le parole composte e nel testo del link. L'avviso qui sopra vuole un comando vero
  // (#725.3): un precarico sbagliato costa solo velocità, un'azione eseguita senza clic no.
  // L'uscita dall'account a parte: è l'unica che il precarico cerca anche nella classe e nell'id del link (un'uscita
  // fatta di sola icona), dove le altre parole incontrerebbero le classi d'impaginazione («d-block»).
  const PAROLE_USCITA = Object.freeze([
    'logout', 'logoff', 'signout', 'signoff', 'disconnect',
    'esci', 'disconnetti',
    'abmelden', 'abmeldung', 'ausloggen', 'deconnexion', 'deconnecter', 'cerrarsesion', 'desconectar', 'salir', 'sair',
    'uitloggen', 'afmelden', 'wyloguj',
    'exit', 'quit', 'loginout', 'terminasessione', 'terminarsessao', 'loggaut', 'loggut', 'logud', 'kirjauduulos',
    'odhlasit', 'odhlaseni', 'odhlasenie', 'odjava', 'cikis', 'kijelentkezes', 'deconectare',
    'выйти', 'выход', 'вийти', 'вихід', 'αποσύνδεση', 'ログアウト', '로그아웃', '退出', '注销', '登出', 'الخروج', 'התנתק',
  ]);
  const PAROLE_AZIONE = Object.freeze([
    ...PAROLE_USCITA,
    'optout', 'unsubscribe', 'unsub', 'delete', 'remove', 'confirm', 'verify', 'reset', 'cancel', 'deactivate', 'destroy',
    'elimina', 'cancella', 'rimuovi', 'disiscriviti', 'disiscrizione',
    // Le azioni oltre l'uscita: disattivare, annullare, disdire, iscriversi, seguire, votare, aggiungere, archiviare, bloccare.
    'subscribe', 'follow', 'like', 'upvote', 'downvote', 'vote', 'add', 'addtocart', 'trash', 'block', 'mute', 'leave',
    'approve', 'reject', 'accept', 'decline', 'revoke', 'disable', 'unlink',
    'disattiva', 'annulla', 'disdici', 'disdetta', 'iscriviti', 'segui', 'vota', 'aggiungi', 'archivia', 'cestina',
    'blocca', 'abbandona', 'approva', 'rifiuta', 'accetta', 'revoca',
    'abbestellen', 'kundigen', 'loschen', 'entfernen', 'deaktivieren', 'stornieren',
    'uitschrijven', 'opzeggen', 'verwijderen', 'annuleren',
    'desabonner', 'desinscrire', 'desactiver', 'supprimer', 'annuler', 'resilier',
    'debaja', 'eliminar', 'borrar', 'cancelar', 'desactivar', 'desuscribir', 'excluir', 'descadastrar',
    // Le altre scritture il precarico le confronta senza accenti, e anche dentro una parola più lunga.
    'выйти', 'выход', 'вийти', 'вихід', 'αποσύνδεση', 'ログアウト', '로그아웃', '退出', '注销', '登出', 'الخروج', 'התנתק',
  ]);
  global.SN_LINK_SOSPETTO = { analizza, esame, frasi, avviso, PAROLE_AZIONE };
})(typeof globalThis !== 'undefined' ? globalThis : self);
