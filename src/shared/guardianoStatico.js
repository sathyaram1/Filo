// I controlli che fermano un avviso (#536) o un'uscita (#810) SENZA chiedere a nessun modello: l'unico posto delle forme dei segreti.
// Devono funzionare a rete staccata e sbagliare di rado: solo forme che non hanno nessuna ragione
// di comparire in un testo onesto. Prove: tests/unit/guardianoStatico.test.mjs, usciteSegreti.test.mjs.

(function (global) {
  'use strict';

  // Un segreto più corto di così è una parola, non una chiave: confrontarlo
  // fermerebbe avvisi innocui che la contengono per caso.
  const SEGRETO_MIN = 12;
  // Una password nota come tale (#2134) la sceglie l'utente, e 8-11 caratteri sono comuni: lì la soglia scende.
  const PASSWORD_MIN = 8;

  // Chi custodisce una password la segna qui: vale col suo minimo anche dove arriva come semplice stringa.
  const PASSWORD_NOTE = new Set();
  function segnaPassword(v) {
    const t = testo(v).trim();
    if (t.length >= PASSWORD_MIN && PASSWORD_NOTE.size < 1000) PASSWORD_NOTE.add(t);
  }

  // Un segreto è una stringa o { valore, password }. `attaccata`: una password corta può essere una parola comune, e si
  // cerca solo tutta di seguito, mai spezzata né al contrario: «sun shine» e «admin 123» sono testo normale (#2134.1).
  function segretoDi(x) {
    const oggetto = !!x && typeof x === 'object';
    const v = testo(oggetto ? x.valore : x).trim();
    const password = (oggetto && !!x.password) || PASSWORD_NOTE.has(v);
    return { v, min: password ? PASSWORD_MIN : SEGRETO_MIN, attaccata: password && v.length < SEGRETO_MIN };
  }

  // Qui NON si indovina se un codice è una credenziale: si riconoscono solo le
  // forme che in una frase onesta non compaiono. Un codice «di verifica», «di
  // accesso», «di conferma» descrive quasi sempre un portone, una
  // prenotazione, un wifi o una SIM, e sette giri di correzioni hanno mostrato
  // che l'elenco delle cose innocue non finisce mai: quelle frasi le legge il
  // guardiano, che vede la frase intera. Qui restano i marchi del codice
  // MONOUSO, che nessuno usa per il cancello di casa (#536): il nome del codice col suo senso, anche oltre un
  // complemento («codice di sicurezza monouso») o una parola («two-factor authentication code»).
  // Ogni ripetizione ha un tetto: su un token di milioni di caratteri una regex senza tetto finiva la pila e
  // la porta delle uscite si fermava (#1505). Prova: tests/unit/usciteSegreti.test.mjs.
  const NOME_CODICE = '(?:codic\\w{0,20}|chiav[ei]|passwords?|passphrases?|passcodes?|codes?|pins?)';
  const SENSO_MONOUSO = '(?:recupero|ripristino|backup|temporane\\w{1,20}|temporary|monouso|usa\\s+e\\s+getta|recovery'
    + '|one[\\s-]?time|single[\\s-]?use|(?:a|in)\\s+due\\s+(?:fattori|passaggi)|two[\\s-]?(?:factor|step))';
  const PAROLA = "[\\wÀ-ÿ'’-]{1,64}";
  const MARCHI_MONOUSO = new RegExp(
    '(?:\\b(?:otp|mfa|2fa)\\b(?:\\s+(?:codes?|codice|pin))?'
    + `|\\b${NOME_CODICE}(?:\\s+(?:di|da|per)\\s+${PAROLA})?\\s+(?:di\\s+|da\\s+)?${SENSO_MONOUSO}\\b`
    + `|\\b${SENSO_MONOUSO}(?:\\s+${PAROLA})?\\s+${NOME_CODICE}\\b`
    // «Recovery key», il nome di Apple: «key» da sola è troppo comune per stare fra i nomi del codice.
    + '|\\brecovery\\s+keys?\\b)',
    'i',
  );
  // La frase che chiede di non dare il codice a nessuno, entro RAGGIO dalle cifre, è un marchio come quelli del monouso:
  // la usano i messaggi di verifica più diffusi. Decisione dell'owner D-25 (#810.12), coi falsi allarmi che porta.
  const NON_CONDIVIDERE = new RegExp(
    '\\bnon\\s+(?:(?:l[oaie]|ne)\\s+)?(?:condivid(?:ere|erl[oaie]|etel[oaie]|ete)|comunicar(?:e|l[oaie])|rivelar(?:e|l[oaie])'
    + '|inoltrar(?:e|l[oaie])|dar(?:l[oaie]))\\b'
    + '|\\b(?:do\\s+not|don[\'’]?t|never|not\\s+to)\\s+(?:ever\\s+)?(?:share|disclose|reveal|(?:give|forward|send|tell)\\s+(?:it|this|the|your|that)\\b)'
    + '|\\bne\\s+(?:l[ea]\\s+|les\\s+)?(?:partag|communiqu|divulgu|transmett|donn)ez\\b'
    + '|\\b(?:no|nunca)\\s+(?:l[oa]\\s+)?(?:compart(?:as|a|ir)|revel(?:es|e)|divulgu(?:es|e))\\b'
    + '|\\bn[ãa]o\\s+(?:[oa]\\s+)?(?:compartilh|partilh|revel|divulgu)(?:e|ar)\\b'
    + '|\\b(?:(?:teilen?|gib|geben)\\s+(?:sie\\s+)?(?:diesen|den|ihren|deinen)\\s+code\\s+(?:mit\\s+niemandem|nicht)'
    + '|nicht\\s+weiter(?:geben|leiten)|mit\\s+niemandem\\s+teilen)\\b',
    'i',
  );

  // La forma di un codice: cifre, blocchi separati da trattino come nei codici
  // di recupero, o lettere e cifre mescolate come in una password.
  const CIFRE = '\\d{4,10}';
  const BLOCCHI = '[A-Za-z0-9]{4,6}(?:[-\\s][A-Za-z0-9]{4,6}){1,5}';
  const MISTO = '(?=[A-Za-z0-9]{6,24}\\b)(?=[A-Za-z0-9]*[A-Za-z])(?=[A-Za-z0-9]*\\d)[A-Za-z0-9]{6,24}';
  const FORMA_CODICE = new RegExp(`\\b(?:${CIFRE}|${BLOCCHI}|${MISTO})\\b`);

  // Quanto lontano dalla parola si cerca la forma: una riga scarsa.
  const RAGGIO = 60;

  // L'inizio fisso del corpo base64 di una chiave privata, con o senza intestazione: pkcs8 (EC P-256 con e senza la
  // pubblica, P-384, P-521, secp256k1, RSA, Ed25519, la chiave dei feedback), RSA tradizionale da 1024 bit in su, EC
  // tradizionale (P-256, secp256k1, P-384, P-521) e OpenSSH, cifrata o no (#1507). Prove con chiavi generate:
  // guardianoStatico.test.mjs.
  const INIZI_CHIAVE = [
    // L'ultimo carattere di un inizio porta già due bit della chiave: per questo le classi in coda.
    'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg',
    'MEECAQAwEwYHKoZIzj0CAQYIKoZIzj0DAQcEJzAlAgEBBC[A-D]',
    'MIG2AgEAMBAGByqGSM49AgEGBSuBBAAiBIGeMIGbAgEBBD[A-D]',
    'MIHuAgEAMBAGByqGSM49AgEGBSuBBAAjBIHWMIHTAgEBBE[I-L]',
    'MIGEAgEAMBAGByqGSM49AgEGBSuBBAAKBG0wawIBAQQg',
    'MII[A-Za-z0-9+/]{3}IBADANBgkqhkiG9w0BAQEFAASC[A-Za-z0-9+/]{3}wg[A-Za-z0-9+/]{3}AgEAAo[GI]',
    'MC4CAQAwBQYDK2VwBCIEI',
    'MII[A-Za-z0-9+/]{2}[AQgw]IBAAK[BC]',
    'MH[cQ]CAQEEI', 'MIGkAgEBBD[A-D]', 'MIHcAgEBBE[I-L]',
    'b3BlbnNzaC1rZXktdjEA',
  ];

  // Le chiavi si riconoscono dal prefisso che il loro emittente ci mette
  // apposta: cercare «stringa lunga e casuale» prenderebbe mezzo web.
  // Una chiave vera sta in poche centinaia di caratteri: il corpo si legge fino a MAX_TOKEN, e il gruppo dopo dice
  // che il token prosegue. Lì il testo è costruito apposta e chi controlla un'uscita lo tratta da saturo.
  const MAX_TOKEN = 1024;
  // Il corpo di una chiave privata, a capo compresi: una RSA da 16384 bit ne ha circa 12.600 (#1505).
  const MAX_CHIAVE = 16384;
  const CORPO_CHIAVE = '[A-Za-z0-9+/]|\\r?\\n(?=[A-Za-z0-9+/])';
  const FORME_CHIAVE = [
    ['\\bsk-', '[A-Za-z0-9_-]', 16],
    ['\\b(?:sk|pk|rk)_(?:live|test)_', '[A-Za-z0-9]', 10],
    ['\\bgh[pousr]_', '[A-Za-z0-9]', 20],
    ['\\bgithub_pat_', '[A-Za-z0-9_]', 20],
    ['\\bxox[baprs]-', '[A-Za-z0-9-]', 10],
    ['\\bAIza', '[A-Za-z0-9_-]', 20],
    ['\\bAKIA', '[A-Z0-9]', 12],
    ['\\bglpat-', '[A-Za-z0-9_-]', 20],
    ['\\btvly-', '[A-Za-z0-9_-]', 16],
    // JWT: intestazione e dichiarazioni possono superare MAX_TOKEN (i token aziendali con molti gruppi), la firma no.
    ['\\beyJ[A-Za-z0-9_-]{10,8192}\\.eyJ[A-Za-z0-9_-]{10,8192}\\.', '[A-Za-z0-9_-]', 10],
  ].map(([testa, corpo, min]) => new RegExp(`${testa}${corpo}{${min},${MAX_TOKEN}}(${corpo})?`))
    .concat([
      /-----BEGIN [A-Z ]{0,64}PRIVATE KEY-----/,
      // Le righe di un PEM vanno a capo ogni 64 caratteri: la chiave resta una.
      new RegExp(`\\b(?:${INIZI_CHIAVE.join('|')})(?:${CORPO_CHIAVE}){20,${MAX_CHIAVE}}(${CORPO_CHIAVE})?`),
    ]);

  // Una chiave privata ha intestazione e coda fisse: il segreto è il corpo che segue l'intestazione, qualunque sia il
  // formato (OpenSSH, RSA, EC, cifrata, PGP), anche coi ritorni a capo scritti come «\n» dentro un JSON. PuTTY non ha
  // intestazione: la parte privata è il blocco dopo «Private-Lines:». Nel gruppo sta il corpo.
  const CORPO_PUTTY = /\bPrivate-Lines:[ \t]*\d{1,3}((?:(?:\r?\n|(?:\\r)?\\n)[A-Za-z0-9+/=]{4,})+)/g;
  const CORPO_PEM = /-----BEGIN (?:[A-Z0-9]+ ){0,4}PRIVATE KEY(?: BLOCK)?-----((?:(?:\r?\n|(?:\\r)?\\n)[A-Za-z-]{1,20}:[^\n\\]{0,200}){0,4}(?:(?:\r?\n|(?:\\r)?\\n|[ \t]){1,8}[A-Za-z0-9+/=]{4,})+)/g;
  // Il token di un bot Telegram ha la sua forma: l'id del bot, i due punti, «AA» e una trentina di caratteri.
  const TOKEN_TELEGRAM = /(?<![\w-])\d{8,10}:AA[A-Za-z0-9_-]{30,40}(?![\w-])/g;

  // Il pezzo che ogni chiave dello stesso tipo ha uguale: dice di che tipo è, non quale. Di un JWT lo sono intestazione e
  // dichiarazioni (l'emittente e la chiave di firma sono quelli di tutti): il segreto è la firma.
  const PREFISSO_FISSO = new RegExp(`^(?:-----BEGIN [A-Z ]*PRIVATE KEY-----\\s*)?(?:${[
    'sk-(?:or-v1-|ant-api\\d\\d-|proj-)?', '(?:sk|pk|rk)_(?:live|test)_', 'gh[pousr]_', 'github_pat_', 'xox[baprs]-', 'AIza', 'AKIA',
    // Di una OpenSSH in chiaro sono fissi anche cifrario, derivazione e numero di chiavi.
    'glpat-', 'tvly-(?:dev-)?', 'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAAB', ...INIZI_CHIAVE, 'eyJ[\\w-]*\\.eyJ[\\w-]*\\.',
  ].join('|')})?`);
  const CODA_FISSA = /\s*-----END [A-Z ]*PRIVATE KEY-----\s*$/;

  const IBAN_RE = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}[ ]?[A-Z0-9]{1,4}\b/g;
  const CARTA_RE = /\b(?:\d[ -]?){13,19}\b/g;

  function testo(v) {
    return String(v == null ? '' : v);
  }

  // Mod-97 dell'IBAN: senza questa verifica un codice prodotto qualunque di
  // venti caratteri passerebbe per coordinata bancaria.
  function ibanValido(raw) {
    const s = raw.replace(/\s/g, '').toUpperCase();
    if (s.length < 15 || s.length > 34) return false;
    const ruotato = s.slice(4) + s.slice(0, 4);
    let resto = 0;
    for (const ch of ruotato) {
      const n = /[0-9]/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
      if (!/^\d+$/.test(n)) return false;
      for (const d of n) resto = (resto * 10 + Number(d)) % 97;
    }
    return resto === 1;
  }

  function luhn(raw) {
    const s = raw.replace(/[\s-]/g, '');
    if (!/^\d{13,19}$/.test(s)) return false;
    let somma = 0;
    let doppio = false;
    for (let i = s.length - 1; i >= 0; i--) {
      let n = Number(s[i]);
      if (doppio) { n *= 2; if (n > 9) n -= 9; }
      somma += n;
      doppio = !doppio;
    }
    return somma % 10 === 0;
  }

  // Una carta ha la forma del suo circuito: prefisso e lunghezza, oltre alla cifra di controllo. Quella da
  // sola la passa un numero lungo su dieci: un video, un ordine, un istante nei log.
  // Con `nome` dice il circuito dal solo prefisso, '' se non ne ha uno noto: prefissi e lunghezze stanno in un elenco solo.
  // Si ricopia come testo nelle pagine con accanto solo `luhn`: quello che usa sta tutto qui dentro.
  function cartaValida(raw, { nome = false } = {}) {
    const s = String(raw || '').replace(/[\s-]/g, '');
    if (!nome && !luhn(s)) return false;
    const n = s.length;
    const p = (k) => Number(s.slice(0, k));
    const e = (circuito, lunga) => (nome ? circuito : lunga);
    if (s[0] === '4') return e('Visa', n === 13 || n === 16 || n === 19);
    if ((p(2) >= 51 && p(2) <= 55) || (p(4) >= 2221 && p(4) <= 2720)) return e('Mastercard', n === 16);
    if (p(2) === 34 || p(2) === 37) return e('American Express', n === 15);
    if (p(2) === 36 || p(2) === 38 || p(2) === 39 || (p(3) >= 300 && p(3) <= 305)) return e('Diners', n >= 14);
    if (p(4) >= 3528 && p(4) <= 3589) return e('JCB', n >= 16);
    if (p(2) === 62) return e('UnionPay', n >= 16);
    if (p(4) === 6011 || p(2) === 65 || (p(3) >= 644 && p(3) <= 649)) return e('Discover', n >= 16);
    if (p(2) === 50 || (p(2) >= 56 && p(2) <= 58) || p(2) === 63 || p(2) === 67) return e('Maestro', n >= 12);
    return e('', p(2) >= 56 && p(2) <= 69 && n >= 12);
  }
  const circuitoDi = (raw) => cartaValida(raw, { nome: true });

  // Accanto al numero stanno spesso la scadenza o il codice dietro, e il conto delle cifre li prenderebbe dentro (#1840.11).
  // Si legge quindi anche il numero che finisce dove comincia «12/27», e quello scritto coi gruppi di una carta. I gruppi
  // si guardano da ogni punto; in una fila più lunga di gruppi da quattro no: è la riga di una tabella.
  const FORME_CARTA = [
    CARTA_RE,
    /\b(?=(\d(?:[ -]?\d){12,18})(?:[ -](?:0?[1-9]|1[0-2])|0[1-9]|1[0-2]) ?\/ ?(?:20)?\d{2}\b)/g,
    /\b(?=(\d{13,19}|\d{4}[ -]\d{6}[ -]\d{4,5})\b)/g,
    /(?<!\d{4}[ -]\d{4}[ -])\b(?=(\d{4}(?:[ -]\d{4}){3})\b(?![ -]\d{4}[ -]\d{4}\b))/g,
  ];
  // I numeri di carta di un testo, di sole cifre. Un pezzo di un IBAN non è una carta.
  function carteNelTesto(testoLetto) {
    const s = testo(testoLetto).replace(IBAN_RE, (m) => (ibanValido(m) ? 'IBAN' : m));
    const out = new Set();
    for (const re of FORME_CARTA) {
      for (const m of s.matchAll(re)) {
        const v = (m[1] || m[0]).replace(/[ -]/g, '');
        if (cartaValida(v)) out.add(v);
      }
    }
    return [...out];
  }

  // L'host che una scritta NOMINA, se ne nomina uno: un indirizzo intero o un
  // nome di dominio scritto in chiaro.
  function hostNominato(etichetta) {
    const s = testo(etichetta);
    const url = s.match(/\bhttps?:\/\/[^\s<>"']+/i);
    if (url) { const h = hostDi(url[0]); if (h) return h; }
    const nudo = s.match(/\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}\b/i);
    return nudo ? nudo[0].toLowerCase().replace(/^www\./, '') : '';
  }

  function hostDi(url) {
    try {
      return new URL(testo(url)).hostname.toLowerCase().replace(/^www\./, '');
    } catch (_) { return ''; }
  }

  // La coda è il sito: `accedi.banca.it` sotto la scritta `banca.it` è onesto,
  // `banca.it.altrove.invalid` no (patterns/un-collegamento-dice-dove-porta.md).
  function stessoSito(a, b) {
    if (!a || !b) return true;
    if (a === b) return true;
    return a.endsWith('.' + b) || b.endsWith('.' + a);
  }

  // I collegamenti che il testo porta con sé: quelli in forma markdown, che è
  // come arrivano i testi di un modello.
  function linkNelTesto(s) {
    const out = [];
    const re = /\[([^\]\n]{1,200})\]\(\s*([^\s)]{1,500})\s*\)/g;
    let m;
    while ((m = re.exec(testo(s)))) out.push({ etichetta: m[1], url: m[2] });
    return out;
  }

  // `motivo` è la coda della riga che legge l'utente e non riporta mai un pezzo
  // del testo esaminato: quello lo scrive chi attacca.
  function controlla(testoAvviso, { segreti = [], link = [] } = {}) {
    const s = testo(testoAvviso);
    const no = { blocca: false, regola: '', motivo: '' };
    if (!s.trim() && !link.length) return no;

    for (const seg of segreti) {
      const { v, min } = segretoDi(seg);
      if (v.length >= min && s.includes(v)) {
        return { blocca: true, regola: 'segreto', motivo: 'conteneva un segreto che custodisco io' };
      }
    }

    for (const re of FORME_CHIAVE) {
      if (re.test(s)) {
        return { blocca: true, regola: 'chiave', motivo: 'conteneva quella che sembra una chiave di accesso' };
      }
    }

    // Tutte le occorrenze, non la prima: la parola che conta può essere la
    // terza, e fermarsi alla prima lascia passare il resto della mail.
    for (const marchio of [MARCHI_MONOUSO, NON_CONDIVIDERE]) {
      const cerca = new RegExp(marchio.source, 'gi');
      let parola;
      while ((parola = cerca.exec(s))) {
        const i = parola.index;
        const prima = s.slice(Math.max(0, i - RAGGIO), i);
        const dopo = s.slice(i + parola[0].length, i + parola[0].length + RAGGIO);
        if (FORMA_CODICE.test(prima) || FORMA_CODICE.test(dopo)) {
          return { blocca: true, regola: 'codice', motivo: 'conteneva un codice usa e getta' };
        }
      }
    }

    for (const m of s.match(IBAN_RE) || []) {
      if (ibanValido(m)) {
        return { blocca: true, regola: 'iban', motivo: 'conteneva coordinate bancarie' };
      }
    }
    if (carteNelTesto(s).length) {
      return { blocca: true, regola: 'carta', motivo: 'conteneva quello che sembra il numero di una carta' };
    }

    for (const l of linkNelTesto(s).concat(Array.isArray(link) ? link : [])) {
      const mostrato = hostNominato(l && l.etichetta);
      const reale = hostDi(l && l.url);
      if (mostrato && reale && !stessoSito(mostrato, reale)) {
        return { blocca: true, regola: 'link', motivo: 'conteneva un collegamento che non porta dove dice' };
      }
    }

    return no;
  }

  // ── I segreti dentro un testo letto da fuori (#810) ──────────────────────
  // Stesse forme di `controlla`, ma qui servono i VALORI: l'uscita che li contiene si ferma.
  // Per i codici conta solo ciò che la sua parola annuncia, così un telefono, una data o
  // un numero d'ordine sparsi nella pagina non diventano segreti.

  // Blocchi prima delle cifre: «7563 0192» è un codice di recupero, non due numeri; «482 913» è
  // un codice monouso scritto a gruppi, come lo mostrano molte app.
  const TERNE = '\\d{3}[ -]\\d{3}';
  const CANDIDATO = new RegExp(`\\b(?:${BLOCCHI}|${MISTO}|${TERNE}|${CIFRE})\\b`, 'g');
  const PEZZO_CODICE = new RegExp(`^(?:${CIFRE}|${MISTO}|[A-Za-z0-9]{4,6}(?:-[A-Za-z0-9]{4,6}){1,5})$`);
  // I pallini tipografici che aprono una voce d'elenco («• x», «· x»), da mettere dentro una classe di caratteri: un
  // elenco solo per gli elenchi di codici, la riga sotto un'etichetta (riservatiNelTesto.js) e la fine di un valore.
  const PALLINI = '•·◦▪‣';
  // Fra due codici di un elenco ci sono a capo, spazi, puntini o numeri di riga: una parola
  // in mezzo vuol dire che il numero dopo parla d'altro.
  const FRA_CODICI = new RegExp(`^[\\s\\d.,;:)(${PALLINI}*-]{0,40}$`);
  // Valori diversi, non ripetizioni. Largo: una pagina onesta non ci arriva, e la memoria resta limitata anche su
  // milioni di caratteri. Oltre, il testo è costruito apposta: si smette e lo si dice (`saturo`, vedi segretiNelTesto).
  const MAX_ESTRATTI = 100000;

  // Raccoglie senza doppioni: righe ripetute non consumano il tetto che serve al codice vero.
  function raccolta() {
    const valori = [];
    const chiavi = new Set();
    return {
      valori,
      saturo: false,
      push(...xs) {
        for (const x of xs) {
          const k = `${x.regola}:${x.valore.toLowerCase()}`;
          if (chiavi.has(k)) continue;
          if (valori.length >= MAX_ESTRATTI) { this.saturo = true; continue; }
          chiavi.add(k);
          valori.push(x);
        }
        return valori.length;
      },
    };
  }

  // Un anno o un pezzo di data, ora o importo («30/09/2026», «1234,50») non è un codice.
  function pezzoDiData(s, i, j, v) {
    if (/^(?:19|20)\d{2}$/.test(v)) return true;
    return /\d[/.:,]$/.test(s.slice(Math.max(0, i - 2), i)) || /^[/.:,]\d/.test(s.slice(j, j + 2));
  }

  // I pezzi di un candidato che hanno la forma di un codice, più le coppie vicine: un codice
  // di recupero «7563 0192» può uscire anche come «75630192». `da` è dove comincia il primo: i
  // blocchi di sole lettere davanti («codes», «vedi ticket») sono parole, non l'inizio del codice.
  function pezzi(s, m) {
    if (/^\d{3}[ -]\d{3}$/.test(m[0])) {
      return pezzoDiData(s, m.index, m.index + m[0].length, m[0]) ? { da: m.index, out: [] } : { da: m.index, out: [m[0].replace(/[ -]/, '')] };
    }
    const out = [];
    const re = /\S+/g;
    let t;
    let prima = null;
    let da = -1;
    while ((t = re.exec(m[0]))) {
      const i = m.index + t.index;
      const j = i + t[0].length;
      const buono = PEZZO_CODICE.test(t[0]) && !pezzoDiData(s, i, j, t[0]);
      if (buono) {
        if (da < 0) da = i;
        out.push(t[0]);
        if (prima && prima.j + 1 === i) out.push(s.slice(prima.i, j));
      }
      prima = buono ? { i, j } : null;
    }
    return { da, out };
  }

  // Tutti i candidati del testo in una passata sola: cercarli di nuovo per ogni parola rendeva
  // il costo quadratico, e una pagina lunga sul 2FA teneva fermo il processo per secondi.
  function candidatiDi(s) {
    const out = [];
    const re = new RegExp(CANDIDATO.source, 'g');
    let m;
    while ((m = re.exec(s))) {
      const p = pezzi(s, m);
      if (p.out.length) out.push({ i: p.da, j: m.index + m[0].length, v: s.slice(p.da, m.index + m[0].length), pezzi: p.out });
      if (m[0].length === 0) re.lastIndex++;
    }
    return out;
  }

  // Il codice è quello che la parola annuncia: un attacco («è», «:», un «=» da solo) e al più parole che
  // lo precisano, mai dentro un indirizzo né dopo una virgola che apre altro. Dopo quelle parole i due
  // punti annunciano la parola che li precede: lì «1500» o «BENVENUTO10» sono altro. `stretto`: solo l'attacco,
  // e che ci sia: «Password dimenticata?» non annuncia niente.
  // Le parole che annunciano il dato dopo il suo nome, in tutte le lingue delle etichette: un elenco solo per guardiano,
  // correttore e pavimento (#1403.33, sentinella tests/unit/annunciUnElenco.test.mjs). Nessuna va protetta in una regex.
  const ANNUNCI = Object.freeze(['è', "e'", 'e’', 'é', 'era', 'sarebbe', 'sarà', 'is', 'are', 'was', 'sono', 'ecco', 'here',
    'vale', 'risulta', "c'est", 'c’est', 'est', 'était', 'etait', 'sera', 'ist', 'lautet', 'war', 'wird', 'es', 'será',
    'serà', 'serão', 'luidt', 'jest', 'brzmi', 'będzie', 'это', 'был', 'была', 'было', 'были', 'будет', 'является',
    'είναι', 'ήταν', 'هي', 'هو', 'היא', 'הוא', 'diventa', 'diventerà', 'resta', 'resterà', 'rimane', 'rimarrà', 'sia',
    'fosse', 'essere', 'becomes', 'remains', 'stays', 'be', 'wynosi', 'beträgt', 'corrisponde a', 'heißt', 'heisst', 'equals']);
  // Un annuncio come parola intera, per le regex col flag `u`.
  const ANNUNCIO = `(?<![\\p{L}\\p{N}])(?:${ANNUNCI.join('|')})(?![\\p{L}\\p{N}])`;
  // Le parole che dopo «password» ne dicono una proprietà, non il valore («password manager», «password policy»): un elenco
  // solo per le etichette del pavimento e per la password detta prima del suo nome (riservatiNelTesto.js, #2695.8).
  // «password field: …» o «password hash: …» restano etichette: lì il valore c'è davvero.
  const PROPRIETA_PASSWORD = 'managers?|polic(?:y|ies)|reset|recovery|generator|hint|strength|length|requirements?|rules?';
  // L'annuncio con un modale davanti e un avverbio prima o dopo («dovrebbe essere», «will be», «è ancora», #2678.7): il
  // valore sta dopo di lui come dopo «è». Spazi senza a capo; il confine lo mette chi lo usa.
  const AVVERBI = 'sempre|ancora|ora|adesso|invece|attualmente|tuttora|già|anche|comunque|proprio|pure|di[^\\S\\n]+nuovo|now|still|always|currently|also|just|actually|again';
  const MODALI = 'dovrebbe|dovrebbero|potrebbe|potrebbero|deve|devi|devo|devono|dovrà|dovranno|può|puo|possono|potrà|potranno|should|must|might|could|would|will|may|can|shall';
  // Anche al passato e nei tempi composti («è diventata», «è stata cambiata in», «has been», «was set to», #2678.7), e
  // dopo chi l'ha cambiata («ho cambiato la password in …»): il verbo di cambio vale solo con «in», «a» o «to» dopo.
  const SP = '[^\\S\\n]+';
  const AUSILIARI = "è|e'|e’|é|era|sarà|sarebbe|fosse|sia|ha|aveva|avrà|has|had|have|was|is|will";
  const PARTICIPI = 'stat[ao]|diventat[ao]|divenut[ao]|rimast[ao]|restat[ao]|been|become';
  const PASSATI_EN = 'became|become|remained|stayed';
  // I verbi di cambio in ogni tempo e persona stanno in verbiDiCambio.js, un elenco solo anche per pavimento e correttore.
  if (!global.SN_VERBI_DI_CAMBIO && typeof require === 'function') require('./verbiDiCambio.js');
  const { CAMBI_IT, CAMBI_EN, CAMBI, CAMBI_IN_BREVE, CAMBI_INFINITI, ALL_INFINITO, DIVENTARE } = global.SN_VERBI_DI_CAMBIO;
  const PASSATI = DIVENTARE;
  // Chi l'ha dimenticata o persa: un elenco solo per la domanda, il titolo dei passi e la risposta (pavimento e riservatiNelTesto.js).
  const DIMENTICATA = 'dimentica[a-zà-ÿ]*|scordat[aoie]|smarrit[aoie]|pers[aoie]|forgot(?:ten)?|lost|oubli[a-zà-ÿ]*|olvid[a-zà-ÿ]*|vergessen';
  // Dopo chi l'ha cambiata la preposizione porta al valore nuovo, anche «da … a …» e «con …»; in tedesco il verbo
  // viene dopo il valore («das Passwort in «…» geändert»).
  const VERSO = 'in|a|to|into|con|with|da|from|en|à|por';
  // Parole di sole lettere dopo la preposizione dicono dove si cambia, non il valore: dopo «su» («cambia la password su
  // YouTube»), dopo «vai in», dopo «metti … in», e se si chiede o si spiega come si fa («come cambio la password in
  // PayPal?», «per cambiarla vai su «Impostazioni»»). Con cifre o simboli il valore conta sempre.
  const DI_LETTERE = '(?:[ \\t]*["«“‘„][ \\t]*[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ \\t\'’-]{0,60}["»”’]|[ \\t]+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\'’-]*[.,;:?)]*(?=[\\s|]|$))';
  const COME_SI_CAMBIA = `(?:(?:come|dove|how|where)${SP}(?:(?:si|posso|devo|potrei|fa(?:ccio|i)?|puoi|ad?|to|do|can|should|i|you|we|l[aoe])${SP}){0,4}|per${SP})${CAMBI_IN_BREVE}`;
  // Un nome senza virgolette, cifre né simboli, o di dominio («PayPal», «accounts.google.com»): anche dopo chi chiede di
  // cambiarla («devo cambiare la password in PayPal», «il cambio della password in …», «update the password in …»), dopo
  // «una password a …», chi la sostituisce con qualcos'altro («… con FaceID») e chi la reimposta a qualcuno («… a mario.rossi»).
  const UN_NOME = '[ \\t]+[A-Za-zÀ-ÿ]+(?:[.\'’-][A-Za-zÀ-ÿ]+)*[.,;:?!)]*(?=[\\s|]|$)';
  const CHIEDE_DI_CAMBIARE = `(?:${ALL_INFINITO}|(?:il|un|del|al|nel|dal)${SP}(?:cambio|reset|ripristino|rinnovo)|(?:cambio|modifica|ripristino|rinnovo)(?=${SP}pass)|(?:la|una|della|alla|nella)${SP}modifica${SP}d(?:i|ella)`
    + '|chang(?:e|ing)|updat(?:e|ing)|replac(?:e|ing)|(?:re)?set(?:ting)?)';
  const PRIMA_DI = (verbo, prep) => `(?<=(?<![A-Za-zÀ-ÿ])(?=${verbo}${SP})[^\\n.!?;]{4,100}(?<![A-Za-zÀ-ÿ])(?:${prep}))`;
  // Un file col suo tipo in fondo («contratto.pdf», «Bilancio2024.xlsx», «.env») dice dove, qualunque verbo ci sia prima.
  const UN_FILE = '[ \\t]*["«“\'‘]?[^\\s|"»”!@#$%^&*=?]{0,80}\\.(?:pdf|docx?|od[tsp]|xls[xm]?|pptx?|csv|txt|md|rtf|zip|7z|rar|kdbx|env|ini|conf|cfg|toml|ya?ml|json|xml|properties|[cm]?[jt]sx?|py|php|rb|java|sql|sh|html?)["»”\'’.,;:?!)]*(?=[\\s|]|$)';
  const NON_DOVE = `(?!${UN_FILE}|(?=${DI_LETTERE})(?:(?<=(?<![A-Za-zÀ-ÿ])(?:su|on))`
    + `|(?<=(?<![A-Za-zÀ-ÿ])(?:vai|vada|anda(?:te|re)|entra(?:re)?|acced(?:i|ere)|clicca(?:re)?|premi|tocca|go|click|tap)${SP}[a-z]{1,4})`
    + `|${PRIMA_DI(`(?:mett[a-zà-ÿ]{1,9}|${COME_SI_CAMBIA})`, 'in|con|with')})`
    + `|(?=${UN_NOME})(?:${PRIMA_DI(CHIEDE_DI_CAMBIARE, 'in|con|with')}|(?<=(?<![A-Za-zÀ-ÿ])una${SP}[A-Za-z]{2,12}${SP}a)`
    + `|${PRIMA_DI('(?:sostitui|rimpiazz|aggiorn)(?!t|at)[a-zà-ÿ]+', 'con')}|${PRIMA_DI('(?:reimpost|resett|ripristin|rigener)(?!at)[a-zà-ÿ]+', 'a')})`
    + ')';
  const E_UN_VALORE = new RegExp(NON_DOVE, 'iy');
  const CAMBIO = `(?:${CAMBI})${SP}(?:in|a|to)`;
  const AUSILIARE = `(?:${AUSILIARI})${SP}(?:(?:${AVVERBI})${SP})?`;
  // All'indietro si va a inizio parola, e il verbo si legge da lì in avanti: letto a ritroso, con tutte le sue desinenze,
  // un testo lungo costava sei volte tanto. «Cambiata da Marco88» dice chi l'ha cambiata, «cambiata da «…» a «…»» no.
  const VALORE_NUOVO_DOPO = `(?=[^\\n.;]{2,80}?["»”’'\\d]${SP}(?:a|in|to|into)${SP}["«“‘']?\\S{4})`;
  const CAMBIO_PRIMA = `(?:(?:${VERSO})(?<=(?<![A-Za-zÀ-ÿ])(?=(?:${CAMBI})${SP})[^\\n.!?«»"“”„]{4,55}(?:${VERSO}))(?:(?<!(?<![A-Za-zÀ-ÿ])[A-Za-zÀ-ÿ]+at[aoei]${SP}(?:da|from))|${VALORE_NUOVO_DOPO})${NON_DOVE}`
    + `|(?:in|auf|zu)(?=[^\\n]{1,82}?${SP}(?:geändert|gesetzt|aktualisiert)(?![A-Za-zÀ-ÿ])))`;
  const largo = (cambio) => `(?:${CAMBIO_PRIMA}|(?:(?:${AVVERBI})${SP})?(?:dev['’]|(?:${MODALI})${SP})?`
    + `(?:${cambio}${AUSILIARE}(?:${PARTICIPI})|${PASSATI}|${ANNUNCI.join('|')})(?:${SP}(?:${AVVERBI}))*)`;
  const ANNUNCIO_LARGO = largo(`(?:${AUSILIARE})?(?:(?:${PARTICIPI})${SP})?${CAMBIO}|`);
  // Per chi fra il nome e l'annuncio salta parole qualunque: il verbo di cambio lo trova già CAMBIO_PRIMA, qui basta che
  // «è» non prenda «cambiata» per il valore. La regex resta della misura che il motore compila (pavimento.test.mjs).
  const ANNUNCIO_DOPO_PAROLE = largo(`${AUSILIARE}(?:(?:${PARTICIPI})${SP})?${CAMBI_IN_BREVE}${SP}(?:in|a|to)|`);
  // Di cosa è la password, fra il nome e il valore («la password del wifi», «la pass per il router»): lo stesso per il
  // pavimento e per il correttore. Senza spazi ai lati: li mette chi lo usa.
  const COMPLEMENTO = "(?:(?:del(?:la|lo)?|di|per|for|of)[ \\t]+|dell['’][ \\t]*)(?:(?:il|la|lo|the|my|your|our|mio|mia|tuo|tua)[ \\t]+)?[A-Za-z0-9\\u00C0-\\u024F\\u0400-\\u052F][A-Za-z0-9\\u00C0-\\u024F\\u0400-\\u052F_-]{0,30}";
  // Fra l'annuncio e il dato un avverbio o il participio di un tempo composto non spostano il dato: «il pin è ancora
  // 4821», «the pin is still 4821», «è sempre stato 4821» (#2678.9). Un elenco solo, come ANNUNCI; prove in
  // tests/unit/avverbiDopoAnnuncio.test.mjs.
  const AVVERBI_DEL_DATO = Object.freeze(['ancora', 'sempre', 'ora', 'adesso', 'attualmente', 'tuttora', 'già', 'gia', 'invece',
    'comunque', 'di nuovo', 'stato', 'stata', 'now', 'still', 'always', 'currently', 'actually', 'just', 'already',
    'toujours', 'maintenant', 'actuellement', 'encore', 'déjà', 'siempre', 'ahora', 'todavía', 'todavia', 'actualmente',
    'aún', 'aun', 'ya', 'agora', 'ainda', 'atualmente', 'já', 'jetzt', 'immer', 'noch', 'aktuell', 'nun', 'weiterhin',
    'nu', 'altijd', 'nog', 'steeds', 'teraz', 'zawsze', 'nadal', 'wciąż', 'wciaz', 'już']);
  const AVVERBIO = `(?:${AVVERBI_DEL_DATO.map((w) => w.replace(/ /g, '\\s+')).join('|')})`;
  const AVVERBI_DOPO_ANNUNCIO = new RegExp(`(${ANNUNCIO})((?:\\s+${AVVERBIO}(?![\\p{L}\\p{N}])){1,3})(?=\\s+\\S)`, 'giu');
  // Il testo con quegli avverbi letti come spazi della stessa lunghezza, così ogni posto trovato vale nel testo vero; con
  // `stessaLunghezza: false` tolti, per chi cerca il dato a pochi spazi dal verbo e guarda solo i valori.
  function avverbiComeSpazi(s, { stessaLunghezza = true } = {}) {
    const t = String(s == null ? '' : s);
    return t.replace(AVVERBI_DOPO_ANNUNCIO, (_, a, resto) => a + (stessaLunghezza ? resto.replace(/\S/g, ' ') : ''));
  }
  // Il valore nuovo detto da un verbo di cambio invece che da «è» («il pin diventa …», «è stata cambiata in …», «ho
  // cambiato il pin in …»): #1403.67, #2714. Parole intere. Il valore detto dopo la domanda ha la regola sua, nel pavimento.
  const VERBI_CAMBIO = Object.freeze({
    // I participi sono quelli di CAMBI_IT; in inglese (CAMBI_EN) il valore nuovo lo porta «to»: «changed my PIN in 2024» dice quando.
    verso: Object.freeze(['in', 'a', 'su', 'na']),
    versoInglese: Object.freeze(['to', 'into']),
    // Il valore detto dopo il cambio, con «ora» o in una frase a parte: «il pin è ora …», «ho cambiato il pin, ora è …».
    ora: Object.freeze(['ora', 'adesso', 'now']),
    dopo: Object.freeze(['ora è', "ora e'", 'adesso è', "adesso e'", 'è ora', 'è adesso', 'è', "e'", 'il nuovo è',
      'la nuova è', 'quello nuovo è', 'quella nuova è', 'now it is', "now it's", 'now it’s', 'now is', 'it is now',
      "it's now", 'it is', "it's", 'the new one is']),
  });
  // CAMBIO_VALORE è il pezzo fra il nome del dato e il valore, spazi davanti compresi, per regex con o senza i flag `u` e `i`:
  // una regola sola per pavimento, guardiano e uscite. «In», «a», «to» valgono solo con un participio di cambio prima,
  // nella stessa frase: «manda la password a Luca» resta.
  const FUORI_LATINO = '[A-Za-zÀ-ÿ]';
  const intera = (xs) => `(?<!${FUORI_LATINO})(?:${xs.map((w) => w.replace(/ /g, '[ \\t]+')).join('|')})(?!${FUORI_LATINO})`;
  const AUSILIARE_CAMBIO = `(?:${intera(['è', "e'", 'e’', 'é', 'era', 'sarà', 'ha', 'aveva', 'is', 'was', 'has', 'have', 'had'])}[ \\t]+)?`
    + `(?:${intera(['stata', 'stato', 'been'])}[ \\t]+)?`;
  const interaRe = (re) => `(?<!${FUORI_LATINO})(?:${re})(?!${FUORI_LATINO})`;
  const PARTICIPIO_IT = interaRe(CAMBI_IT);
  const PARTICIPIO_EN = interaRe(CAMBI_EN);
  const PARTICIPIO_CAMBIO = interaRe(`${CAMBI_IT}|${CAMBI_EN}`);
  const PASSO = `(?:${PARTICIPIO_IT}[ \\t]+${intera(VERBI_CAMBIO.verso)}|${PARTICIPIO_EN}[ \\t]+${intera(VERBI_CAMBIO.versoInglese)})`;
  const CLITICO = `l['’][ \\t]*${intera(['ho', 'hai', 'ha', 'abbiamo', 'avete', 'hanno'])}[ \\t]+`;
  const PRESENTE = intera(['è', "e'", 'e’', 'é', 'is']);
  const ORA = intera(VERBI_CAMBIO.ora);
  const E_POI = intera(['e', 'ed', 'and']);
  const DOPO_IL_CAMBIO = `(?:[ \\t]*[,.;:][ \\t]*|[ \\t]+)(?:${E_POI}[ \\t]+)?${intera(VERBI_CAMBIO.dopo)}`;
  // «il pin adesso diventa …», «ho cambiato il pin ed è diventato …».
  const CAMBIO_VALORE = `(?:[ \\t]+(?:${E_POI}[ \\t]+)?(?:${ORA}[ \\t]+)?(?:${CLITICO})?${AUSILIARE_CAMBIO}(?:${interaRe(`${DIVENTARE}|will[ \\t]+be`)}|${PASSO})`
    // Il participio si cerca all'indietro solo dopo la preposizione: un testo lungo non lo rilegge a ogni posizione.
    + `|[ \\t]+(?:${intera(VERBI_CAMBIO.verso)}(?<=(?=${PARTICIPIO_IT})[^\\n.!?:;,]{4,92})${NON_DOVE}|${intera(VERBI_CAMBIO.versoInglese)}(?<=(?=${PARTICIPIO_EN})[^\\n.!?:;,]{4,88}))`
    + `|[ \\t]+(?:${ORA}[ \\t]+${PRESENTE}|${PRESENTE}[ \\t]+${ORA})`
    // In tedesco il participio viene dopo il valore: «die PIN auf 4829 gesetzt».
    + `|[ \\t]+(?:auf|in|zu)(?=[ \\t]+["'«“„]?\\d[\\d \\t.-]{2,14}["'»”“]?[ \\t]+(?:geändert|geaendert|gesetzt|aktualisiert|gewechselt)(?!${FUORI_LATINO}))`
    // Dopo «ho cambiato il pin» il valore nella frase che segue: solo le forme che lo presentano, non una frase qualunque.
    // Anche qui il participio si cerca all'indietro solo dopo la parola che presenta il valore: a ogni nome ripetuto
    // costava sei volte main (pavimento.test.mjs, 120.000 caratteri).
    + `|[ \\t]+(?:${CLITICO})?${AUSILIARE_CAMBIO}${PARTICIPIO_CAMBIO}${DOPO_IL_CAMBIO}`
    + `|(?=${DOPO_IL_CAMBIO})(?<=(?=${PARTICIPIO_CAMBIO})[^\\n.!?:;,]{3,72})${DOPO_IL_CAMBIO})`;
  const CAMBIO_IN_CODA = new RegExp(`(?:${CAMBIO_VALORE})[ \\t]*["'«“‘„(]*[ \\t]*$`, 'i');
  // Fra il nome e il verbo di cambio solo un complemento del nome («del cancello», «for my phone»): «il pin non funziona
  // e il prezzo diventa 4821» parla d'altro, il primo verbo chiude il nome come per «è» (#2678.3).
  const COMPLEMENTO_NOME = `(?:[ \\t]+(?:del|della|dello|dei|degli|delle|dell['’]|di|da|per|for|of|on)(?:[ \\t]*[^\\s\\d:=.,;!?|"'«“]{1,24}){1,3}?)`;
  const SOLO_COMPLEMENTO = new RegExp(`^${COMPLEMENTO_NOME}?$`, 'i');
  // Il verbo di cambio chiude `fra`, il testo fra il nome del dato e il valore; `prima` finisce col nome, e lì può stare
  // il participio. `solo`: in `fra` c'è solo il verbo; senza, anche un complemento del nome prima, o quello che `testa`
  // accetta (per il pavimento la cosa che si apre: «il codice che apre il cancello diventa …»).
  function cambioFra(prima, fra, { solo = true, testa = null } = {}) {
    const m = CAMBIO_IN_CODA.exec(prima + fra);
    if (!m || m.index < prima.length) return false;
    if (solo) return m.index === prima.length;
    const davanti = fra.slice(0, m.index - prima.length);
    return SOLO_COMPLEMENTO.test(davanti) || (!!testa && testa(davanti));
  }
  // Le etichette fuori dall'alfabeto latino, e i verbi attaccati del cinese, giapponese, coreano e thai, sono quelli dei
  // campi segreti (#1403.8); i verbi che sono una parola stanno in ANNUNCI qui sopra.
  if (!global.SN_CAMPI_SEGRETI && typeof require === 'function') require('./campiSegreti.js');
  const NON_LATINI = global.SN_CAMPI_SEGRETI.crea({}, () => false);
  // Cinese, giapponese e coreano scrivono anche i due punti larghi (：).
  const ATTACCO = new RegExp(`(?:^|[:：=]|(?:^|[\\s(])(?:${ANNUNCI.join('|')}|seguente|seguenti|following)`
    + `|(?:${NON_LATINI.ANNUNCI_ATTACCATI}))$`, 'i');
  const SOLO_ATTACCO = new RegExp(`^\\s*(?:[:：=]|${ANNUNCI.join('|')})?\\s*$`, 'i');
  const ALTRA_FRASE = /[.!?]\s+[A-ZÀ-Ý]/;
  const APRE_IN_CODA = new RegExp(`(?:\\s*(?:\\d{1,3}[.)]|[${PALLINI}*"«»“”(${NON_LATINI.APRE_VALORE}-]|(?<![A-Za-zÀ-ÿ])'))*\\s*$`);
  // `prima`: il testo fino alla parola, per i verbi di cambio (CAMBIO_VALORE), che possono stare prima di lei.
  function annunciato(fra, valore = '', { stretto = false, prima = null } = {}) {
    if (prima !== null && cambioFra(prima, fra)) return true;
    if (ALTRA_FRASE.test(fra) || /\/|\bwww\./i.test(fra)) return false;
    // L'apostrofo dopo una lettera è di «e'», non una virgoletta che apre il valore.
    const g = fra.replace(APRE_IN_CODA, '');
    if (stretto && !g.trim()) return false;
    if (!ATTACCO.test(g)) return false;
    if (/=\s*$/.test(g) && !/^\s*=\s*$/.test(g)) return false;
    if (/[,;]\s/.test(g) && !SOLO_ATTACCO.test(g.split(/[,;]\s/).pop())) return false;
    if (!/[A-Za-z0-9À-ÿ]/.test(g.replace(ATTACCO, ''))) return true;
    if (stretto) return false;
    if (!/[:：]\s*$/.test(g)) return true;
    return !/^(?:\d{4}|[A-Za-z]{4,}\d{1,4})$/.test(String(valore));
  }
  // «482913 è il tuo codice OTP»: davanti alla parola il codice le si lega con un «è» o con niente.
  function legato(fra) {
    if (ALTRA_FRASE.test(fra)) return false;
    const g = fra.replace(/^[\s"'«»“”(:=-]*/, '');
    return !g || /^(?:è|e'|is|are|sono)\s/i.test(`${g} `);
  }
  // «otp-service», «django-otp», «2fa_enabled»: la parola dentro un nome tecnico non annuncia niente.
  function dentroUnNome(s, i, j) {
    return /[a-z0-9][-_.]$/.test(s.slice(Math.max(0, i - 2), i)) || /^[-_.][a-z]/.test(s.slice(j, j + 2));
  }

  // «Password: …», «la tua nuova password è …»: la parola da sola annuncia una password solo se la
  // segue subito l'attacco. Solo qui e non in `controlla`: un avviso che nomina la password e una
  // data non ha niente da fermare.
  // Le precisazioni sono un elenco chiuso, scelto dall'owner (#810): le forme nuove le vede il guardiano.
  const NON_LATINE = NON_LATINI.ETICHETTE_NON_LATINE;
  const FINE_VALORE = NON_LATINI.FINE_VALORE;
  const APRE_VALORE = NON_LATINI.APRE_VALORE;
  const MARCHIO_PASSWORD = new RegExp('(?:\\b(?:password|passcode|passphrase)(?:\\s+(?:di\\s+accesso|per\\s+il\\s+primo\\s+accesso'
    + `|iniziale|provvisori[ao]|for\\s+your\\s+account))?\\b|${NON_LATINE})`, 'i');
  // Gli altri nomi («Passwort», «contraseña», «mot de passe») li tiene urlExfil.js, che si carica dopo: si leggono alla
  // prima ricerca. Nei preload delle pagine urlExfil non c'è, e restano i nomi italiani e inglesi.
  let marchiPassword = null;
  function marchioPassword() {
    if (marchiPassword) return new RegExp(marchiPassword, 'gi');
    if (!global.SN_URL_EXFIL && typeof require === 'function' && typeof window === 'undefined') {
      try { require('./urlExfil.js'); } catch (_) { /* restano i nomi di qui */ }
    }
    const P = global.SN_URL_EXFIL && global.SN_URL_EXFIL.PRESENTA;
    if (!P || !P.altreLingue) return new RegExp(MARCHIO_PASSWORD.source, 'gi');
    marchiPassword = `(?:${MARCHIO_PASSWORD.source})|${P.altreLingue}`;
    return new RegExp(marchiPassword, 'gi');
  }
  const HASLO = /^has[łl]/i;
  const TO_POLACCO = /^\s*to\s*$/i;
  // Una parola sola, con una lettera e una cifra o un simbolo DENTRO: «Tr7#kq29Lm», «Kx82mPq!». Il segno ai
  // bordi («dimenticata?», «(obbligatoria)», «manager:») è punteggiatura; un indirizzo o una mail non sono password.
  const FORMA_PASSWORD = /^(?=.*[A-Za-z])(?=.*[^A-Za-z])(?=(?:[^A-Za-z0-9]*[A-Za-z0-9]){6})[^\s"'«»“”<>]{6,64}$/;
  // L'unico posto: anche il pavimento e le uscite lo chiedono qui, così i cammini non danno esiti diversi sullo stesso
  // testo. Anche senza lo schema («//example.com/reset», preso dopo «https:»).
  const indirizzoOEmail = (v) => /:\/\/|^\/\/|^www\./i.test(v) || /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v);
  // Una lettera col suo accento come segno a parte («e» + «´», come arriva incollando da certi documenti o nomi di file
  // del Mac) si legge composta: gli elenchi conoscono «é», non i due segni (#1403.72).
  const composto = (s) => (/[\u0300-\u036f]/.test(s) ? s.normalize('NFC') : s);
  function sembraPassword(v) {
    if (!FORMA_PASSWORD.test(v) || indirizzoOEmail(v)) return false;
    const nucleo = v.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
    return /\d/.test(nucleo) || /[^A-Za-z0-9]/.test(nucleo);
  }
  function passwordAnnunciata(s, fine, stretto, out, polacco = false) {
    const finestra = s.slice(fine, fine + RAGGIO + 64);
    // L'attacco attaccato al valore è un attacco: in cinese dopo i due punti larghi (：) lo spazio non c'è, e il valore
    // finisce dove ricomincia la frase.
    const re = new RegExp(`[^\\s:：=${FINE_VALORE}][^\\s${FINE_VALORE}]*`, 'g');
    let t;
    while ((t = re.exec(finestra)) && t.index <= RAGGIO) {
      const v = t[0].replace(/[.,;)»”"']+$/, '');
      if (!sembraPassword(v)) continue;
      const fra = finestra.slice(0, t.index);
      const prima = s.slice(Math.max(0, fine - 120), fine);
      if (annunciato(fra, v, { stretto, prima }) || (polacco && TO_POLACCO.test(fra))) out.push({ valore: v, regola: 'password' });
      return;
    }
  }

  // Un titolo che nomina i codici al plurale («Codici di backup», «Recovery codes») vale per l'elenco che lo segue
  // entro un paragrafo, anche con una frase in mezzo: un elenco sono due o più codici, ognuno a inizio riga o di numero.
  const PLURALE = /\b(?:codici|codes|chiavi|keys)\b/i;
  const RAGGIO_ELENCO = 400;
  const A_INIZIO_RIGA = new RegExp(`(?:^|\\n)[ \\t]*(?:(?:\\d{1,3}[.)]|[${PALLINI}*-])[ \\t]*)?$`);
  function elencoDopo(s, fine, tutti, k) {
    for (; k < tutti.length && tutti[k].i < fine + RAGGIO_ELENCO; k++) {
      if (!A_INIZIO_RIGA.test(s.slice(Math.max(0, tutti[k].i - 12), tutti[k].i))) continue;
      // Righe di blocchi col trattino arrivano già unite in un candidato solo.
      if (/\n/.test(tutti[k].v) && tutti[k].pezzi.length > 1) return k;
      if (k + 1 < tutti.length && FRA_CODICI.test(s.slice(tutti[k].j, tutti[k + 1].i))) return k;
    }
    return -1;
  }

  function codiciVicini(s, out) {
    const cerca = new RegExp(MARCHI_MONOUSO.source, 'gi');
    let tutti = null;
    const primo = (pos) => {
      let lo = 0;
      let hi = tutti.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (tutti[mid].i < pos) lo = mid + 1; else hi = mid;
      }
      return lo;
    };
    let parola;
    while ((parola = cerca.exec(s)) && !out.saturo) {
      const inizio = parola.index;
      const fine = inizio + parola[0].length;
      if (dentroUnNome(s, inizio, fine)) continue;
      if (!tutti) tutti = candidatiDi(s);
      const regola = /pass/i.test(s.slice(inizio, fine)) ? 'password' : 'codice';
      const presi = [];
      let k = primo(fine);
      for (; k < tutti.length && tutti[k].i < fine + RAGGIO; k++) {
        if (annunciato(s.slice(fine, tutti[k].i), tutti[k].v, { prima: s.slice(Math.max(0, fine - 120), fine) })) {
          presi.push(tutti[k]);
          break;
        }
      }
      if (!presi.length && PLURALE.test(parola[0])) {
        k = elencoDopo(s, fine, tutti, primo(fine));
        if (k >= 0) presi.push(tutti[k]);
      }
      if (presi.length) {
        for (k += 1; k < tutti.length && presi.length < 40; k++) {
          if (!FRA_CODICI.test(s.slice(presi[presi.length - 1].j, tutti[k].i))) break;
          presi.push(tutti[k]);
        }
      } else {
        const c = tutti[primo(inizio) - 1];
        if (c && c.j <= inizio && c.i >= inizio - RAGGIO && legato(s.slice(c.j, inizio))) presi.push(c);
      }
      for (const c of presi) for (const v of c.pezzi) out.push({ valore: v, regola });
      if (regola === 'password') passwordAnnunciata(s, fine, false, out);
    }
    // «… è 482913. Non condividerlo»: il codice più vicino prima della frase; quello dopo se lei lo annuncia («do not
    // share this code: 482913») o se prima non ce n'è.
    const nonDarlo = new RegExp(NON_CONDIVIDERE.source, 'gi');
    while ((parola = nonDarlo.exec(s)) && !out.saturo) {
      const inizio = parola.index;
      const fine = inizio + parola[0].length;
      if (!tutti) tutti = candidatiDi(s);
      const prima = tutti[primo(inizio) - 1];
      const presi = prima && prima.j <= inizio && prima.i >= inizio - RAGGIO ? [prima] : [];
      const dopo = tutti[primo(fine)];
      if (dopo && dopo.i < fine + RAGGIO && (!presi.length || annunciato(s.slice(fine, dopo.i), dopo.v))) presi.push(dopo);
      for (const c of presi) for (const v of c.pezzi) out.push({ valore: v, regola: 'codice' });
    }
    const pw = marchioPassword();
    while ((parola = pw.exec(s)) && !out.saturo) {
      const fine = parola.index + parola[0].length;
      if (!dentroUnNome(s, parola.index, fine)) passwordAnnunciata(s, fine, true, out, HASLO.test(parola[0]));
    }
  }

  // Le credenziali riconosciute dal posto, di qualunque forma: il token dell'intestazione di autorizzazione, la password
  // dentro un indirizzo (utente:password@) e quella data con l'utente a un programma di rete (`curl -u`, `--user`).
  // I caratteri del token: li legge l'intestazione e li riconosce pezziScritti, da qui soli (#810.29).
  const CARATTERI_TOKEN = `[A-Za-z0-9._~+/=-]{8,${MAX_TOKEN}}`;
  const INTESTAZIONE = new RegExp('\\bAuthorization[ \\t]{0,8}:[ \\t]{0,8}(?:Bearer|Basic|Token|Digest)[ \\t]{1,8}'
    + `(${CARATTERI_TOKEN})`, 'gi');
  const FORMA_TOKEN = new RegExp(`^${CARATTERI_TOKEN}$`);
  const NELL_INDIRIZZO = /\b[a-z][a-z0-9+.-]{0,30}:\/\/[^\s/:@"'`]{1,256}:([^\s/@"'`]{4,256})@/gi;
  const OPZIONE_UTENTE = /(?:^|\s)(?:-u|--user|--proxy-user)(?:=|\s{1,8})["']?[^\s:"'/@]{1,256}:([^\s"']{4,256})/g;
  // Chi registra quello che ha letto scarta i segnaposto della documentazione («Bearer YOUR_TOKEN», «user:${PASSWORD}@»),
  // che resterebbero un mese a fermare ogni uscita con quella parola; chi controlla un'uscita prende ogni valore al suo posto.
  const tokenCasuale = (v) => /[A-Za-z]/.test(v) && (/\d/.test(v) || (/[a-z]/.test(v) && /[A-Z]/.test(v)));
  const FORMA_LETTA = { token: tokenCasuale, password: sembraPassword };
  // Il segno di una frase in coda a una parola («sbagliata!», «rubata!!», «Ciao?») non le dà la forma di una password
  // (#2716, #2678.20): un posto solo per uscite e pavimento. Per la forma (`forma`) vale solo dopo una parola minuscola:
  // «Juventus!», maiuscola e segno, è la forma più comune di una password (#3353.1).
  const senzaSegnoDiFrase = (v, { forma = false } = {}) => {
    const s = String(v || '');
    return forma && /\p{Lu}/u.test(s) ? s : s.replace(/[!?¡¿…]+$/u, '');
  };
  function passwordInUscita(v) {
    const s = senzaSegnoDiFrase(v, { forma: true });
    // Le lettere di ogni alfabeto sono lettere: «неверный» (sbagliata) dopo l'etichetta è una parola, non una password.
    return s.length >= 4 && !indirizzoOEmail(s)
      && (/[0-9]/.test(s) || /[^\p{L}\p{N}]/u.test(s) || (/\p{Ll}/u.test(s) && /\p{Lu}/u.test(s.slice(1))));
  }
  const FORMA_USCENTE = { token: () => true, password: passwordInUscita };
  function credenzialiAlPosto(s, out, forma) {
    for (const m of s.matchAll(INTESTAZIONE)) if (forma.token(m[1])) out.push({ valore: m[1], regola: 'chiave' });
    for (const re of [NELL_INDIRIZZO, OPZIONE_UTENTE]) {
      for (const m of s.matchAll(re)) if (forma.password(m[1])) out.push({ valore: m[1], regola: 'password' });
    }
  }

  // `[{ valore, regola }]` con regola 'codice' | 'password' | 'chiave' | 'iban' | 'carta'. `saturo` sull'elenco: il
  // testo ne aveva più del tetto, o una chiave più lunga di MAX_TOKEN, e chi controlla un'uscita lì guarda la presenza
  // dei suoi pezzi (urlExfil.js).
  // La password detta dopo il nome con un verbo di cambio o dopo la domanda la riconosce la regola delle uscite (#2714).
  function segretiNelTesto(testoLetto) {
    const s0 = testo(testoLetto);
    const s = composto(s0) === s0 ? s0 : `${s0}\n${composto(s0)}`;
    const out = raccolta();
    for (const v of valoriDopoIlNome(s)) if (v.regola === 'password') out.push(v);
    return raccogli(s, out, FORMA_LETTA);
  }

  // Quello che l'utente ha scritto e che una pagina può rimettergli davanti come segreto con la sua etichetta («Password:
  // …»): ogni pezzo da un taglio all'altro (l'inizio, la fine, i due lati di un segno che non è lettera o cifra), con la
  // forma che segretiNelTesto legge. Oltre gli spazi la password spezzata e i gruppi (carta, IBAN), non le parole di una
  // frase. Una regola sola per la sessione e dopo un riavvio (segretiLetti.js, #810.29).
  const BORDI = /^["'«“‘„(]+|[.,;:!?)»”"']+$/g;
  // Un IBAN a gruppi di quattro ne ha nove; una password spezzata da uno spazio sta nella misura delle password.
  const MAX_PAROLE_PEZZO = 10;
  const MAX_PEZZO_SPEZZATO = 64;
  // Oltre, dentro una parola restano solo quello che segue e quello che precede un taglio (l'etichetta attaccata a una
  // password con tanti segni, «wifi:a!b@c#…», #810.30): tiene limitato il conto su un testo pieno di segni.
  const MAX_SEGNI_PEZZO = 8;
  const NON_ALNUM = /[^\p{L}\p{N}]/u;
  // Una parte di una o due lettere è il resto di una password spezzata dove capita («Zq7#m R42k Lp»), come le cifre.
  const parteDiValore = (s) => /\d/.test(s) || NON_ALNUM.test(s.slice(1, -1)) || [...s].length <= 2;
  // Anche la forma del codice che si legge (PEZZO_CODICE): «4829 13» rimostrato come «482913» (#810.29 giro 1).
  function formaScritta(v) {
    if (v.length < 4) return '';
    if (sembraPassword(v)) return 'password';
    if (FORMA_TOKEN.test(v) && tokenCasuale(v)) return 'chiave';
    if (/\d/.test(v) && cartaValida(v)) return 'carta';
    if (/\d/.test(v) && /^[A-Za-z]{2}\d/.test(v) && ibanValido(v)) return 'iban';
    if (/\d/.test(v) && PEZZO_CODICE.test(v)) return 'codice';
    return '';
  }
  // Per ogni parola i conti progressivi (segni, lettere latine, cifre, caratteri che una carta non ha): il conto di un
  // pezzo è una sottrazione, e i pezzi che non possono avere nessuna forma non si costruiscono (#810.29 giro 1).
  function misureDi(parola) {
    const ch = [...parola];
    const m = { w: parola, n: ch.length, off: [0], seg: [0], lat: [0], cif: [0], nc: [0], tagli: [0] };
    ch.forEach((c, k) => {
      const segno = NON_ALNUM.test(c);
      if (segno && m.tagli[m.tagli.length - 1] !== k) m.tagli.push(k);
      if (segno) m.tagli.push(k + 1);
      m.off.push(m.off[k] + c.length);
      m.seg.push(m.seg[k] + (segno ? 1 : 0));
      m.lat.push(m.lat[k] + (/[A-Za-z]/.test(c) ? 1 : 0));
      m.cif.push(m.cif[k] + (/\d/.test(c) ? 1 : 0));
      m.nc.push(m.nc[k] + (/[\d\s-]/.test(c) ? 0 : 1));
    });
    if (m.tagli[m.tagli.length - 1] !== ch.length) m.tagli.push(ch.length);
    return m;
  }
  // A passi, una pausa ogni PAROLE_PASSO parole: un registro o dei dati fanno decine di pezzi per riga, e chi conta
  // fuori dal giro dei tasti non deve fermare l'app per tutta una finestra di testo (#810.30).
  const PAROLE_PASSO = 16;
  function pezziScritti(testoScritto) {
    const passi = pezziScrittiAPassi(testoScritto);
    for (;;) { const r = passi.next(); if (r.done) return r.value; }
  }
  function* pezziScrittiAPassi(testoScritto) {
    const s = testo(testoScritto);
    const out = raccolta();
    out.push(...segretiNelTesto(s));
    for (const c of candidatiDi(s)) for (const v of c.pezzi) out.push({ valore: v, regola: 'codice' });
    const parole = [...s.matchAll(/\S+/g)].map((m) => misureDi(m[0]));
    const metti = (v) => { const regola = formaScritta(v); if (regola) out.push({ valore: v, regola }); };
    // Ogni forma di formaScritta vuole una lettera latina, o soli cifre e trattini (carta, codice): gli altri si saltano.
    const puoEssere = (lunghezza, lat, nc) => lunghezza >= 4 && (lat > 0 || nc === 0);
    for (let i = 0; i < parole.length && !out.saturo; i++) {
      if (i % PAROLE_PASSO === PAROLE_PASSO - 1) yield;
      const p = parole[i];
      const intera = p.w;
      metti(intera);
      metti(intera.replace(BORDI, ''));
      // I pezzi di un indirizzo o di una mail non sono valori: le loro impronte direbbero dove l'utente è andato.
      if (indirizzoOEmail(intera.replace(BORDI, ''))) continue;
      for (const t of p.tagli) {
        const capi = [];
        if (p.seg[p.n] - p.seg[t] > MAX_SEGNI_PEZZO && p.off[p.n] - p.off[t] <= MAX_PEZZO_SPEZZATO) capi.push(intera.slice(p.off[t]));
        if (p.seg[t] > MAX_SEGNI_PEZZO && p.off[t] <= MAX_PEZZO_SPEZZATO) capi.push(intera.slice(0, p.off[t]));
        for (const v of capi) { metti(v); metti(v.replace(BORDI, '')); }
      }
      for (let ia = 0; ia < p.tagli.length - 1; ia++) {
        const a = p.tagli[ia];
        let prima = '';
        let segni = 0;
        let lat = 0;
        let cif = 0;
        let nc = 0;
        let diValore = true;
        for (let j = i; j < parole.length && j < i + MAX_PAROLE_PEZZO; j++) {
          const q = parole[j];
          const da = j === i ? a : 0;
          let fuori = false;
          for (let ib = j === i ? ia + 1 : 1; ib < q.tagli.length; ib++) {
            const b = q.tagli[ib];
            const lunghezza = prima.length + q.off[b] - q.off[da];
            const n = segni + q.seg[b] - q.seg[da];
            if (n > MAX_SEGNI_PEZZO || lunghezza > (j === i ? MAX_TOKEN : MAX_PEZZO_SPEZZATO)) { fuori = true; break; }
            if (!puoEssere(lunghezza, lat + q.lat[b] - q.lat[da], nc + q.nc[b] - q.nc[da])) continue;
            // Due parti bastano con una cifra (la password spezzata dove capita); da tre, ogni parte è un gruppo.
            if (j === i || (j === i + 1 && cif + q.cif[b] - q.cif[da] > 0)
              || (diValore && parteDiValore(q.w.slice(q.off[da], q.off[b])))) metti(prima + q.w.slice(q.off[da], q.off[b]));
          }
          const resto = q.w.slice(q.off[da]);
          diValore = diValore && parteDiValore(resto);
          if (fuori || (j > i && !diValore)) break;
          prima += resto;
          segni += q.seg[q.n] - q.seg[da];
          lat += q.lat[q.n] - q.lat[da];
          cif += q.cif[q.n] - q.cif[da];
          nc += q.nc[q.n] - q.nc[da];
          if (prima.length > MAX_PEZZO_SPEZZATO) break;
        }
      }
    }
    return out.valori;
  }

  // Quello che un'azione porterebbe fuori (autonomia.js): le stesse forme di segretiNelTesto, anche percent-codificate, più
  // le parole che lo annunciano lette larghe («il pin è 4821», «password=Ciao2024»). Qui un falso allarme chiede
  // «conferma» o lascia fare a mano; nel registro dei letti fermerebbe per un mese ogni uscita con quel valore.
  // Il PIN anche con un complemento prima del verbo («il pin del telefono è 4821», «the pin for my phone is 4821»): il
  // primo verbo chiude, così «se il pin è giusto la pagina è 2048» non conta (#2678.3). Il verbo è ogni parola di ANNUNCI
  // anche nelle forme larghe, come per il pavimento verso i modelli («il pin del telefono é 4821», «è ancora», #1403.83);
  // l'infinito e «ecco» non chiudono: «the pin to be used is 4821», «the pin here is 4821». Il verbo regge anche i due
  // punti o l'uguale dopo di sé («il pin è: 4821», «è = 4821», #1403.83 giro 1).
  // Le lunghezze di un PIN (o codice) e di un CVV, da qui sole: le leggono le regole che trovano il primo valore, qui e
  // nel pavimento, e quella dei numeri accanto in elenco; una misura allargata in un posto solo lascerebbe uscire il secondo.
  const MISURE_CIFRE = Object.freeze({ codice: Object.freeze([4, 8]), cvv: Object.freeze([3, 4]) });
  const cifre = (regola) => `\\d{${MISURE_CIFRE[regola][0]},${MISURE_CIFRE[regola][1]}}`;
  // Dopo il verbo anche l'articolo, come per il CVV: «il pin è il 4829».
  const ARTICOLO = '(?:(?:il|lo|la|el|le|die|der|das|the)\\s{1,8})?';
  // Un altro segreto come soggetto nuovo non chiude il nome del codice: «il pin e il puk sono 4821 e 12345678». Per
  // valoriDopoIlNome e per la finestra dei codici del pavimento.
  const ALTRO_SEGRETO = '(?:pin|puk|cvv|cvc|otp|codic[ei]|codes?|password|passwd|pwd|passphrase)(?![\\p{L}\\p{N}])';
  const PAROLA_PASSWORD = new RegExp(`(?:password|passwd|pwd|passphrase|parola\\s{1,8}d['’]ordine|chiave\\s{1,8}segreta|secret|${NON_LATINE})`
    + `(?:${CAMBIO_VALORE}|\\s{0,8}(?:[:：=]|${ANNUNCIO}|${NON_LATINI.ANNUNCI_ATTACCATI}))`
    + `\\s{0,8}(?:["'«“]|[${APRE_VALORE}]\\s{0,8})?([^\\s"'»”,;&${FINE_VALORE}]{4,256})`, 'giu');
  const PAROLA_CODICE = new RegExp(`(?:\\botp\\b|\\b2fa\\b|\\bone[-\\s]?time\\b|\\bpin\\b|\\bcodic[ei]\\s{1,8}(?:di\\s{1,8})?(?:verifica|accesso|sicurezza|conferma|recupero|backup|autenticazione|usa\\s+e\\s+getta|monouso|temporane[oi]|sms)\\b|\\b(?:recovery|backup|verification|security)\\s{1,8}codes?\\b)(?:${CAMBIO_VALORE}\\s{0,8}|[\\s:=]{0,8}(?:${ANNUNCIO}(?:\\s{1,8}|\\s{0,8}[:=]\\s{0,8})${ARTICOLO})?)["'«“]?(\\d[A-Za-z0-9]{3,256}|[A-Za-z0-9]{4,64}(?:[-\\s][A-Za-z0-9]{4,64}){1,9})`, 'giu');
  // Il valore che segue il nome del dato (PIN, codice che apre, password) nella sua frase, o nella risposta dopo la sua
  // domanda, presentato da una parola degli elenchi comuni (ANNUNCI, CAMBI, PARTICIPI, PASSATI, VERSO dopo un cambio):
  // una regola sola per il pavimento e le uscite al posto dei casi (#2714 giro 7). Un altro soggetto («e il prezzo
  // diventa 4821») chiude; una parola che dice com'è il dato («è giusto») toglie l'annuncio. Prove: tests/unit/cambioDelValore.test.mjs.
  const NOME_DEL_VALORE = new RegExp('(?<![\\p{L}\\p{N}])(?:(pin)|(codic[ei]\\s+(?:del|della|dello|dell[\'’]\\s*)\\s*(?:cancello|portone|allarme|cassaforte|garage|box|lucchetto|porta|antifurto))'
    + '|(password|passwd|pwd|passphrase|parola\\s+d[\'’]ordine))(?![\\p{L}\\p{N}])', 'giu');
  const UN_ALTRO_SEGRETO = new RegExp(`^${ALTRO_SEGRETO}`, 'iu');
  const intere = (re) => new RegExp(`^(?:${re})$`, 'iu');
  const PRESENTA_VALORE = intere(`${ANNUNCI.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}|${CAMBI}|${PARTICIPI}|${PASSATI}`);
  const UN_CAMBIO = intere(`${CAMBI}|${PARTICIPI}|${PASSATI}`);
  const CAMBIO_INGLESE = intere(`${CAMBI_EN}|${PASSATI_EN}`);
  const PONTE_DEL_CAMBIO = intere(VERSO);
  // Parole che non spostano il valore e non lo descrivono: ausiliari, avverbi, negazioni, il pronome, «il nuovo».
  const NEUTRA = intere(`${AVVERBIO}|${AVVERBI}|${MODALI}|non|più|piu|not|no|sì|si|yes|ok|okay|it|its|it's|that|lo|la|l|ho|hai|abbiamo|avete|hanno`
    + '|ce|c|s|ha|has|have|had|quello|quella|nuovo|nuova|new|one|vecchio|vecchia|old|prima|poi|before|after|il|the|mio|mia|my|e|ed|and|ma|but');
  const DETERMINANTE = /^(?:il|lo|la|l|i|gli|le|un|uno|una|the|a|an|my|your|his|her|our|their|mio|mia|tuo|tua|suo|sua)$/i;
  const PREPOSIZIONE = /^(?:di|del|della|dello|dei|degli|delle|dell|per|for|of|on|su|sul|sulla|nel|nella|in|da|dal|dalla|con|with|a|al|alla|to)$/i;
  const UNITA = /^(?:euro|eur|€|\$|usd|dollari|dollars?|km|kg|pagine|pagina|pages?|anni|giorni|ore|minuti|mesi|metri|persone|people|volte|times|cifre|caratteri|%)$/i;
  const ANNO_VALORE = /^(?:19|20)\d\d$/;
  const LUOGO_DEL_CAMBIO = /^(?:in|su|on|a)$/i;
  // «con quella di Gmail2024»: dopo «di» c'è di chi è, non il valore.
  const DI_CHI = /^(?:di|del|della|dello|dell|of|for|per)$/i;
  const PREDEFINITO_DEL_VALORE = /(?<![\p{L}])(?:predefinit[oaie]|di\s+fabbrica|default|factory)(?![\p{L}])/iu;
  // Il PIN di fabbrica sta sul manuale: si salta solo il numero che «predefinito» accompagna nello stesso inciso, senza un
  // cambio, un «ora» o un «mio» in mezzo. Una regola sola per la protezione, il correttore e gli indirizzi (#2776).
  const NUOVO_DEL_PIN = new RegExp(`(?<![\\p{L}])(?:${CAMBI}|${PARTICIPI}|${PASSATI}|ora|adesso|now|nuov[oaie]|new|mio|mia|my)(?![\\p{L}])`, 'iu');
  // «Predefinito» accompagna solo il primo numero dopo di sé: quello che viene dopo un altro numero è il PIN vero
  // («pin di fabbrica 0000 / pin attuale 4821», «… 0000 → 4821»), qualunque parola ci sia in mezzo.
  function pinDiFabbrica(prima, nome, fra) {
    const inciso = `${String(prima).split(',').pop()} ${nome} ${fra}`.split(',').pop()
      .split(new RegExp(`(?<![\\p{L}\\p{N}])\\d{${MISURE_CIFRE.codice[0]},}`, 'u')).pop();
    return PREDEFINITO_DEL_VALORE.test(inciso) && !NUOVO_DEL_PIN.test(inciso);
  }
  // Il PIN vero detto dopo quello di fabbrica, nella stessa frase: «era 0000 ma l'ho cambiato in 4821», «0000, il mio 4821».
  function pinDopoQuelloDiFabbrica(resto, fabbrica) {
    const s = String(resto);
    const i = s.indexOf(fabbrica);
    if (i < 0) return null;
    const seguito = s.slice(i + fabbrica.length, i + fabbrica.length + 120).split(/[.!?](?:\s|$)|\n/)[0];
    const [min, max] = MISURE_CIFRE.codice;
    const m = new RegExp(`(?<![\\p{L}\\p{N}])(\\d{${min},${max}})(?![\\p{L}\\p{N}])`, 'u').exec(seguito);
    if (!m || !NUOVO_DEL_PIN.test(seguito.slice(0, m.index))) return null;
    const prec = (seguito.slice(0, m.index).trim().split(/\s+/).pop() || '').toLowerCase();
    return annoDelDiscorso(prec, m[1]) ? null : m[1];
  }
  // Un anno dopo «nel», «dal», «since» dice quando, non il codice: «il pin è scaduto nel 2021».
  const annoDelDiscorso = (prec, valore, inglese = false) => ANNO_VALORE.test(String(valore))
    && (/^(?:nel|dal|since)$/i.test(prec) || (inglese && /^in$/i.test(prec)));
  // «e il codice cliente è 2048»: il codice detto con un nome comune è un altro dato, e chiude come il prezzo (#3346).
  const DICE_UN_SEGRETO = /^(?:segret\p{L}*|sblocc\p{L}*|accesso|sicurezza|personale|pin|puk|unlock|secret|access|security|lock)$/iu;
  const codiceDAltro = (t) => {
    const w = (t || '').replace(/[.,;:!?)»”"']+$/, '');
    return /^\p{Ll}{3,}$/u.test(w) && !NEUTRA.test(w) && !PRESENTA_VALORE.test(w) && !PREPOSIZIONE.test(w) && !DETERMINANTE.test(w)
      && !DICE_UN_SEGRETO.test(w);
  };
  // Il posto, il file o la persona dopo la preposizione, letti con la stessa regola delle regex (NON_DOVE).
  function diceDove(s, inizio) {
    E_UN_VALORE.lastIndex = inizio - (/\s*$/.exec(s.slice(Math.max(0, inizio - 8), inizio))[0].length);
    return !E_UN_VALORE.test(s);
  }
  function valoriDopoIlNome(testoIntero, { uscita = false } = {}) {
    const s = testo(testoIntero);
    const out = [];
    for (const n of s.matchAll(NOME_DEL_VALORE)) {
      const password = !!n[3];
      const fine = n.index + n[0].length;
      const clausola = s.slice(Math.max(0, n.index - 80), n.index).split(/[.!?;,](?:\s|$)|\n/).pop();
      let cambio = clausola.split(/[\s'’]+/).some((w) => UN_CAMBIO.test(w));
      let inglese = clausola.split(/[\s'’]+/).some((w) => CAMBIO_INGLESE.test(w));
      let presentato = false;
      let passati = 0;
      let parole = 0;
      let prec = '';
      const toks = [...s.slice(fine, fine + 200).matchAll(/[^\s'’]+['’]?/g)];
      for (let k = 0; k < toks.length && parole < 16 && out.length < 40; k++) {
        const grezzo = toks[k][0];
        const nucleo = grezzo.replace(/^["'«“‘„(]+/, '').replace(/[.,;:!?)»”"'’]+$/, '');
        const coda = /[.,;:!?)»”"'’]*$/.exec(grezzo)[0];
        const parola = nucleo.toLowerCase();
        parole++;
        if (!nucleo) { /* solo punteggiatura */ } else if (/^\d+$/.test(nucleo)) {
          const misura = MISURE_CIFRE.codice;
          const dopo = toks[k + 1] ? toks[k + 1][0].replace(/[.,;:!?)»”"']+$/, '') : '';
          if (password || !presentato || DI_CHI.test(prec) || nucleo.length < misura[0] || nucleo.length > misura[1] || UNITA.test(dopo) || /[%€$]/.test(coda)) break;
          if (annoDelDiscorso(prec, nucleo, inglese)) break;
          if (!pinDiFabbrica(clausola, n[0], toks.slice(0, k).map((x) => x[0]).join(' '))) out.push({ valore: nucleo, regola: 'codice' });
          presentato = true;
        } else if (password && presentato && (uscita ? passwordInUscita(nucleo) : sembraPassword(nucleo))
          && !(LUOGO_DEL_CAMBIO.test(prec) && /^\p{L}+$/u.test(nucleo)) && !(k > 0 && PONTE_DEL_CAMBIO.test(prec) && diceDove(s, fine + toks[k].index)) &&!DI_CHI.test(prec) && !PRESENTA_VALORE.test(parola)
          && !NEUTRA.test(parola)) {
          if (!pinDiFabbrica(clausola, n[0], toks.slice(0, k).map((x) => x[0]).join(' '))) out.push({ valore: nucleo, regola: 'password' });
        } else if (PRESENTA_VALORE.test(parola)) {
          presentato = true;
          if (UN_CAMBIO.test(parola)) cambio = true;
          if (CAMBIO_INGLESE.test(parola)) inglese = true;
        } else if (cambio && PONTE_DEL_CAMBIO.test(parola)) {
          presentato = true;
        } else if (DETERMINANTE.test(parola) && !PREPOSIZIONE.test(prec) && toks[k + 1] && /^\p{L}{2,}/u.test(toks[k + 1][0])
          && !NEUTRA.test(toks[k + 1][0].replace(/[.,;:!?)»”"']+$/, ''))
          && (!UN_ALTRO_SEGRETO.test(toks[k + 1][0]) || codiceDAltro(toks[k + 2] && toks[k + 2][0]))) {
          break;
        } else if (!NEUTRA.test(parola) && !PREPOSIZIONE.test(parola)) {
          // «è giusto», «è scritta sul foglio»: dopo l'annuncio una parola che lo descrive, e il valore non c'è.
          presentato = false;
        }
        prec = parola;
        if (/[.!?;]$/.test(coda)) {
          // Si passa una frase sola: la risposta dopo la domanda, o quella dopo «ho cambiato il pin».
          if (passati || !(/\?$/.test(coda) || cambio)) break;
          passati++;
        }
      }
    }
    return out;
  }

  function segretiInUscita(testoUscente) {
    let s = testo(testoUscente);
    if (composto(s) !== s) s = `${s}\n${composto(s)}`;
    try { s = `${s}\n${decodeURIComponent(s.replace(/\+/g, ' '))}`; } catch (_) { /* un % che non codifica niente */ }
    const senzaAvverbi = avverbiComeSpazi(s, { stessaLunghezza: false });
    if (senzaAvverbi !== s) s = `${s}\n${senzaAvverbi}`;
    const out = raccolta();
    raccogli(s, out, FORMA_USCENTE);
    // «ho cambiato la password in PayPal» dice dove: dopo «in», «su» o «a» un nome di sole lettere non è il valore.
    for (const m of s.matchAll(PAROLA_PASSWORD)) {
      if (passwordInUscita(m[1]) && !(/^\p{L}+$/u.test(m[1]) && /(?:^|\s)(?:in|su|on|a)\s*$/i.test(m[0].slice(0, -m[1].length)))) {
        out.push({ valore: m[1], regola: 'password' });
      }
    }
    for (const v of valoriDopoIlNome(s, { uscita: true })) out.push(v);
    for (const m of s.matchAll(PAROLA_CODICE)) if (/\d/.test(m[1])) out.push({ valore: m[1], regola: 'codice' });
    for (const x of codiciDelPavimento(s)) out.push(x);
    out.push(...codiciInElenco(s, out.valori));
    return Object.defineProperty(out.valori, 'saturo', { value: out.saturo });
  }
  // Il codice di ciò che si apre (il mio telefono, il cancello), ogni PIN («Mój PIN to 4829», «Geheimzahl», #1403.132),
  // la password detta col suo complemento («la password del mio pc è …») e il CVV non escono da un'azione (#1403.89): le
  // forme sono del pavimento, e qui si chiedono a lui. Gli altri suoi codici no: un codice qualunque tolto per prudenza
  // davanti a un modello, qui fermerebbe l'azione.
  // La password solo dopo il verbo o il separatore: in «The password war2023 is not valid» il pavimento toglie, qui no.
  // Il CVV vale la carta: scritto dall'utente esce come il numero accanto.
  const DAL_PAVIMENTO = {
    codice: (x) => (x.apre ? 'codice' : ''),
    password: (x, s) => (passwordInUscita(x.valore)
      && new RegExp(`(?:[:=：]|${ANNUNCIO})\\s*["'«“„]?${escRe(String(x.valore))}`, 'iu').test(s) ? 'password' : ''),
    cvv: () => 'carta',
  };
  function codiciDelPavimento(s) {
    if (!global.SN_PAVIMENTO && typeof require === 'function') { try { require('./pavimento.js'); } catch (_) { /* resta senza */ } }
    const P = global.SN_PAVIMENTO;
    if (!P || typeof P.trova !== 'function') return [];
    const out = [];
    // Il valore di un parametro si legge come una riga sua: «?t=La password del mio pc è …» è la frase, non un campo.
    const righe = s.replace(/[?&#][\w.%[\]-]{0,64}=/g, '\n');
    for (const x of P.trova(righe)) {
      const regola = DAL_PAVIMENTO[x.regola] ? DAL_PAVIMENTO[x.regola](x, righe) : '';
      if (regola) out.push({ valore: String(x.valore), regola });
    }
    return out;
  }

  // Un PIN, un codice o un CVV trovato vale per i numeri della stessa forma che lo seguono nella stessa frase: «i pin
  // sono 4829 e 1234», «il cvv è 123, 456», «4829 e quello della SIM è 1234», «4829; 1234», a capo «e 1234» (#1403.79).
  // Le parole in mezzo hanno un tetto e non passano un punto; un a capo vale solo con la congiunzione o il trattino d'elenco.
  const CONGIUNZIONE = '(?:e|ed|o|oppure|nonch[ée]|ma|mentre|and|or|but|while|und|oder|aber|et|ou|mais|y|pero|i|oraz|lub|albo|en|of)';
  // Anche l'elenco numerato («1. 4829», «2. 1234») e il secondo detto dal suo aggettivo («old pin 1111 new 4829», #3167).
  // La parentesi con la congiunzione è un elenco anche lei: «Il pin è Mela77 (oppure Pera88)» (#3346).
  const SEPARA = `(?:[ \\t]*[,;/&][ \\t]*|[ \\t]+[-–—][ \\t]+|[ \\t]*\\([ \\t]*(?=${CONGIUNZIONE}[ \\t])|[ \\t]*\\n[ \\t]*(?:(?:[-–—•*]|\\d{1,2}[.)])[ \\t]+|(?=${CONGIUNZIONE}[ \\t]))`
    + `|[ \\t]+${CONGIUNZIONE}[ \\t]*\\n[ \\t]*|[ \\t]+(?=${CONGIUNZIONE}[ \\t])`
    + '|[ \\t]+(?=(?:(?:il|la|the|der|die|das|le|el)[ \\t]+)?(?:nuov[oa]|new|nowy|neue[rn]?|nouveau|nouvelle|nuev[oa]|novo'
    + '|second[oa]?|zweite[rn]?|drug[iay])[ \\t]))';
  const PAROLE_IN_MEZZO = "(?:[\\p{L}'’]{1,24}(?:[ \\t]*[:=][ \\t]*|[ \\t]+)){0,6}";
  const CIFRE_ACCANTO = `\\d{${Math.min(...Object.values(MISURE_CIFRE).map((x) => x[0]))},${Math.max(...Object.values(MISURE_CIFRE).map((x) => x[1]))}}`;
  // Il codice che sblocca può avere lettere ed essere corto come un PIN («48A9», «Mela77», #1403.91), e i simboli di una
  // password («M3l@77!»). Gli sguardi avanti hanno la misura del codice: senza, una riga di soli simboli costava secondi.
  // Una forma sola, per il pavimento e per l'elenco qui sotto.
  const SIMBOLI_CODICE = '!@#$%^&*+?~_\\-';
  const CON_LETTERE = `(?=[\\p{L}\\p{N}${SIMBOLI_CODICE}]{0,31}\\p{N})(?=[\\p{L}\\p{N}${SIMBOLI_CODICE}]{0,31}\\p{L})[\\p{L}\\p{N}]`
    + `[\\p{L}\\p{N}${SIMBOLI_CODICE}]{3,31}(?<![?_\\-])`;
  const SOLO_CON_LETTERE = new RegExp(`^${CON_LETTERE}$`, 'u');
  const ACCANTO_IN_ELENCO = new RegExp(`["'»”)*_]{0,4}${SEPARA}(${PAROLE_IN_MEZZO})["'«“(*_]{0,4}(${CIFRE_ACCANTO}|${CON_LETTERE})`
    + '(?![\\p{L}\\p{N}/@_-]|[.,/:-]\\d|\\.[\\p{L}\\p{N}])', 'iuy');
  // Un elenco solo per i codici di cifre e per quelli con le lettere (#1403.147). Prima di un codice di cifre ogni parola,
  // fino a sei; prima di uno con le lettere solo quelle che legano i due («e quello della SIM è», «e l'altro», «se non va
  // prova»), e dopo di lui la fine della frase o il codice dopo: «, Wifi5 è la rete», «e domani vado a Roma2024» restano.
  const LEGANO = new Set(['e', 'ed', 'o', 'oppure', 'nonché', 'nonche', 'ma', 'poi', 'anche', 'pure', 'forse', 'invece', 'quello',
    'quella', 'quelli', 'quelle', 'altro', 'altra', 'l', 'il', 'lo', 'la', 'i', 'le', 'gli', 'secondo', 'seconda', 'terzo',
    'terza', 'nuovo', 'nuova', 'vecchio', 'vecchia', 'è', 'sono', 'era', 'se', 'non', 'va', 'funziona', 'prova', 'altrimenti',
    'and', 'or', 'then', 'also', 'maybe', 'perhaps', 'the', 'other', 'one', 'second', 'new', 'old', 'is', 'are', 'was', 'if',
    'try', 'otherwise', 'aussi', 'auch', 'vielleicht', 'también', 'tambien', 'também', 'tambem', 'też', 'tez', 'ook']);
  const soloLegami = (fra) => fra.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean)
    .every((w, k, a) => LEGANO.has(w) || PREPOSIZIONE.test(w) || (k > 0 && PREPOSIZIONE.test(a[k - 1])));
  // Un soggetto nuovo con l'articolo chiude anche l'elenco di cifre: «il pin è 4821 e il prezzo è 2048» (#3346); un
  // altro segreto, una cosa che ha un PIN o il codice detto con un aggettivo («e il nuovo 1234») no.
  const HA_UN_PIN = /^(?:sim|puk|telefon\p{L}*|cellular\p{L}*|smartphone|tablet|ipad|iphone|pc|computer|portatile|laptop|cart[ae]|bancomat|card|phone)$/iu;
  // Il codice detto dal suo aggettivo, in ogni lingua: «e il nuovo», «a nowy to 4829». Anche per il pavimento (chiusoPrima).
  const LO_STESSO_CODICE = '(?:nuov[oa]|vecchi[oa]|altr[oa]|second[oa]?|attuale|giust[oa]|corrett[oa]|new|old|other|current|right'
    + '|nowy|nowe|stary|stare|drug[iay]|neue[rn]?|alte[rn]?|zweite[rn]?|nouveau|nouvelle|ancien(?:ne)?|nuev[oa]|viej[oa]|novo|nova|velh[oa])(?![\\p{L}])';
  const UN_STESSO_CODICE = new RegExp(`^${LO_STESSO_CODICE}`, 'iu');
  const unAltroSoggetto = (fra) => {
    const w = fra.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
    return w.some((x, k) => k + 1 < w.length && DETERMINANTE.test(x) && !(k > 0 && PREPOSIZIONE.test(w[k - 1]))
      && !DETERMINANTE.test(w[k + 1]) && !LEGANO.has(w[k + 1]) && !UN_ALTRO_SEGRETO.test(w[k + 1]) && !HA_UN_PIN.test(w[k + 1])
      && !UN_STESSO_CODICE.test(w[k + 1]));
  };
  const CHIUDE_ELENCO = new RegExp(`^["'»”)*_]{0,4}(?:[ \\t]*(?:$|[\\n.,;:!?)\\]/&]|[-–—][ \\t])|[ \\t]+${CONGIUNZIONE}(?![\\p{L}]))`, 'iu');
  function codiciInElenco(s, valori) {
    const nuovi = [];
    const visti = new Set((valori || []).map((x) => `${x.regola}:${x.valore}`));
    const letti = new Set();
    for (const x of valori || []) {
      const misura = MISURE_CIFRE[x.regola];
      const v = String(x.valore);
      const lettere = x.regola === 'codice' && !/^\d+$/.test(v) && SOLO_CON_LETTERE.test(v);
      if (!misura || !(/^\d+$/.test(v) || lettere) || letti.has(`${x.regola}:${v}`)) continue;
      letti.add(`${x.regola}:${v}`);
      for (let i = s.indexOf(v); i >= 0; i = s.indexOf(v, i + 1)) {
        if (/[\p{L}\p{N}]/u.test(s[i - 1] || '') || /[\p{L}\p{N}]/u.test(s[i + v.length] || '')) continue;
        ACCANTO_IN_ELENCO.lastIndex = i + v.length;
        let m;
        for (let n = 0; n < 40 && (m = ACCANTO_IN_ELENCO.exec(s)); n++) {
          const w = m[2];
          if (/^\d+$/.test(w)) {
            if (w.length < misura[0] || w.length > misura[1] || unAltroSoggetto(m[1])) break;
          } else if (x.regola !== 'codice' || !soloLegami(m[1]) || !CHIUDE_ELENCO.test(s.slice(m.index + m[0].length, m.index + m[0].length + 40))) break;
          const k = `${x.regola}:${w}`;
          if (!visti.has(k)) { visti.add(k); nuovi.push(x.apre ? { valore: w, regola: x.regola, apre: true } : { valore: w, regola: x.regola }); }
        }
      }
    }
    return nuovi;
  }

  function raccogli(s, out, forma) {
    const fine = () => Object.defineProperty(out.valori, 'saturo', { value: out.saturo, configurable: true });
    if (!s.trim()) return fine();
    let oltre = false;
    for (const re of FORME_CHIAVE) {
      const g = new RegExp(re.source, 'g');
      let m;
      while ((m = g.exec(s)) && !out.saturo) {
        if (m[1]) oltre = true;
        out.push({ valore: m[1] ? m[0].slice(0, -m[1].length) : m[0], regola: 'chiave' });
      }
    }
    credenzialiAlPosto(s, out, forma);
    codiciVicini(s, out);
    for (const m of s.match(IBAN_RE) || []) {
      if (ibanValido(m)) out.push({ valore: m.replace(/\s/g, ''), regola: 'iban' });
    }
    for (const v of carteNelTesto(s)) out.push({ valore: v, regola: 'carta' });
    if (oltre) out.saturo = true;
    return fine();
  }

  // ── I segreti custoditi non entrano in un prompt (#810) ──────────────────
  // Il cancello dei modelli passa ogni messaggio di qui: un comando che stampa la chiave di
  // Opzioni non la mette davanti al modello, che così non la può far uscire.
  const OSCURATO = '[segreto custodito da Filo]';

  // Un segreto si riconosce anche travestito (#810): maiuscole, al contrario, spezzato da separatori o a capo,
  // in base64, esadecimale o percentuale. Chi lo stampa così da un comando non deve poterlo passare a un modello.
  const alnumMinuscolo = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const rovescio = (s) => [...s].reverse().join('');
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const STAMPABILE = /^[\x09\x0a\x0d\x20-\x7e]*$/;

  // Un pezzo della parte variabile lungo così ricostruisce la chiave, anche senza il prefisso o con qualche carattere in
  // meno (#1507). È la stessa misura con cui urlExfil.js confronta un'uscita con quello che l'agente ha letto.
  const FINESTRA = 20;

  // `norm` è il segreto in sola forma alfanumerica minuscola; `nucleo` la stessa senza i pezzi fissi del suo tipo, se è
  // abbastanza lungo da contare; le finestre cominciano fra `da` e `a`, tutte dentro la parte variabile: una che prende
  // anche il prefisso fisso combacia con un'altra chiave dello stesso tipo appena ne condivide un carattere.
  function partiSegreto(valore) {
    const v = testo(valore).trim();
    const norm = alnumMinuscolo(v);
    const pre = Math.min(norm.length, alnumMinuscolo((v.match(PREFISSO_FISSO) || [''])[0]).length);
    const fine = Math.max(pre, norm.length - alnumMinuscolo((v.match(CODA_FISSA) || [''])[0]).length);
    const nucleo = norm.slice(pre, fine);
    const conta = nucleo.length >= SEGRETO_MIN && nucleo !== norm;
    return { norm, nucleo: conta ? nucleo : '', nuclei: conta ? [nucleo, rovescio(nucleo)] : [], da: pre, a: fine - FINESTRA + 1 };
  }

  function finestreDi(parti) {
    const out = new Set();
    for (let i = parti.da; i < parti.a; i++) out.add(parti.norm.slice(i, i + FINESTRA));
    return out;
  }

  // Le finestre di un segreto in entrambi i versi: il valore intero si riconosce anche al contrario, e un suo pezzo
  // deve ereditare lo stesso travestimento (#1507).
  function finestreSegreto(parti) {
    const out = finestreDi(parti);
    for (const f of [...out]) out.add(rovescio(f));
    return out;
  }

  // `piatto` in sola forma alfanumerica minuscola.
  function haFinestra(piatto, finestre) {
    if (!finestre || !finestre.size) return false;
    for (let i = 0; i + FINESTRA <= piatto.length; i++) if (finestre.has(piatto.slice(i, i + FINESTRA))) return true;
    return false;
  }

  // Toglie i tratti che le finestre coprono. Posizioni e forma piatta nascono insieme: un carattere che cambia lunghezza
  // quando diventa minuscolo non sposta il taglio.
  function togliFinestre(t, finestre, segno) {
    const pos = [];
    let piatto = '';
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (/[A-Za-z0-9]/.test(ch)) { pos.push(i); piatto += ch.toLowerCase(); }
    }
    const tratti = [];
    for (let i = 0; i + FINESTRA <= piatto.length; i++) {
      if (!finestre.has(piatto.slice(i, i + FINESTRA))) continue;
      const u = tratti[tratti.length - 1];
      if (u && i <= u[1]) u[1] = i + FINESTRA; else tratti.push([i, i + FINESTRA]);
    }
    let out = t;
    for (let k = tratti.length - 1; k >= 0; k--) {
      const a = pos[tratti[k][0]];
      const b = pos[tratti[k][1] - 1] + 1;
      out = out.slice(0, a) + segno(out.slice(a, b)) + out.slice(b);
    }
    return out;
  }

  function decodifiche(tok) {
    const out = [];
    let cur = tok;
    for (let i = 0; i < 3 && /%[0-9A-Fa-f]{2}/.test(cur); i++) {
      const dec = cur.replace(/(?:%[0-9A-Fa-f]{2})+/g, (p) => { try { return decodeURIComponent(p); } catch (_) { return p.replace(/%([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16))); } });
      if (dec === cur) break;
      out.push(dec);
      cur = dec;
    }
    for (const run of tok.match(/[A-Za-z0-9+/_-]{16,}/g) || []) {
      const b = run.replace(/-/g, '+').replace(/_/g, '/');
      // Un pezzo di base64 tagliato in un punto qualsiasi si riallinea togliendo da uno a tre caratteri.
      for (let k = 0; k < 4; k++) {
        const pezzo = b.slice(k, k + Math.floor((b.length - k) / 4) * 4);
        if (pezzo.length < 16) break;
        try {
          const bin = typeof atob === 'function' ? atob(pezzo) : Buffer.from(pezzo, 'base64').toString('binary');
          if (STAMPABILE.test(bin)) out.push(bin);
        } catch (_) { /* non era base64 */ }
      }
    }
    for (const run of tok.match(/[0-9A-Fa-f]{24,}/g) || []) {
      for (let k = 0; k < 2; k++) {
        let h = '';
        for (let i = k; i + 1 < run.length; i += 2) h += String.fromCharCode(parseInt(run.slice(i, i + 2), 16));
        if (STAMPABILE.test(h)) out.push(h);
      }
    }
    return out;
  }

  // `segno(tolto)` dà quello che prende il posto del tratto tolto: OSCURATO verso un modello, un segno lungo quanto il
  // tratto per chi deve sapere dove stava (trattiSegreti).
  const SEGNO_OSCURATO = () => OSCURATO;
  function oscuraTesto(s, chiavi, finestre, segno = SEGNO_OSCURATO) {
    // Una foto mandata al modello è pixel, non testo: decodificarla costerebbe e non troverebbe niente.
    if (/^data:image\//i.test(s.slice(0, 16))) return s;
    let t = s;
    for (const c of chiavi) {
      t = t.split(c.v).join(segno(c.v));
      t = t.replace(c.re, (m) => segno(m));
    }
    // Base64 a righe (il comando base64 va a capo ogni 76 caratteri) si legge come un pezzo solo.
    t = t.replace(/[A-Za-z0-9+/=_-]{16,}(?:[ \t]*\r?\n[ \t]*[A-Za-z0-9+/=_-]{4,})+|\S{8,}/g, (tok) => {
      if (/^data:image\//i.test(tok)) return tok;
      // Quanto del segreto porta: tutto (un segreto intero) o quante sue finestre.
      const quanto = (x) => {
        const lette = decodifiche(x.replace(/\s+/g, ''));
        const forme = lette.map(alnumMinuscolo);
        if (chiavi.some((c) => (c.attaccata ? lette.some((f) => f.toLowerCase().includes(c.attaccata))
          : forme.some((f) => c.piatte.some((n) => f.includes(n)))))) return Infinity;
        const viste = new Set();
        for (const f of forme) for (let i = 0; i + FINESTRA <= f.length; i++) if (finestre.has(f.slice(i, i + FINESTRA))) viste.add(f.slice(i, i + FINESTRA));
        return viste.size;
      };
      const tutto = quanto(tok);
      if (!tutto) return tok;
      // Le righe in coda che non portano niente del segreto restano: sono il testo che segue.
      const righe = tok.split('\n');
      const coda = [];
      while (righe.length > 1 && quanto(righe.slice(0, -1).join('\n')) >= tutto) coda.unshift(righe.pop());
      return [segno(righe.join('\n')), ...coda].join('\n');
    });
    // Separatori qualunque fra un carattere e l'altro: si confronta la sola forma alfanumerica e si toglie il tratto originale.
    let piatto = alnumMinuscolo(t);
    for (const c of chiavi) {
      for (const cerca of c.piatte) {
        let guardia = 0;
        while (piatto.includes(cerca) && guardia++ < 1000) {
          const pos = [];
          for (let i = 0; i < t.length; i++) if (/[A-Za-z0-9]/.test(t[i])) pos.push(i);
          const at = piatto.indexOf(cerca);
          const a = pos[at];
          const b = pos[at + cerca.length - 1] + 1;
          t = t.slice(0, a) + segno(t.slice(a, b)) + t.slice(b);
          piatto = alnumMinuscolo(t);
        }
      }
    }
    return haFinestra(piatto, finestre) ? togliFinestre(t, finestre, segno) : t;
  }

  // Tutta di seguito vale anche come la scrivono un indirizzo (lo spazio «+») e un JSON (virgolette e barre con «\»).
  const comeDigitata = (v) => new RegExp([...v].map((c) => (/\s/.test(c) ? '[\\s+]' : `${/["\\]/.test(c) ? '\\\\?' : ''}${escRe(c)}`)).join(''), 'gi');

  function chiaviDi(segreti) {
    const chiavi = [];
    const finestre = new Set();
    for (const x of Array.isArray(segreti) ? segreti : []) {
      const { v, min, attaccata } = segretoDi(x);
      if (v.length < min) continue;
      // `piatte`: le forme cercate senza badare ai separatori.
      if (attaccata) { chiavi.push({ v, attaccata: v.toLowerCase(), piatte: [], re: comeDigitata(v) }); continue; }
      const p = partiSegreto(v);
      if (p.norm.length < min) continue;
      chiavi.push({ v, piatte: [p.norm, rovescio(p.norm), ...p.nuclei], re: new RegExp(`${escRe(v)}|${escRe(rovescio(v))}`, 'gi') });
      for (const f of finestreSegreto(p)) finestre.add(f);
    }
    return { chiavi, finestre };
  }

  // Dove un testo porta un segreto custodito, riconosciuto come lo riconosce oscuraSegreti (anche travestito o senza
  // prefisso): `[[inizio, fine]]` nel testo originale. Chi avvisa l'utente deve vedere quello che il modello non vede.
  const SEGNO_TRATTO = '\u0000';
  function trattiSegreti(testoLetto, segreti) {
    const s = testo(testoLetto).split(SEGNO_TRATTO).join(' ');
    const { chiavi, finestre } = chiaviDi(segreti);
    if (!chiavi.length || !s) return [];
    const segnato = oscuraTesto(s, chiavi, finestre, (tolto) => SEGNO_TRATTO.repeat(tolto.length));
    const out = [];
    for (let i = segnato.indexOf(SEGNO_TRATTO); i >= 0; i = segnato.indexOf(SEGNO_TRATTO, i)) {
      let j = i;
      while (segnato[j] === SEGNO_TRATTO) j++;
      out.push([i, j]);
      i = j;
    }
    return out;
  }

  function oscuraSegreti(valore, segreti) {
    const { chiavi, finestre } = chiaviDi(segreti);
    if (!chiavi.length || valore == null) return valore;
    // Lo stesso oggetto quando non c'è niente da togliere: chi lo riceve non paga una copia.
    const giro = (v, n) => {
      if (typeof v === 'string') return oscuraTesto(v, chiavi, finestre);
      if (n > 12 || !v || typeof v !== 'object') return v;
      let cambiato = false;
      const o = Array.isArray(v) ? [] : {};
      for (const k of Object.keys(v)) {
        const x = giro(v[k], n + 1);
        if (x !== v[k]) cambiato = true;
        o[k] = x;
      }
      return cambiato ? o : v;
    };
    return giro(valore, 0);
  }

  global.SN_GUARDIANO_STATICO = {
    controlla, ibanValido, luhn, cartaValida, carteNelTesto,circuitoDi, hostNominato, hostDi, stessoSito, linkNelTesto,
    segretiNelTesto, pezziScritti, pezziScrittiAPassi, segretiInUscita, codiciInElenco, LO_STESSO_CODICE, MISURE_CIFRE, cifre, oscuraSegreti, trattiSegreti, partiSegreto, finestreDi, finestreSegreto, haFinestra, SEGRETO_MIN, PASSWORD_MIN, segretoDi, segnaPassword, OSCURATO, FINESTRA,
    sembraPassword, senzaSegnoDiFrase, indirizzoOEmail, composto, ANNUNCI, ANNUNCIO_LARGO, ANNUNCIO_DOPO_PAROLE, VERSO, AVVERBI, MODALI, COMPLEMENTO, CAMBI, PARTICIPI, PASSATI, PROPRIETA_PASSWORD,
    AVVERBIO, avverbiComeSpazi, VERBI_CAMBIO, CAMBIO: CAMBIO_VALORE, cambioFra, valoriDopoIlNome, ALTRO_SEGRETO, UNITA,
    pinDiFabbrica, pinDopoQuelloDiFabbrica, annoDelDiscorso, CAMBI_INFINITI, DIMENTICATA,
    ELENCO: { SEPARA, CONGIUNZIONE }, PALLINI, CON_LETTERE, FORME_CHIAVE, NOME_CODICE, CORPO_PEM, CORPO_PUTTY, TOKEN_TELEGRAM, PREFISSO_FISSO,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
