// La rete che toglie chi è l'utente dalle segnalazioni scritte da Filo (#1669): nome ed email dell'account, il nome che
// la memoria ricorda, la cartella personale, gli indirizzi email. PURA: l'identità la passa chi chiama. La regola vera sta nel prompt
// (SN_CONST.SEGNALAZIONE_SENZA_PERSONA); le prove in tests/unit/segnalazioneAnonima.test.mjs.

(function (global) {
  'use strict';

  const UTENTE = 'l\'utente';
  const EMAIL_ALTRUI = '[email]';
  // Il lookbehind non cambia cosa si trova: senza, su una riga lunga senza spazi il costo è quadratico.
  const EMAIL = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
  // Parole che un nome non è mai: «Filo» tolto da un feedback su Filo lo renderebbe illeggibile.
  const NON_NOMI = new Set(['filo', 'utente', 'l\'utente', 'lui', 'lei', 'io', 'il', 'lo', 'la', 'un', 'una', 'user']);
  // Pezzi di un cognome che da soli sono parole comuni («Della Valle» non toglie ogni «Della»).
  const PARTICELLE = new Set(['de', 'del', 'della', 'dei', 'di', 'da', 'dal', 'dalla', 'van', 'von', 'der', 'den', 'le', 'du', 'dos', 'das', 'mc', 'mac', 'st']);

  const NOME = '(\\p{Lu}[\\p{L}\'’-]*(?:[ ]\\p{Lu}[\\p{L}\'’-]*){0,2})';
  // Come la memoria scrive chi è l'utente: con lui come soggetto, mai «si chiama» di un cane o di un'azienda.
  const NEL_RICORDO = [
    new RegExp(`(?:^|[.;:!?\\n(\\]•-]\\s*|[Uu]tente\\s+)[Ss]i\\s+chiama\\s+${NOME}`, 'gu'),
    new RegExp(`[Nn]ome(?:\\s+(?:dell['’]\\s?utente|completo))?\\s*(?:è|e'|:)\\s*${NOME}`, 'gu'),
    new RegExp(`[Ee]ssere\\s+chiamat[oa]\\s+${NOME}`, 'gu'),
    new RegExp(`(?:[Ll]o|[Ll]a)\\s+(?:si\\s+)?chiam(?:a|i|ano|ino)\\s+${NOME}`, 'gu'),
    new RegExp(`[Uu]tente\\s*,\\s*${NOME}\\s*,`, 'gu'),
    new RegExp(`[Uu]tente\\s*\\(\\s*${NOME}\\s*\\)`, 'gu'),
    new RegExp(`[Uu]tente\\s+è\\s+${NOME}(?=\\s*(?:[,.;)\\n]|$))`, 'gu'),
    new RegExp(`(?:[Nn]ame\\s+is|[Ii]s\\s+called|[Gg]oes\\s+by)\\s+${NOME}`, 'gu'),
  ];

  function nomiDalRicordo(testo) {
    const trovati = new Set();
    const t = String(testo || '');
    for (const re of NEL_RICORDO) {
      re.lastIndex = 0;
      for (const m of t.matchAll(re)) {
        const nome = m[1].trim();
        const prima = nome.split(' ')[0].toLowerCase();
        if (!NON_NOMI.has(prima) && !NON_NOMI.has(nome.toLowerCase())) trovati.add(nome);
      }
    }
    return [...trovati];
  }

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, '[\'’]').replace(/\s+/g, '\\s+');

  // Le cartelle e i nomi di file perdono accenti e apostrofi («José D'Angelo» → «josedangelo»), e il Mac scrive gli
  // accenti staccati dalla lettera.
  const BASE = new Map([['ł', 'l'], ['ø', 'o'], ['đ', 'd'], ['ı', 'i']]);
  for (let c = 0xc0; c < 0x250; c++) {
    const lettera = String.fromCharCode(c).toLowerCase();
    const base = lettera.normalize('NFD').charAt(0);
    if (/[a-z]/.test(base)) BASE.set(lettera, base);
  }
  const VARIANTI = new Map();
  for (const [lettera, base] of BASE) VARIANTI.set(base, (VARIANTI.get(base) || base) + lettera);
  function elastica(testo) {
    return [...testo.normalize('NFC').toLowerCase().replace(/\s+/g, ' ')].map((c) => {
      if (c === ' ') return '(?:\\\\?\\s+|%20)';
      if (/['’]/.test(c)) return '[\'’]?';
      const base = BASE.get(c) || c;
      return /[a-z]/.test(base) ? `[${VARIANTI.get(base) || base}]\\p{M}*` : esc(c);
    }).join('');
  }

  const nomiVeri = (nomi) => (nomi || []).map((n) => String(n || '').replace(/\s+/g, ' ').trim())
    .filter((n) => /\p{L}/u.test(n) && !NON_NOMI.has(n.toLowerCase()));
  // Un cognome col trattino vale intero e a metà: «Núñez» da solo dice chi è quanto «Núñez-García».
  const pezziDelNome = (nome) => nome.split(' ').flatMap((x) => (x.includes('-') ? [x, ...x.split('-')] : [x]));
  const troppoComune = (p) => [...p].length < 3 || PARTICELLE.has(p.toLowerCase()) || NON_NOMI.has(p.toLowerCase());
  const dalPiuLungo = (a, b) => b.length - a.length;

  const interiDelNome = (nomi) => nomiVeri(nomi).filter((n) => n.includes(' ')).sort(dalPiuLungo);
  function pezziDeiNomi(nomi) {
    const pezzi = nomiVeri(nomi).flatMap(pezziDelNome).filter((p) => !troppoComune(p));
    return [...new Map(pezzi.map((p) => [p.toLowerCase(), p])).values()].sort(dalPiuLungo);
  }

  // Nome e cognome attaccati o legati («giuliaferraris», «giulia.ferraris», «ferraris-giulia»), in qualunque ordine e
  // anche solo due di tre; una particella può mancare. null per un nome di una parola sola.
  const LEGAME = '(?:[._+-]|%20){0,3}';
  function blocchi(nome) {
    const out = [];
    let particelle = '';
    const parole = nome.split(/[ -]+/).map((p) => p.replace(/\.$/, '')).filter(Boolean);
    parole.forEach((p, i) => {
      const k = p.toLowerCase();
      if (i < parole.length - 1 && (PARTICELLE.has(k) || NON_NOMI.has(k))) { particelle += elastica(p) + LEGAME; return; }
      out.push({ p, particelle, corpo: (particelle && `(?:${particelle})?`) + elastica(p) });
      particelle = '';
    });
    return out.sort((a, b) => b.p.length - a.p.length);
  }
  function legato(nome) {
    const b = blocchi(nome);
    if (b.length < 2) return b.length && b[0].particelle ? b[0].particelle + elastica(b[0].p) : null;
    const uno = b.map((x) => x.corpo).join('|');
    return `(?:${uno})(?:${LEGAME}(?:${uno}))+`;
  }
  // Sotto questa lunghezza un nome tutto attaccato può essere una parola («Rosa Rio»): vale come un pezzo solo.
  const LEGATO_SICURO = 8;

  // Un percorso, o un nome di file: lì una parola del nome non è mai testo comune, nemmeno in minuscolo. Le estensioni
  // si elencano perché «luce.it» è un sito.
  const FINE_PAROLA = '\\s«»"“”`<>|';
  const PERCORSO = new RegExp(`(?:^|[${FINE_PAROLA}])['‘(\\[]*(?:~?[\\\\/]|[a-z]:[\\\\/]|file:)[^${FINE_PAROLA}]*$`, 'iu');
  const FILE = new RegExp(`^[^${FINE_PAROLA}]*\\.(?:pdf|png|jpe?g|webp|gif|svg|heic|tiff?|bmp|psd|docx?|dotx?|odt|rtf|pages|pptx?|odp|key|xlsx?|xlsm|ods|numbers|csv|tsv|txt|md|markdown|log|json|xml|ya?ml|toml|ini|conf|srt|vtt|tex|epub|html?|css|js|mjs|ts|py|sh|ps1|bat|zip|rar|7z|tar|t?gz|iso|dmg|exe|msi|deb|rpm|mp3|m4a|wav|ogg|flac|mp4|mov|mkv|avi|webm|eml|vcf|ics|db|sqlite|bak|lnk|url)(?![\\p{L}\\p{N}])`, 'iu');
  // Si guarda solo il testo vicino, mai tutto quello che precede: su un testo lungo il costo sarebbe quadratico.
  const VICINO = 400;
  const primaDi = (tutto, pos) => tutto.slice(Math.max(0, pos - VICINO), pos);
  const dopoDi = (tutto, fine) => tutto.slice(fine, fine + VICINO);
  function inUnFile(tutto, pos, fine) {
    return /[\\/]/.test(tutto.charAt(pos - 1)) || PERCORSO.test(primaDi(tutto, pos)) || FILE.test(dopoDi(tutto, fine));
  }
  const attaccato = (tutto, pos, fine) => /[\p{L}\p{N}\\/_.@+%#=-]/u.test(tutto.charAt(pos - 1)) || /^(?:[\p{L}\p{N}\\/_@+-]|\.[\p{L}\p{N}])/u.test(dopoDi(tutto, fine));
  // Un cambio di maiuscole è un confine («CvGiulia», «GiuliaCV»); una cifra non fa parte del nome («giulia2»).
  function confini(tutto, pos, fine) {
    const [prima, dopo] = [tutto.charAt(pos - 1), tutto.charAt(fine)];
    return {
      sinistra: !/[\p{L}\p{M}]/u.test(prima) || (/\p{Ll}/u.test(prima) && /\p{Lu}/u.test(tutto.charAt(pos))),
      destra: !/\p{L}/u.test(dopo) || (/\p{Ll}/u.test(tutto.charAt(fine - 1)) && /\p{Lu}/u.test(dopo)),
    };
  }

  // Il nome della cartella personale può essere tutt'altro da quello dell'account («C:\Users\gferra82»). Si toglie solo
  // dietro la cartella che la contiene: da solo può essere una parola qualunque.
  const CARTELLE_DI_TUTTI = new Set(['root', 'admin', 'administrator', 'ubuntu', 'public', 'default']);
  function senzaCartella(t, cartella) {
    const parti = String(cartella || '').split(/[\\/]+/).filter(Boolean);
    const [sopra, nome] = parti.slice(-2);
    if (!nome || NON_NOMI.has(nome.toLowerCase()) || CARTELLE_DI_TUTTI.has(nome.toLowerCase())) return t;
    // Windows accorcia la cartella nei percorsi temporanei: «GFERRA~1».
    const corto = nome.replace(/[\s.]+/g, '').slice(0, 6);
    const forme = [elastica(nome), esc(encodeURIComponent(nome)), `${esc(corto)}~\\d`].join('|');
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(${esc(sopra)}(?:[\\\\/]+|%2F|%5C))(?:${forme})(?![\\p{L}\\p{N}])`, 'giu');
    return t.replace(re, '$1utente');
  }

  const PREPOSIZIONI = { a: 'all\'utente', ad: 'all\'utente', di: 'dell\'utente', da: 'dall\'utente', in: 'nell\'utente', su: 'sull\'utente', il: UTENTE, lo: UTENTE, la: UTENTE };
  const maiuscola = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const inizioFrase = (prima) => /(?:^|[.!?…]\s+|\n)\s*[«"“]?$/.test(prima);
  // Chi si presenta scrive il suo nome anche in minuscolo («ciao sono luca»), e lì non è mai la parola comune.
  // «sono» vale solo in apertura o dopo un saluto: «le icone sono rosa» resta un colore.
  const PRESENTAZIONE = /(?:(?:^|[^\p{L}])(?:mi\s+chiamo|io\s+sono|chiamami|my\s+name\s+is|i\s+am|i['’]m)|(?:^|[.!?…\n«"“(]|(?:^|[^\p{L}])(?:ciao|salve|buongiorno|buonasera|hey|hi|hello)[\s,!]*)\s*(?:sono|son))\s+$/iu;

  function ricuci(t) {
    return t
      .replace(/([Ll]['’]utente)\s*\(\s*(?:l'utente|\[email\])\s*\)/g, '$1')
      .replace(/([Ll]['’]utente)\s*,\s*l'utente\s*,\s*/g, '$1 ')
      .replace(/([Ll]['’]utente)\s+l'utente(?![\p{L}\p{N}])/gu, '$1');
  }

  function ripulisci(testo, identita) {
    let t = String(testo ?? '');
    if (!t) return t;
    const { nomi = [], email = [], cartella = '' } = identita || {};
    const proprie = new Set((email || []).map((e) => String(e || '').trim().toLowerCase()).filter(Boolean));
    t = t.replace(EMAIL, (m) => (proprie.has(m.toLowerCase()) ? m : EMAIL_ALTRUI));
    // `come` dice cosa mettere: 'utente' dentro un percorso o un nome di file, 'frase' nel testo, '' se non è il nome.
    const togli = (corpo, come) => {
      const re = new RegExp(`(?:(?<![\\p{L}\\p{N}'’\\\\/_-])(ad?|d[ai]|i[nl]|su|l[ao])\\s+)?(${corpo})`, 'giu');
      t = t.replace(re, (intero, prep, nome, da, tutto) => {
        const pos = da + intero.length - nome.length;
        const fine = da + intero.length;
        const modo = come({ tutto, nome, pos, fine, prep });
        if (!modo) return intero;
        if (modo === 'utente') return `${intero.slice(0, -nome.length)}utente`;
        if (prep) {
          const al = PREPOSIZIONI[prep.toLowerCase()];
          return /^\p{Lu}/u.test(prep) ? maiuscola(al) : al;
        }
        return inizioFrase(primaDi(tutto, da)) ? maiuscola(UTENTE) : UTENTE;
      });
    };
    const parola = (corpo) => `(?<![\\p{L}\\p{N}'’])(?:${corpo})(?![\\p{L}\\p{N}])`;

    for (const e of proprie) togli(parola(esc(e)), () => 'frase');
    t = senzaCartella(t, cartella);
    for (const nome of interiDelNome(nomi)) {
      togli(parola(elastica(nome)), ({ tutto, pos, fine }) => (inUnFile(tutto, pos, fine) ? 'utente' : 'frase'));
    }
    for (const corpo of nomiVeri(nomi).map(legato).filter(Boolean)) {
      togli(corpo, ({ tutto, nome, pos, fine }) => {
        const c = confini(tutto, pos, fine);
        const lettere = nome.replace(/%20|[^\p{L}]/gu, '').length;
        if (!c.destra || lettere < 4) return '';
        const file = inUnFile(tutto, pos, fine);
        if (lettere < LEGATO_SICURO) {
          const parolaComune = !/[^\p{L}\p{M}]/u.test(nome) && !/^\p{Lu}/u.test(nome);
          if (!c.sinistra || (parolaComune && !file)) return '';
        }
        return file || attaccato(tutto, pos, fine) ? 'utente' : 'frase';
      });
    }
    for (const { corpo } of nomiVeri(nomi).flatMap(blocchi).filter((b) => !troppoComune(b.p))) {
      togli(corpo, ({ tutto, pos, fine }) => {
        const c = confini(tutto, pos, fine);
        return c.sinistra && c.destra && inUnFile(tutto, pos, fine) ? 'utente' : '';
      });
    }
    // Nel testo una parola sola vale con la maiuscola, o dove chi scrive si presenta: «rosa» resta un colore.
    for (const p of pezziDeiNomi(nomi)) {
      togli(parola(esc(p)), ({ tutto, nome, pos, prep }) => (
        /^\p{Lu}/u.test(nome) || (!prep && PRESENTAZIONE.test(primaDi(tutto, pos))) ? 'frase' : ''));
    }
    return ricuci(t);
  }

  global.SN_SEGNALAZIONE_ANONIMA = { ripulisci, nomiDalRicordo };
})(typeof globalThis !== 'undefined' ? globalThis : self);

if (typeof module !== 'undefined' && module.exports) {
  module.exports = globalThis.SN_SEGNALAZIONE_ANONIMA;
}
