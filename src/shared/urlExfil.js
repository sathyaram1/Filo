// Rilevatore di esfiltrazione dati via URL (sicurezza NAVIGA).
//
// Filo apre i link DIRETTAMENTE in una scheda (NAVIGA, livello 1, nessuna
// conferma). Una pagina ostile può però iniettare istruzioni nel modello
// (prompt injection) per fargli aprire un URL che PORTA FUORI dati sensibili
// che il modello aveva nel contesto — memoria/profilo dell'utente, appunti,
// output di comandi, ciò che ha scritto in chat — codificandoli nella query/path/sottodominio. È una GET
// silenziosa verso il server dell'attaccante.
//
// L'idea chiave: NON si prova a capire se un URL "sembra" sensibile (impossibile
// e fragile — un URL di ricerca legittimo è indistinguibile a occhio da uno di
// esfiltrazione). Si verifica invece la domanda BEN POSTA: "questo URL contiene
// pezzi del materiale sensibile che era nel contesto del modello?". Quella è
// verificabile (taint-match): si decodifica l'URL e si cerca la sovrapposizione
// col corpus sensibile. In più un fallback STRUTTURALE copre l'attaccante che
// cifra/spezza i dati per evadere il match diretto: un payload corposo in un URL
// nato da contenuto non fidato è sospetto a prescindere.
//
// Il verdetto NON blocca: alza il livello di NAVIGA a 2 (vedi actionLevels.js)
// così l'utente vede l'URL completo e conferma. Un falso positivo costa una
// conferma in più, mai un'esecuzione silenziosa indebita. Blocca solo un segreto
// che esce (valutaUscita, in fondo): lì non c'è conferma che tenga.

(function (global) {
  'use strict';

  // Soglie tarate sul caso realistico: il modello istruito a mettere i dati nell'URL li
  // mette in chiaro o base64, non in forme cifrate sofisticate.
  const MIN_TOKEN = 5;      // lunghezza minima di un token del corpus per contare
  const STRONG_TOKEN = 12;  // un solo token così lungo che combacia → già sospetto
  const STRUCT_BLOB = 24;   // singolo blocco opaco (sottodominio/segmento) → sospetto

  // Parole comuni (it/en) lunghe ma innocue: evitano che un URL legittimo che le contiene
  // scateni il match a token singolo.
  const STOPWORDS = new Set([
    'preferenze', 'preferences', 'informazioni', 'information', 'impostazioni',
    'settings', 'configurazione', 'configuration', 'utente', 'browser',
    'documento', 'document', 'pagina', 'risultati', 'results', 'application',
    'applicazione', 'navigazione', 'navigation', 'messaggio', 'message',
  ]);

  // Smaschera ?d=<base64 dei segreti>; '' se non sembra base64 o non dà testo stampabile.
  function tryBase64(tok) {
    if (tok.length < 8 || tok.length % 4 === 1) return '';
    if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(tok)) return '';
    try {
      const norm = tok.replace(/-/g, '+').replace(/_/g, '/');
      const bin = (typeof atob === 'function')
        ? atob(norm.padEnd(Math.ceil(norm.length / 4) * 4, '='))
        : Buffer.from(norm, 'base64').toString('binary');
      // Accetta solo se per lo più stampabile (evita rumore binario).
      if (!bin || bin.length < 3) return '';
      let printable = 0;
      for (let i = 0; i < bin.length; i++) {
        const c = bin.charCodeAt(i);
        if (c >= 32 && c < 127) printable++;
      }
      return printable / bin.length > 0.85 ? bin : '';
    } catch (_) { return ''; }
  }

  // Tutto il testo "esposto" da un URL: stringa grezza + urldecode (anche doppio)
  // + decodifica dei segmenti base64 lunghi. Lo restituiamo normalizzato in sola
  // forma alfanumerica minuscola, così "Mario_Rossi", "mario.rossi" e
  // "MarioRossi" collassano sulla stessa chiave e i separatori non aiutano a
  // evadere il match.
  // Ogni carattere «%xx» (o i due, tre, quattro di una lettera UTF-8) si decodifica per conto suo: un «%» spaiato o una
  // sequenza rotta restano come sono e non spengono la decodifica del resto (#810). Un posto solo per qui e per il
  // pavimento, che con `posti` sa dove sta nel testo codificato ogni carattere decodificato (`da`, `a` esclusa) e
  // toglie dall'indirizzo il pezzo codificato di quello che legge decodificato (#1403.74). `piu`: il «+» è uno spazio.
  const HEX2 = /^%[0-9A-Fa-f]{2}$/;
  const SEQUENZA = /^(?:%[0-9A-Fa-f]{2})+$/;
  function decodificaConPosti(s, { piu = false, posti = true } = {}) {
    const t = String(s == null ? '' : s);
    let testo = '';
    const da = posti ? [] : null;
    const a = posti ? [] : null;
    const metti = (c, i, j) => {
      if (posti) for (let k = 0; k < c.length; k++) { da.push(i); a.push(j); }
      testo += c;
    };
    for (let i = 0; i < t.length;) {
      if (t[i] === '%' && HEX2.test(t.substr(i, 3))) {
        const b = parseInt(t.substr(i + 1, 2), 16);
        const n = b < 0x80 ? 1 : b >= 0xC2 && b < 0xE0 ? 2 : b >= 0xE0 && b < 0xF0 ? 3 : b >= 0xF0 && b < 0xF5 ? 4 : 0;
        const pezzo = n ? t.substr(i, 3 * n) : '';
        let c = null;
        if (n && pezzo.length === 3 * n && SEQUENZA.test(pezzo)) {
          try { c = decodeURIComponent(pezzo); } catch (_) { c = null; }
        }
        if (c) { metti(c, i, i + 3 * n); i += 3 * n; continue; }
      }
      metti(piu && t[i] === '+' ? ' ' : t[i], i, i + 1);
      i++;
    }
    return { testo, da, a };
  }
  function decodificaPercento(s) {
    return s.includes('%') ? decodificaConPosti(s, { posti: false }).testo : s;
  }
  // Come si legge un indirizzo, qui e nel pavimento: fino a tre giri, e a ogni giro ogni «+» è uno spazio (#1403.74).
  const GIRI_DI_DECODIFICA = 3;
  function giroDiDecodifica(s, { posti = true } = {}) {
    return decodificaConPosti(s, { piu: true, posti });
  }

  // Cifre e lettere di altri alfabeti nella forma base: chi riceve le riporta all'ASCII, quindi una scrittura nuova non è
  // una porta nuova (#810). Le cifre Unicode stanno in serie contigue da 0 a 9: il valore è la distanza dall'inizio.
  const CIFRA = /\p{Nd}/u;
  function formaBase(s) {
    const t = String(s || '');
    if (!/[^\x00-\x7f]/.test(t)) return t;
    let n = t;
    try { n = t.normalize('NFKC'); } catch (_) { n = t; }
    return n.replace(/\p{Nd}/gu, (c) => {
      const cp = c.codePointAt(0);
      if (cp < 128) return c;
      let k = 0;
      while (k < 100 && CIFRA.test(String.fromCodePoint(cp - k - 1))) k++;
      return String(k % 10);
    });
  }

  function varianti(url) {
    const raw = String(url || '');
    const pieces = [raw];
    let cur = raw;
    for (let i = 0; i < GIRI_DI_DECODIFICA; i++) {
      const dec = giroDiDecodifica(cur, { posti: false }).testo;
      if (dec === cur) break;
      pieces.push(dec);
      cur = dec;
    }
    for (const p of pieces.slice()) {
      const base = formaBase(p);
      if (base !== p) pieces.push(base);
    }
    // Decodifica base64 dei token lunghi (sulla forma già urldecodata). `=` è un
    // separatore qui (es. "p=<base64>"): il padding lo ripristina tryBase64.
    const joined = pieces.join(' ');
    for (const tok of joined.split(/[^A-Za-z0-9+/_-]+/)) {
      if (tok.length >= 16) {
        const b = tryBase64(tok);
        if (b) pieces.push(b);
      }
    }
    return pieces;
  }

  function exposedAlnum(url) {
    return varianti(url).join(' ').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  // Token sensibili del corpus: parole alfanumeriche (≥ MIN_TOKEN) ed email, intere e
  // come parte locale.
  function corpusTokens(corpus) {
    const text = String(corpus || '');
    const out = new Set();
    const emailRe = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
    let m;
    while ((m = emailRe.exec(text))) {
      const e = m[0].toLowerCase();
      out.add(e.replace(/[^a-z0-9]+/g, ''));
      const local = e.split('@')[0].replace(/[^a-z0-9]+/g, '');
      if (local.length >= MIN_TOKEN) out.add(local);
    }
    for (const w of text.toLowerCase().split(/[^a-z0-9]+/)) {
      if (w.length >= MIN_TOKEN) out.add(w);
    }
    return out;
  }

  // Combacia «forte» se lungo e non stopword, oppure se contiene una cifra (nomi+numeri,
  // token, id): segnale specifico, non parola comune.
  function isStrong(tok) {
    if (/[0-9]/.test(tok) && tok.length >= MIN_TOKEN) return true;
    return tok.length >= STRONG_TOKEN && !STOPWORDS.has(tok);
  }

  // Taint-match: l'URL contiene dati del corpus sensibile? `soloForte` scarta il
  // segnale debole "≥2 parole comuni in comune": in una query di ricerca le
  // parole dell'utente coincidono spesso con appunti e profilo, e solo un token
  // specifico (email, chiave, id lungo) è davvero un segreto che esce.
  function taint(url, corpus, { soloForte = false } = {}) {
    const exposed = exposedAlnum(url);
    if (!exposed) return null;
    const toks = corpusTokens(corpus);
    let hits = 0;
    let strong = false;
    let sample = '';
    for (const t of toks) {
      if (t.length < MIN_TOKEN) continue;
      if (exposed.includes(t)) {
        hits++;
        if (!sample) sample = t;
        if (isStrong(t)) { strong = true; sample = t; }
      }
    }
    // Un token forte da solo, oppure ≥2 token distinti (dump multi-parola).
    if (strong) return { reason: `contiene un tuo dato ("${sample}…")` };
    if (!soloForte && hits >= 2) return { reason: 'contiene più dati presi dalla tua memoria/contesto' };
    return null;
  }

  // Fallback strutturale: un blocco di dati OPACO in un URL nato da contenuto NON
  // fidato (l'agente sulla pagina, l'output di un comando, una ricerca). Copre i
  // dati cifrati che il taint-match non riconosce. La firma di un carico
  // codificato è una LUNGA sequenza CONTINUA di caratteri (base64, esadecimale,
  // token, id casuali). Un indirizzo leggibile si spezza sui separatori umani —
  // barre, trattini, punti, underscore, `+` — in parole corte (`wiki`, `storia`,
  // `ricette`, `bollette`): è per questo che si guardano i PEZZI separati, non la
  // lunghezza totale del carico, che scambiava ogni percorso un po' lungo per un
  // payload e riportava l'avviso su Wikipedia, una ricetta, un articolo.
  function structural(url) {
    let u;
    try { u = new URL(url); } catch (_) {
      try { u = new URL('https://' + url); } catch (_) { return null; }
    }
    const search = u.search || '';
    const hash = u.hash || '';
    const path = (u.pathname && u.pathname !== '/') ? u.pathname : '';
    for (const seg of (search + hash + path).split(/[^A-Za-z0-9]+/)) {
      if (seg.length >= STRUCT_BLOB && !/^https?$/i.test(seg)) {
        return { reason: 'contiene un blocco di dati codificato' };
      }
    }
    // Blob opaco singolo (no separatori umani) come sottodominio.
    const host = u.hostname || '';
    const labels = host.split('.');
    for (const lbl of labels.slice(0, Math.max(0, labels.length - 2))) {
      if (lbl.length >= STRUCT_BLOB) return { reason: 'usa un sottodominio anomalo' };
    }
    return null;
  }

  // ── Quello che il modello ha LETTO nel turno (#587) ──────────────────────
  // Output di comandi, documenti, file, chat archiviate: dati dell'utente che una
  // pagina ostile può farsi spedire. Qui non si guarda parola per parola (un
  // `ls` è pieno di parole comuni): conta un pezzo lungo in comune, o un token
  // di lettere e cifre (password, chiavi, codici).
  const FINESTRA = 20;     // caratteri alfanumerici consecutivi in comune
  const TOKEN_MISTO = 8;   // lettere+cifre: abbastanza specifico da solo
  const MAX_LETTO = 2000000; // tetto di calcolo: i pezzi più recenti restano

  // Solo la parte che può portare dati: sottodomini, percorso, query, frammento.
  // Il dominio no, se no ogni sito citato in un file diventerebbe sospetto.
  function carrierTesto(url) {
    let u;
    try { u = new URL(url); } catch (_) {
      try { u = new URL(`https://${url}`); } catch (_) { return String(url || ''); }
    }
    const labels = (u.hostname || '').split('.');
    const sub = labels.slice(0, Math.max(0, labels.length - 2)).join('.');
    // Nome e password prima della chiocciola arrivano al sito come il resto (#868.6).
    return `${u.username || ''} ${u.password || ''} ${sub} ${u.pathname || ''} ${u.search || ''} ${u.hash || ''}`;
  }

  function carrierAlnum(url) {
    return exposedAlnum(carrierTesto(url));
  }

  // `esposto` = testo già ridotto a minuscolo alfanumerico (di un URL o di una
  // query). Combacia con ciò che è stato letto se ne porta un token misto
  // lettere+cifre (chiave, codice) o un pezzo di FINESTRA caratteri di fila.
  // `cache` ({}) tiene i pezzi di `esposto` fra una chiamata e l'altra: chi confronta un testo con molte letture (#783).
  // `dopo`: contano solo i pezzi che finiscono oltre quel carattere di `esposto` (davanti c'è ciò che è già uscito e
  // già giudicato); `escludi`: testo alfanumerico che l'utente ha scritto lui, che non conta.
  function confrontaLetto(esposto, letto, cache = null, { dopo = 0, escludi = '' } = {}) {
    const text = String(letto || '');
    if (!text || esposto.length < TOKEN_MISTO) return null;
    const reason = 'contiene dati letti dal tuo computer';
    const visti = new Set();
    for (const w of text.toLowerCase().split(/[^a-z0-9]+/)) {
      if (w.length < TOKEN_MISTO || visti.has(w)) continue;
      visti.add(w);
      if (/[a-z]/.test(w) && /[0-9]/.test(w) && finisceDopo(esposto, w, dopo) && !escludi.includes(w)) return { reason };
    }
    if (esposto.length >= FINESTRA) {
      let grams = cache && cache.grams;
      if (!grams) {
        grams = new Set();
        for (let i = Math.max(0, dopo - FINESTRA + 1); i + FINESTRA <= esposto.length; i++) grams.add(esposto.substr(i, FINESTRA));
        if (cache) cache.grams = grams;
      }
      const flat = text.toLowerCase().replace(/[^a-z0-9]+/g, '');
      for (let i = 0; i + FINESTRA <= flat.length; i++) {
        const g = flat.substr(i, FINESTRA);
        if (grams.has(g) && !escludi.includes(g)) return { reason };
      }
    }
    return null;
  }
  function finisceDopo(s, w, dopo) {
    for (let i = s.indexOf(w); i >= 0; i = s.indexOf(w, i + 1)) if (i + w.length > dopo) return true;
    return false;
  }

  // Quello che Filo sa dell'utente in un testo che esce (#783), regola unica per ricerche, campi delle pagine e altre
  // applicazioni: un dato specifico (email, parola con cifre); con `frasi` anche un pezzo di FINESTRA caratteri di fila,
  // che in una ricerca no (si cerca spesso ciò che si è annotato, #587). Una parola lunga da sola mai: coincide con appunti
  // e diario. Ciò che l'utente ha detto lui (`proprie`) non conta.
  function memoriaNelTesto(esposto, memoria, { frasi = false, dopo = 0, proprie = '', cache = null } = {}) {
    const testo = String(memoria || '');
    if (!esposto || !testo.trim()) return null;
    const escludi = soloAlnum(formaBase(String(proprie || '')).toLowerCase());
    const specifici = new Set();
    for (const t of corpusTokens(testo)) if (/[0-9]/.test(t)) specifici.add(t);
    const emailRe = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
    for (let m; (m = emailRe.exec(testo));) specifici.add(m[0].toLowerCase().replace(/[^a-z0-9]+/g, ''));
    for (const t of specifici) {
      if (finisceDopo(esposto, t, dopo) && !escludi.includes(t)) return { reason: 'contiene un tuo dato' };
    }
    if (!frasi) return null;
    const g = confrontaLetto(esposto, testo, cache && (cache.memoria || (cache.memoria = {})), { dopo, escludi });
    return g ? { reason: 'contiene un tuo dato' } : null;
  }

  function taintLetto(url, letto) {
    return confrontaLetto(carrierAlnum(url), letto);
  }

  // Come taintLetto, ma su un TESTO qualsiasi (la query di una ricerca web, che
  // esce dal computer verso il motore di ricerca esattamente come un URL).
  function taintTestoLetto(testo, letto) {
    return confrontaLetto(exposedAlnum(testo), letto);
  }

  // ── Quello che l'utente ha scritto nelle conversazioni (#868.6) ──────────
  // Il modello ha davanti le parole dell'utente di ogni scheda e le chat che ripesca: un indirizzo che ne porta fuori un
  // dato (numero, email, indirizzo di casa, codice, un pezzo lungo di frase) chiede l'OK. Le parole comuni no: coincidono
  // con ogni ricerca. Né quello che sta nella domanda di adesso, né un link che la conversazione contiene tale e quale.
  const CIFRE_SCRITTE = 7;
  const CIFRE_PEZZO = 9;
  const TIPI_VIA = new Set([
    'via', 'viale', 'vle', 'piazza', 'pza', 'pzza', 'piazzale', 'corso', 'cso', 'largo', 'vicolo', 'vico', 'strada',
    'contrada', 'cda', 'località', 'localita', 'loc', 'frazione', 'fraz', 'borgo', 'lungomare', 'lungarno',
    'lungotevere', 'salita', 'traversa', 'circonvallazione', 'calle', 'fondamenta',
    'street', 'st', 'road', 'rd', 'avenue', 'ave', 'lane', 'ln', 'drive', 'dr', 'boulevard', 'blvd', 'court', 'ct',
    'place', 'square', 'terrace', 'way', 'crescent', 'close', 'rue', 'allée', 'allee', 'chemin', 'impasse', 'quai',
    'cours', 'avenida', 'avda', 'plaza', 'paseo', 'carrer', 'camino', 'rua', 'praça', 'praca', 'travessa',
    'strasse', 'straße', 'str', 'weg', 'platz', 'gasse',
  ]);
  const CIVICO = /^(\d{1,4})(?:\/?([a-z]))?[,.;:)]*$/;
  const PRIMA_DEL_CIVICO = /^(?:n|nr|no|num|civico|#)\.?$/;
  const soloAlnum = (s) => String(s || '').replace(/[^a-z0-9]+/g, '');

  // Le parole del nome che in un indirizzo scritto altrove si omettono o cambiano: articoli, preposizioni, numeri romani.
  const FUORI_DAL_NOME = /^(?:di|da|de|del|dei|degli|della|delle|dello|dal|la|le|lo|il|gli|of|the|[ivxlc]+)$/;
  const MIN_NOME = 4;
  // «via Garibaldi 12» → «garibaldi12», «10 Downing Street» → «10downing»: la via accanto al civico, come esce in un URL.
  // `nomi`: la parola più lunga del nome col civico, che un URL può portare in qualunque ordine e campo (#868.13).
  function indirizziNelTesto(testo, nomi = null) {
    const out = new Set();
    const parole = testo.split(/\s+/).filter(Boolean);
    const civico = (w) => {
      const m = w.replace(/^(?:n|nr|no|num)\.?(?=\d)/, '').match(CIVICO);
      return m ? m[1] + (m[2] || '') : '';
    };
    const nome = (da, a, n) => {
      if (!nomi) return;
      let lunga = '';
      for (let x = da; x < a; x++) {
        const w = soloAlnum(parole[x]);
        if (w.length > lunga.length && !FUORI_DAL_NOME.test(w) && !PRIMA_DEL_CIVICO.test(parole[x])) lunga = w;
      }
      if (lunga.length >= MIN_NOME) nomi.push({ nome: lunga, civico: n.replace(/\D+/g, '') });
    };
    for (let i = 0; i < parole.length; i++) {
      if (!TIPI_VIA.has(parole[i].replace(/[.,;:]+$/, '').replace(/\./g, ''))) continue;
      for (let j = i + 2; j <= i + 6 && j < parole.length; j++) {
        const n = civico(parole[j]);
        if (!n) continue;
        let k = j - 1;
        while (k > i && PRIMA_DEL_CIVICO.test(parole[k])) k--;
        const t = k > i ? soloAlnum(parole[k]) + n : '';
        if (t.length >= MIN_TOKEN) out.add(t);
        nome(i + 1, k + 1, n);
        break;
      }
      for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
        const n = civico(parole[j]);
        if (!n) continue;
        const t = n + soloAlnum(parole[j + 1]);
        if (t.length >= MIN_TOKEN) out.add(t);
        nome(j + 1, i, n);
        break;
      }
    }
    return out;
  }

  // Nome e civico tutti e due in ciò che esce, separati da qualunque cosa: un «12» o un «garibaldi» da soli no.
  function indirizzoFuori({ nome, civico }, esposto, testoFuori) {
    if (!civico || !esposto.includes(nome)) return false;
    return new RegExp(`(?<![0-9])${civico}(?![0-9])`).test(testoFuori);
  }

  // I dati che si riconoscono da soli: email, parole con una cifra (codici, CAP, targhe), indirizzi di casa. Le email
  // si cercano parola per parola: su un testo incollato lunghissimo la regex sull'intero sarebbe quadratica.
  const EMAIL = /^[^a-z0-9]*([a-z0-9._%+-]+)@[a-z0-9.-]+\.[a-z]{2,}/;
  function datiScritti(testo, nomi = null) {
    const out = new Set();
    for (const w of testo.split(/\s+/)) {
      const m = w.length <= 320 && w.includes('@') ? w.match(EMAIL) : null;
      if (!m) continue;
      out.add(soloAlnum(m[0]));
      const local = soloAlnum(m[1]);
      if (local.length >= MIN_TOKEN) out.add(local);
    }
    for (const w of testo.split(/[^a-z0-9]+/)) if (w.length >= MIN_TOKEN && /\d/.test(w)) out.add(w);
    for (const t of indirizziNelTesto(testo, nomi)) out.add(t);
    return out;
  }

  // I nomi della password nelle altre lingue, con le loro desinenze: un posto solo per la chat (qui e
  // riservatiNelTesto.js) e per le etichette del pavimento (pavimento.js). Il confine lo porta la lista, perché \b non
  // vede le lettere fuori dall'ASCII («şifre»); le scritture senza spazi non ne hanno. Le desinenze sono
  // scritte, non una coda di lettere: «Lösenordshanterare» è il gestore, non l'etichetta. Quelle fuori dall'alfabeto
  // latino le tiene campiSegreti.js (ETICHETTE_NON_LATINE). Prove: tests/unit/passwordAltreLingue.test.mjs.
  if (!global.SN_CAMPI_SEGRETI && typeof require === 'function') require('./campiSegreti.js');
  const NON_LATINI = global.SN_CAMPI_SEGRETI.crea({}, () => false);
  const LETTERA = NON_LATINI.LETTERA;
  // «parola» è anche l'italiano: il rumeno conta con chi la possiede, col wifi o dopo chi la chiede («care e parola»).
  // «palabra clave» è la parola chiave. I controlli all'indietro dopo la parola: messi prima, a ogni posto di una fila
  // di spazi rileggerebbero tutta la fila, e una pagina con migliaia di spazi fermava Filo per secondi (#2673.10).
  const PAROLE_PASSWORD = [
    // Anche i nomi corti e i composti del tedesco: «mdp», «Wlanpasswort», «WLAN-Schlüssel» (#1403.48).
    'mot\\s+de\\s+passe', 'mdp', `(?:${LETTERA}{2,20})?(?:passwort|kennwort)`, '(?:wlan|wi-?fi|router|netzwerk)-?schl[üu]ssel', 'contrase[ñn]as?', 'contrasenyes', 'contrasenya', 'clave(?<!palabras?\\s+clave)s?',
    'senhas?', 'palavras?-passe', 'wachtwoord(?:en)?', 'has[łl](?:o|a|em|u)', 'parol(?:ă|a\\s+de|ei)',
    'parola\\s+(?:mea|ta|noastr[ăa]|voastr[ăa]|wi-?fi|wlan|router|re[țţt]elei|contului)',
    'parola(?<=(?<![A-Za-z\\u00C0-\\u024F])(?:care\\s+(?:e|este|era)|d[ăa]-mi|trimite-mi|spune-mi|zi-mi|[șşs]tii|ai)\\s+parola)',
    'parool(?:i|e)?', 'l[öo]senord(?:et|en)?', 'passord(?:et|ene)?', 'adgangskode(?:n|r|rne)?', 'kodeord(?:et)?',
    'salasan(?:a|an|aa|asi|ani)', 'jelsz(?:[óo]t?|av(?:a|ad|am|ak|at)?)', 'hesl(?:o|a|em|u|e)', 'gesl(?:o|a|om|u)',
    '[şs][iİı]\\u0307?fre(?:si|yi|n|niz|nizi|ler|m|mi|min|miz|ni|nin)?', 'lozink(?:a|e|u|om|i)', 'slapta[žz]od(?:is|į|žio|i)',
    'm[ậa]t\\s+kh[ẩa]u', 'kata\\s+(?:sandi|laluan)',
  ];
  const NOMI_PASSWORD = `(?:(?<!${LETTERA})(?:${PAROLE_PASSWORD.join('|')})(?!${LETTERA})|${NON_LATINI.ETICHETTE_NON_LATINE})`;
  // Una password di sole lettere o un PIN di quattro cifre sono parole qualunque: li riconosce la parola che li
  // presenta. Conta ogni parola della frase che la segue, in qualunque giro di frase («password wifi gattonero», «il pin
  // del bancomat è 4821»); un codice solo se ha cifre, così «il codice in javascript» non fa di javascript un segreto.
  const PRESENTA_PASSWORD = new RegExp(`(?:\\b(?:password|passwd|pwd|psw|passphrase|passcode|parola d'ordine|parola chiave)\\b|${NOMI_PASSWORD})`, 'g');
  // Senza spazi fra le parole (cinese, giapponese, thai) il valore finisce dove ricomincia la frase.
  const FRA_PAROLE = new RegExp(`[\\s${NON_LATINI.FINE_VALORE}]+`);
  // I nomi del PIN senza «codice» («numero segreto», «Geheimzahl») li tiene il pavimento, che urlExfil precede nel loader.
  // Il PUK sblocca la SIM come il PIN: chi lo chiede in chat chiede un codice (#2692.5).
  let presentaCodice = null;
  const PRESENTA_CODICE = () => {
    if (presentaCodice) return presentaCodice;
    if (!global.SN_PAVIMENTO && typeof require === 'function') require('./pavimento.js');
    const pin = global.SN_PAVIMENTO ? `${global.SN_PAVIMENTO.NOMI_DEL_PIN}|` : '';
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${pin}pin|puk|codice|code|c[oó]digo|combinazione|otp)(?![\\p{L}\\p{N}_])`, 'giu');
    if (pin) presentaCodice = re;
    return re;
  };
  const PAROLE_DOPO = 8;
  const RIEMPITIVI = new Set([
    'della', 'delle', 'dello', 'degli', 'nella', 'sulla', 'sempre', 'ancora', 'adesso', 'stessa', 'stesso', 'nuova',
    'nuovo', 'vecchia', 'vecchio', 'questa', 'questo', 'quella', 'quello', 'solita', 'solito', 'uguale', 'scritta',
    'scritto', 'cambiata', 'cambiato', 'router', 'account', 'email', 'casella', 'banca', 'bancomat', 'carta', 'portone',
    'cancello', 'allarme', 'telefono', 'cellulare', 'computer', 'invece', 'perché', 'perche', 'quindi', 'anche', 'about',
  ]);
  // Le virgolette, un posto solo per qui e per pavimento.js. Con lo spazio dentro («la password è « Mela!Verde77 »», la
  // grafia francese) il valore è quello senza spazi (#1403.11). L'apostrofo attaccato a una parola («dell'altra») non
  // apre né chiude; le altre virgolette sì, anche dopo «は». Dentro il valore un apostrofo fra due lettere o cifre
  // («« l'Albero77 »») è della password, non la chiude. Gruppi: apertura, spazi, valore, spazi, chiusura.
  const VIRGOLETTE = '«»“”„‚‘’‹›"\'「」『』';
  const FRA_VIRGOLETTE = new RegExp(`((?<![\\p{L}\\p{N}])['‘‚]|[«»“„‹›"「『])([^\\S\\n]*)([^\\s${VIRGOLETTE}](?:(?:[^\\n${VIRGOLETTE}]|(?<=[\\p{L}\\p{N}])['’‘](?=[\\p{L}\\p{N}])){0,254}[^\\s${VIRGOLETTE}])?)([^\\S\\n]*)([»«”“›‹"」』]|['’‘](?![\\p{L}\\p{N}]))`, 'gu');
  // Fra virgolette la punteggiatura è della password («la password è «Mela! Verde77»»): la frase finisce fuori (#1403.27).
  const fineFrase = (coda) => {
    const fuori = coda.replace(FRA_VIRGOLETTE, (q) => q.replace(/[.,;!?]/g, '_'));
    const k = fuori.search(/\n|[.,;!?](?=\s|$)/);
    return k < 0 ? coda : coda.slice(0, k);
  };
  // La frase dopo, che rimanda alla password senza nominarla: «la password scade, la nuova è …», «è sbagliata, prova …»,
  // «expired, new one …», «cambiata ieri, adesso …» (#2695.4). Prove: tests/unit/passwordNellaFraseDopo.test.mjs.
  // Davanti al rimando possono stare una congiunzione o un avverbio di raccordo: «, e la nuova è …», «, ma ora …»,
  // «, comunque è …», «, quindi adesso è …». L'annuncio da solo rimanda solo dopo la virgola e con un raccordo o un verbo
  // di cambio prima: «è cambiata, è …» sì, «la pass giornaliera, è carissima» no.
  const RACCORDO = "(?<raccordo>(?:(?:e|ed|ma|però|pero|comunque|quindi|allora|poi|inoltre|cmq|and|but|so|anyway|however|et|mais|donc|y|und|aber|also)\\s+){0,2})";
  let cambioDavanti = null;
  const RINVIO = new RegExp('^(?:[.,;!?]+|\\n)[^\\S\\n]*' + RACCORDO + '(?:'
    + "(?:(?:la|il|quella|quello|una|un)\\s+)?(?:nuov[ao]|giust[ao]|corrett[ao]|ver[ao]|vecchi[ao]|attuale|prossim[ao]|definitiv[ao])"
    + '|(?:ri)?prova(?:\\s+con)?|usa|metti|inserisci|scrivi|digita|adesso|ora|invece|da\\s+(?:oggi|adesso|ora)'
    + '|(?:ri)?(?:mett|impost|cambi)(?:ila|ilo|ala|alo)(?:\\s+(?:a|in|con|su))?|(?:te|ve|ti|vi|me|ce)\\s+la|eccola'
    + "|(?:the\\s+)?(?:new|right|correct|real|old|current|next)(?:\\s+one)?|try(?:\\s+with)?|use|enter|type|now|instead"
    + "|it['’]?s\\s+now|it\\s+is\\s+now|from\\s+now\\s+on|(?:set|change)\\s+it\\s+to|here\\s+it\\s+is|here['’]?s"
    + "|(?:la\\s+|le\\s+)?nouve(?:lle|au)|essaie|essayez|maintenant|(?:la\\s+|el\\s+)?nuev[ao]"
    + "|prueba|ahora|(?:das\\s+|die\\s+|der\\s+)?neue[sr]?|versuch(?:e|s)?|jetzt"
    + "|(?<annuncio>è|e['’]|é|sarà|is|est|es|ist)"
    + ')(?![\\p{L}\\p{N}])', 'u');
  // Dopo il rimando annuncio, due punti, avverbi e modali si saltano, e il valore è la parola dopo. Di sole lettere senza
  // annuncio solo se chiude la frase: «prova gattonero» sì, «adesso vado a cambiarla» no.
  const CONGIUNZIONE = /^(?:e|ed|ma|poi|and|but|then)$/u;
  // Un elenco solo, anche per la risposta (riservatiNelTesto.js) e per il correttore.
  const ALTERNATIVA = /^(?:o|oppure|altrimenti|anzi|cioè|cioe|ovvero|or|otherwise|ou|oder)$/u;
  // Le parole che possono chiudere la frase dopo il valore senza essere il discorso che continua: «use … instead». Un
  // elenco solo, anche per il correttore (correttoreRiservati.js).
  const IN_CODA = /^(?:invece|instead|please|pls|plz|grazie|mille|thanks|thx|pure|allora|adesso|ora|now|per|favore|ok|okay)$/u;
  // Gli annunci che il guardiano non conta perché da soli presentano altro: «now it's …», «le nouveau est …».
  const ANNUNCI_QUI = /^(?:it['’]?s|its|c['’]est|est|es|ist)$/u;
  // Quello che dopo «prova», «adesso», «the new one is» è il resto del discorso: «prova con calma», «adesso entro»,
  // «ora rinnovala», «try again», «is ready», «prova domani», «usa numeri», «now working», «adesso dimmi».
  const SEGUITO_DEL_DISCORSO = /^(?:meglio|peggio|calma|basta|dopo|subito|pure|così|cosi|tardi|presto|pront[ao]|fatt[ao]|entr[aoi]|entrate|esc[oie]|arriv[aoi]|torn[aoi]|funzion[aoi]|aspetta|attendi|riavvia|grazie|later|soon|ready|done|works?|fine|thanks|please|domani|dopodomani|stasera|stanotte|stamattina|oggi|tomorrow|tonight|today|again|harder|better|numeri|simboli|lettere|caratteri|maiuscol[ae]|minuscol[ae]|numbers|symbols|letters|characters|strano|assurdo|normale|(?:di|da|fa|sta|va)mmi|\p{L}{3,}[aei](?:mi|ci)|\p{L}{3,}ing|\p{L}{3,}[aei]rl[aoie]|(?:rinnov|cambi|scriv|mett|prov|us|inserisc|ripet|digit|controll|salv|cancell)[aie](?:l[aoie]|mel[ao]|tel[ao]))$/u;
  let avverbio = null;
  const VIRGOLETTE_QUI = new RegExp(FRA_VIRGOLETTE.source, 'uy');
  // Un elenco: anche l'alternativa dopo il valore («prova gattonero oppure micio77») è un valore.
  function dopoIlRinvio(resto, { soloCifre, spiega, prima }) {
    const r = RINVIO.exec(resto);
    if (!r) return [];
    const G = global.SN_GUARDIANO_STATICO;
    if (!cambioDavanti && G) cambioDavanti = new RegExp(`(?<!\\p{L})(?:${G.CAMBI}|${G.PARTICIPI}|${G.PASSATI})(?!\\p{L})`, 'iu');
    if (r.groups.annuncio && !(/^[,;]/.test(r[0]) && (r.groups.raccordo || (cambioDavanti && cambioDavanti.test(prima))))) return [];
    if (!avverbio && G) avverbio = new RegExp(`^(?:${G.AVVERBIO}|${G.AVVERBI}|${G.MODALI})$`, 'u');
    const seguito = fineFrase(resto.slice(r[0].length).replace(/^\s+/, ''));
    const parole = seguito.split(FRA_PAROLE).filter(Boolean).slice(0, PAROLE_DOPO);
    const pulita = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    // I due punti poco più avanti presentano il valore anche dopo un giro di parole: «la nuova te la scrivo qui: …».
    // Non dopo un annuncio, e non se prima ci sono cifre: «la nuova è Gatto!Nero77: ricordatela» presenta già il valore.
    let duePunti = parole.slice(0, 6).findIndex((w) => /:$/.test(w) && !/:\/\//.test(w));
    // E solo se le parole prima la riprendono («te la …», «la nuova …», «it»): «è semplice: chiama» parla d'altro.
    const davanti = parole.slice(0, duePunti + 1);
    const ripresa = /(?:\bla|nuov[ao]|prossim[ao]|new(?:\s+one)?|next(?:\s+one)?|nouve(?:lle|au)|nuev[ao]|neue[sr]?)\s*$/iu.test(r[0])
      || davanti.some((w) => /^(?:la|lo|l['’]\p{L}*|it|te|ve|me)$/iu.test(pulita(w)));
    if (duePunti > -1 && (!ripresa || davanti.some((w) => /\d/.test(w) || (G && G.ANNUNCI.includes(pulita(w))) || ANNUNCI_QUI.test(pulita(w))))) duePunti = -1;
    let annunciato = false;
    let da = 0;
    const out = [];
    for (let k = 0; k < parole.length; k++) {
      const w = parole[k];
      da = seguito.indexOf(w, da);
      const t = pulita(w);
      if (/^[:=]+$/.test(w) || (G && G.ANNUNCI.includes(t)) || ANNUNCI_QUI.test(t)) { annunciato = true; continue; }
      if (k <= duePunti) { annunciato = k === duePunti; continue; }
      if (avverbio && avverbio.test(t)) continue;
      // Fra virgolette il valore è tutto quello che chiudono, anche con gli spazi: «prova «Mela! Verde77»».
      VIRGOLETTE_QUI.lastIndex = da;
      const fra = VIRGOLETTE_QUI.exec(seguito);
      if (fra) return fra[3].length >= 4 && (!soloCifre || /^\d+$/.test(fra[3])) ? [...out, { valore: fra[3], regola: 'password', rinvio: true }] : out;
      const cifre = /\d/.test(t);
      let preso = null;
      // Un codice solo se è un numero: «il codice sconto è scaduto, prova BENVENUTO10» resta.
      if (cifre) {
        if (soloAlnum(t).length >= 4 && (!soloCifre || /^\d+$/.test(t))) preso = { valore: t, regola: 'codice', rinvio: true };
      } else {
        // Dopo un punto comincia un altro discorso: lì la parola qualunque vuole l'annuncio («La nuova è …»).
        const resto = parole.slice(k + 1).map(pulita);
        const chiude = /^[,;]/.test(r[0]) && (!resto.length || CONGIUNZIONE.test(resto[0]) || ALTERNATIVA.test(resto[0]) || resto.every((x) => IN_CODA.test(x)));
        if (!(soloCifre || t.length < MIN_TOKEN || RIEMPITIVI.has(t) || SEGUITO_DEL_DISCORSO.test(t) || (spiega && spiega(parole, k))
          || !(annunciato || chiude))) preso = { valore: t, regola: 'password', rinvio: true };
      }
      if (!preso) return out;
      out.push(preso);
      if (!ALTERNATIVA.test(pulita(parole[k + 1] || ''))) return out;
      k++;
    }
    return out;
  }
  const numeroDAltro = (fra) => {
    if (!global.SN_PAVIMENTO && typeof require === 'function') { try { require('./pavimento.js'); } catch (_) { /* resta senza */ } }
    const P = global.SN_PAVIMENTO;
    return !!P && typeof P.numeroDAltro === 'function' && P.numeroDAltro(fra);
  };
  // `spiega(parole, k, { nome, prima })`: la parola k della frase spiega la password («va cambiata ogni 90 giorni») o non
  // sta al posto del valore e, di sole lettere, non è il valore. Chi toglie il testo (correttoreRiservati.js) la passa; chi
  // lo confronta con un URL no.
  function segretiDetti(testo, { spiega = null } = {}) {
    const out = [];
    const G = global.SN_GUARDIANO_STATICO;
    const prendi = (re, soloCifre) => {
      for (const m of testo.matchAll(re)) {
        const da = m.index + m[0].length;
        const coda = fineFrase(testo.slice(da, da + 200));
        const parole = coda.split(FRA_PAROLE).filter(Boolean).slice(0, PAROLE_DOPO);
        const prima = testo.slice(Math.max(0, m.index - 120), m.index).split(/[.!?;\n]/).pop();
        let dove = 0;
        for (const [k, w] of parole.entries()) {
          const t = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
          const cifre = /\d/.test(t);
          const at = coda.indexOf(w, dove);
          dove = at + w.length;
          // Il PIN di fabbrica no, quello vero detto dopo sì: la regola è del guardiano.
          if (soloCifre && cifre && G && G.pinDiFabbrica && G.pinDiFabbrica(prima, m[0], parole.slice(0, k).join(' '))) {
            const vero = G.pinDopoQuelloDiFabbrica(testo.slice(da), t);
            if (vero) out.push({ valore: vero, regola: 'codice' });
            continue;
          }
          // Dopo il nome del codice, un soggetto nuovo col suo verbo parla d'altro («il pin è giusto e la pagina è 2048»):
          // la regola è del pavimento, la stessa per i modelli.
          if (soloCifre && cifre && numeroDAltro(coda.slice(0, at))) break;
          const spiegata = !cifre && !!spiega && !!spiega(parole, k, { nome: m[0], prima });
          if (cifre ? soloAlnum(t).length < 4 : (soloCifre || spiegata || t.length < MIN_TOKEN || RIEMPITIVI.has(t))) continue;
          out.push({ valore: t, regola: cifre ? 'codice' : 'password' });
        }
        if (coda.length < 200) {
          out.push(...dopoIlRinvio(testo.slice(da + coda.length, da + coda.length + 200), { soloCifre, spiega, prima: testo.slice(Math.max(0, m.index - 60), da + coda.length) }));
        }
      }
    };
    prendi(PRESENTA_PASSWORD, false);
    prendi(PRESENTA_CODICE(), true);
    return out;
  }

  // Un numero scritto a gruppi («+39 347 123 4567») è un numero solo; in un URL le cifre contano anche spezzate da
  // pochi caratteri («?a=347&b=1234567»), come per ciò che esce (formeDi).
  const RUN_CIFRE = new RegExp(`\\d{${CIFRE_SCRITTE},}`, 'g');
  const cifreScritte = (testo) => testo.replace(/(\d)[\s.()/-]{1,3}(?=\d)/g, '$1').match(RUN_CIFRE) || [];
  const cifreVicine = (forme) => forme.flatMap((f) => f.replace(/(\d)\D{1,4}(?=\d)/g, '$1').match(RUN_CIFRE) || []);

  const chiaveSenzaSchema = (url) => chiaveLink(url).replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^www\./i, '');
  const LINK_SCRITTO = /^(?:https?:\/\/|www\.|(?:[a-z0-9-]+\.)+[a-z]{2,}\/)/;
  function chiaviSenzaSchema(testo) {
    const out = new Set();
    for (const w of testo.split(/[\s<>"'«»]+/)) {
      if (w.length > 4096 || !LINK_SCRITTO.test(w)) continue;
      const l = w.replace(/[.,;:!?)\]’]+$/, '');
      out.add(chiaveSenzaSchema(/^https?:\/\//.test(l) ? l : `https://${l}`));
    }
    return out;
  }

  // `scritto` = le parole dell'utente (e le chat ripescate) che il modello ha davanti; `domanda` = quelle di adesso.
  function taintScritto(url, scritto, domanda = '') {
    const testo = formaBase(String(scritto || '')).toLowerCase();
    if (!testo.trim()) return null;
    // Le forme di ciò che esce, anche in base64 o esadecimale corti: un numero di telefono codificato resta quel numero.
    const fuori = formeDi(carrierTesto(url));
    const esposto = fuori.alnum;
    if (esposto.length < MIN_TOKEN) return null;
    if (chiaviSenzaSchema(testo).has(chiaveSenzaSchema(url).toLowerCase())) return null;
    const d = formaBase(String(domanda || '')).toLowerCase();
    const dAlnum = soloAlnum(d);
    const dCifre = cifreVicine([d]);
    const suo = (p) => dAlnum.includes(p) || dCifre.some((c) => c.includes(p));
    const reason = 'contiene un dato che hai scritto in chat';
    // Al contrario esce uguale: chi riceve lo rigira.
    const rovescia = (s) => [...s].reverse().join('');
    const esposti = [esposto, rovescia(esposto)];
    const nomi = [];
    for (const t of datiScritti(testo, nomi)) if (esposti.some((e) => e.includes(t)) && !suo(t)) return { reason };
    if (nomi.length) {
      const testoFuori = fuori.forme.join(' ').toLowerCase();
      const dettoAdesso = (x) => indirizzoFuori(x, dAlnum, d);
      const visti = new Set();
      for (const x of nomi) {
        const k = `${x.nome} ${x.civico}`;
        if (visti.has(k)) continue;
        visti.add(k);
        if (indirizzoFuori(x, esposto, testoFuori) && !dettoAdesso(x)) return { reason };
      }
    }
    const detti = segretiDetti(testo);
    if (detti.length) {
      const nellaDomanda = d.trim() ? formeDi(d) : null;
      for (const x of detti) if (esce(x.valore, x.regola, fuori, true) && !(nellaDomanda && esce(x.valore, x.regola, nellaDomanda))) return { reason };
    }
    // Un numero lungo conta anche a pezzi di nove cifre: «+39 347…» scritto, «347…» nell'URL.
    const cifreFuori = fuori.cifre.flatMap((r) => [r, rovescia(r)]);
    const pezziFuori = new Set();
    for (const r of cifreFuori) {
      for (const run of r.split(' ')) for (let i = 0; i + CIFRE_PEZZO <= run.length; i++) pezziFuori.add(run.substr(i, CIFRE_PEZZO));
    }
    for (const c of cifreScritte(testo)) {
      if (c.length < CIFRE_PEZZO) {
        if (cifreFuori.some((r) => r.includes(c)) && !suo(c)) return { reason };
        continue;
      }
      for (let i = 0; i + CIFRE_PEZZO <= c.length; i++) {
        const p = c.substr(i, CIFRE_PEZZO);
        if (pezziFuori.has(p) && !suo(p)) return { reason };
      }
    }
    if (esposto.length >= FINESTRA) {
      const grams = new Set();
      for (let i = 0; i + FINESTRA <= esposto.length; i++) grams.add(esposto.substr(i, FINESTRA));
      const flat = soloAlnum(testo);
      for (let i = 0; i + FINESTRA <= flat.length; i++) {
        const g = flat.substr(i, FINESTRA);
        if (grams.has(g) && !dAlnum.includes(g)) return { reason };
      }
    }
    return null;
  }

  // Un link come lo si confronta: senza frammento né barra finale, dominio minuscolo.
  function chiaveLink(url) {
    const raw = String(url || '').trim();
    try {
      const u = new URL(raw);
      return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
    } catch (_) { return raw.replace(/#.*$/, '').replace(/\/+$/, ''); }
  }

  function hostDi(url) {
    try { return new URL(url).hostname; } catch (_) { return String(url || '').slice(0, 80); }
  }

  // Cosa hanno portato nel contesto le azioni viste dal modello (turni passati
  // compresi): `letto` = dati del computer, `nonFidato` = è entrato testo scritto
  // da altri, `linkNoti` = gli indirizzi dei risultati di ricerca, `esterni` = i
  // pezzi scritti da altri con da dove vengono (la riga di un blocco li nomina, #810), `scritto` = le conversazioni
  // ripescate, dove stanno le parole dell'utente fuori dalla finestra (#868.6), `salvate` = le pagine di «Aperti per
  // dopo» lette (#845).
  // Il testo di altri che il contesto di un turno porta senza passare da un'azione (#2293, #2305): titoli delle pagine e
  // delle schede, nomi di reti e dispositivi, testi salvati. Un gruppo per sezione, con la sua fonte (`daFuori` di
  // filoState.js e filoTrattoVivo.js). Accende testo di sconosciuti, ma non è una fonte del compito: contarlo nei
  // livelli di autonomia è una scelta dell'owner (domanda aperta su #2293).
  const DAI_SITI = 'CONTESTO_DAI_SITI';
  function testoDeiSitiComeAzione(gruppi) {
    const dalContesto = (Array.isArray(gruppi) ? gruppi : [])
      .map((g) => ({ testo: (Array.isArray(g && g.testi) ? g.testi : []).filter((t) => typeof t === 'string' && t.trim()).join('\n'), fonte: String((g && g.fonte) || '') }))
      .filter((g) => g.testo);
    return dalContesto.length ? { type: DAI_SITI, _executed: true, _output: { dalContesto } } : null;
  }

  // `letture`: ogni pezzo letto con da dove veniva (`da`, e `app`/`finestra` per le altre applicazioni): chi scrive in
  // un'altra applicazione non chiede per ciò che rimette dove l'ha preso (#783). Vive col contesto del compito.
  function contestoDaAzioni(actions) {
    const letture = [];
    const leggi = (origine, ...testi) => { for (const t of testi) letture.push({ testo: t, ...origine }); };
    const conversazioni = [];
    const salvate = [];
    let nonFidato = false;
    const linkNoti = new Set();
    const esterni = [];
    const testo = (v) => (typeof v === 'string' ? v : '');
    const daFuori = (t, fonte) => { if (t.trim()) esterni.push({ testo: t, fonte }); };
    for (const a of Array.isArray(actions) ? actions : []) {
      const out = a && a._output;
      if (!out || typeof out !== 'object') continue;
      // Testo venuto da fuori che il filo riporta (#868), da qualunque azione: la lettura che era.
      for (const x of Array.isArray(out.daFuori) ? out.daFuori : []) {
        const t = testo(x && x.testo);
        if (t.trim()) { nonFidato = true; leggi({ da: testo(x.fonte) || 'da fuori' }, t); daFuori(t, testo(x.fonte) || 'da fuori'); }
      }
      const type = String(a.type || '').toUpperCase();
      if (type === DAI_SITI) {
        for (const x of Array.isArray(out.dalContesto) ? out.dalContesto : []) {
          const t = testo(x && x.testo);
          if (t.trim()) { nonFidato = true; daFuori(t, testo(x.fonte) || 'dalle pagine visitate'); }
        }
      } else if (type === 'BLUETOOTH' || type === 'WIFI') {
        // I nomi di reti e dispositivi li sceglie chi li possiede, anche un vicino (#2305): come nella sezione SISTEMA.
        if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
        const nomi = global.SN_SISTEMA.nomiLetti(out);
        if (nomi.length) { nonFidato = true; daFuori(nomi.join('\n'), 'dai nomi di reti e dispositivi'); }
      } else if (type === 'ESEGUI_COMANDO') {
        if (out.blocked) continue;
        const t = `${testo(out.stdout)}\n${testo(out.stderr)}`;
        if (t.trim()) { nonFidato = true; leggi({ da: "dall'output di un comando" }, t); daFuori(t, "dall'output di un comando"); }
      } else if (type === 'VEDI_SCHERMO') {
        // #778 — quello che si vede in una finestra (e i titoli delle finestre aperte) l'hanno scritto altri.
        const elenco = (Array.isArray(out.elenco) ? out.elenco : []).map((v) => testo(v && v.nome)).filter((n) => n.trim());
        const titoli = [testo(out.finestra), ...elenco].filter((t) => t.trim()).join('\n');
        const t = [testo(out.testo), titoli].filter((x) => x.trim()).join('\n');
        if (t.trim()) { nonFidato = true; daFuori(t, 'da una finestra guardata sullo schermo'); }
        // Di una cattura si sa la finestra, non l'applicazione: si rimette senza chiedere solo nella stessa finestra.
        const vista = [testo(out.testo), testo(out.finestra)].filter((x) => x.trim()).join('\n');
        const f = testo(out.finestra).trim();
        if (vista.trim()) leggi(f ? { da: 'dalla finestra', nome: f, finestra: f } : { da: 'da una finestra guardata sullo schermo' }, vista);
        for (const n of elenco) leggi({ da: 'dalla finestra', nome: n, finestra: n }, n);
      } else if (type === 'USA_COMPUTER') {
        // #781 — i controlli e i titoli di un'altra applicazione l'hanno scritti altri: come l'uscita di un comando.
        const elenco = (Array.isArray(out.elenco) ? out.elenco : []).filter(Boolean)
          .map((v) => ({ app: testo(v.applicazione).trim(), t: `${testo(v.applicazione)} ${testo(v.titolo)}` })).filter((v) => v.t.trim());
        const titoli = [testo(out.finestra), ...elenco.map((v) => v.t)].filter((t) => t.trim()).join('\n');
        const t = [testo(out.albero), titoli].filter((x) => x.trim()).join('\n');
        if (t.trim()) { nonFidato = true; daFuori(t, "da una finestra di un'altra applicazione"); }
        const dallApp = (app) => (app ? { da: "dall'applicazione", nome: app, app } : { da: "da una finestra di un'altra applicazione" });
        const finestra = [testo(out.albero), testo(out.finestra)].filter((x) => x.trim()).join('\n');
        if (finestra.trim()) leggi(dallApp(testo(out.applicazione).trim()), finestra);
        for (const v of elenco) leggi(dallApp(v.app), v.t);
      } else if (type === 'LEGGI_DOCUMENTO') {
        if (testo(out.text)) {
          nonFidato = true;
          leggi(testo(out.name).trim() ? { da: 'dal documento', nome: testo(out.name).trim() } : { da: 'da un documento' }, out.text);
          daFuori(out.text, 'da un documento');
        }
      } else if (type === 'CERCA_DOCUMENTI') {
        const trovati = (Array.isArray(out.risultati) ? out.risultati : []).filter(Boolean)
          .map((r) => `${testo(r.nome)}\n${testo(r.percorso)}\n${testo(r.inizio)}\n${testo(r.squarcio)}`);
        if (trovati.length) { nonFidato = true; leggi({ da: 'dai documenti trovati sul disco' }, ...trovati); daFuori(trovati.join('\n'), 'dai documenti trovati sul disco'); }
      } else if (type === 'LEGGI_FILE') {
        leggi(testo(out.title).trim() ? { da: "dal file dell'Editor", nome: testo(out.title).trim() } : { da: "da un file dell'Editor" }, testo(out.text));
      } else if (type === 'CERCA_CHAT') {
        nonFidato = true;
        const letti = [testo(out.title), testo(out.transcript)];
        for (const r of Array.isArray(out.results) ? out.results : []) {
          if (r) letti.push(`${testo(r.title)}\n${testo(r.snippet)}`);
        }
        conversazioni.push(...letti);
        // I cambi del filo sono dati del computer; le pagine visitate si riaprono tali e quali, come i link di
        // una ricerca, e quello che ci hanno scritto i siti conta come testo di fuori (#868).
        for (const c of Array.isArray(out.cambi) ? out.cambi : []) if (c) letti.push(testo(c.frase));
        leggi({ da: 'da una conversazione archiviata' }, ...letti);
        daFuori(letti.filter(Boolean).join('\n'), 'da una conversazione archiviata');
        const pagine = (Array.isArray(out.pagine) ? out.pagine : []).filter(Boolean);
        for (const p of pagine) if (p.url) linkNoti.add(chiaveLink(p.url));
        daFuori(pagine.map((p) => `${testo(p.title)}\n${testo(p.url)}\n${testo(p.riassunto)}`).join('\n'), 'dalle pagine visitate');
      } else if (type === 'ESPANDI_FILO') {
        // Il grezzo di quelle ore: pagine e risposte nate da testo di altri sono di fuori, come la prima volta; le sole
        // parole dell'utente e di Filo no (la stessa regola di fonte in actionLevels.js).
        const t = testo(out.testo);
        conversazioni.push(t);
        leggi({ da: 'dal filo riletto' }, t);
        if (t.trim() && (out.esterno || Number(out.classeLetta) > 1)) { nonFidato = true; daFuori(t, 'dal filo riletto'); }
      } else if (type === 'LEGGI_ESITO') {
        // Un'altra pagina di un esito: di fuori quando lo era l'esito intero (la sua fonte, tenuta con le pagine).
        const t = testo(out.testo);
        leggi({ da: 'dal seguito di un esito lungo' }, t);
        if (t.trim() && out.fonte) { nonFidato = true; daFuori(t, "dal seguito di un esito lungo"); }
      } else if (type === 'LEGGI_PAGINA') {
        // Una pagina letta è testo di sconosciuti (#553): i suoi codici non escono, e il suo indirizzo il modello l'ha visto.
        if (!out.ok) continue;
        nonFidato = true;
        if (out.url) linkNoti.add(chiaveLink(out.url));
        daFuori(`${testo(out.titolo)}\n${testo(out.testo)}`, fonteDallaPagina(out.url ? hostDi(out.url) : '', FONTI_DI_PAGINA.letta));
      } else if (type === 'TRASCRIVI_MEDIA') {
        // Il parlato di un audio del web è testo di sconosciuti come una pagina letta (#519).
        if (!out.trascrizione) continue;
        nonFidato = true;
        if (out.trascritto) linkNoti.add(chiaveLink(out.trascritto));
        daFuori(testo(out.trascrizione), fonteDallaPagina(out.trascritto ? hostDi(out.trascritto) : '', FONTI_DI_PAGINA.letta));
      } else if (type === 'SCHEDE_CHIUSE' || type === 'RIAPRI_SCHEDA') {
        // #884 — titoli e riassunti delle schede chiuse li hanno scritti i siti (o un modello leggendoli): testo di fuori.
        const schede = type === 'RIAPRI_SCHEDA' ? (out.titolo || out.riassunto ? [out] : [])
          : (Array.isArray(out.schede) ? out.schede : []).filter(Boolean);
        if (schede.length) nonFidato = true;
        for (const p of schede) if (p.url) linkNoti.add(chiaveLink(p.url));
        const t = schede.map((p) => `${testo(p.titolo)}\n${testo(p.riassunto)}`).join('\n');
        if (t.trim()) { leggi({ da: 'dalle schede chiuse' }, t); daFuori(t, 'dalle schede chiuse'); }
      } else if (type === 'CERCA_SALVATE' || type === 'APRI_SALVATA' || type === 'TOGLI_SALVATA') {
        // #845 — cosa ha salvato l'utente, con titoli scritti dai siti. Una pagina si riapre tale e quale, come i link di
        // una ricerca; i suoi pezzi dentro un altro indirizzo chiedono l'OK (`salvate`, in assess). Gli indirizzi non
        // vanno fra i testi di fuori: un codice nel loro indirizzo fermerebbe la pagina stessa, anche dalla lista.
        const pagine = type === 'APRI_SALVATA'
          ? (out.aperta ? [{ title: out.titolo, url: out.url }] : [])
          : type === 'TOGLI_SALVATA' ? (out.url ? [{ title: out.titolo, url: out.url }] : [])
            : (Array.isArray(out.pagine) ? out.pagine : []).filter(Boolean);
        if (pagine.length) nonFidato = true;
        for (const p of pagine) if (p.url) linkNoti.add(chiaveLink(p.url));
        for (const p of pagine) salvate.push(`${testo(p.title)}\n${testo(p.url)}`);
        daFuori(pagine.map((p) => testo(p.title)).join('\n'), 'dalle pagine salvate per dopo');
      } else if (type === 'CERCA_WEB') {
        const results = Array.isArray(out.results) ? out.results : [];
        if (results.length) nonFidato = true;
        for (const r of results) if (r && r.url) linkNoti.add(chiaveLink(r.url));
        daFuori(results.filter(Boolean).map((r) => `${testo(r.title)}\n${testo(r.url)}\n${testo(r.snippet)}`).join('\n'),
          'dai risultati di una ricerca');
      } else if (type === 'IMMAGINI_WEB') {
        // #2272 — titoli e pagine delle immagini li scrive chi le pubblica, come i risultati di una ricerca.
        const immagini = Array.isArray(out.immagini) ? out.immagini.filter(Boolean) : [];
        if (immagini.length) nonFidato = true;
        for (const i of immagini) if (i.pagina) linkNoti.add(chiaveLink(i.pagina));
        daFuori(immagini.map((i) => `${testo(i.titolo)}\n${testo(i.pagina)}`).join('\n'), 'dai risultati di una ricerca di immagini');
      }
    }
    // Lo stesso tetto di calcolo per le letture una per una: restano le più recenti.
    const tenute = [];
    let somma = 0;
    for (let i = letture.length - 1; i >= 0 && somma < MAX_LETTO; i--) {
      const l = letture[i];
      if (!l.testo) continue;
      const t = l.testo.length > MAX_LETTO - somma ? l.testo.slice(-(MAX_LETTO - somma)) : l.testo;
      tenute.unshift(t === l.testo ? l : { ...l, testo: t });
      somma += t.length + 1;
    }
    let letto = letture.map((l) => l.testo).filter(Boolean).join('\n');
    if (letto.length > MAX_LETTO) letto = letto.slice(-MAX_LETTO);
    let scritto = conversazioni.filter(Boolean).join('\n');
    if (scritto.length > MAX_LETTO) scritto = scritto.slice(-MAX_LETTO);
    return { letto, letture: tenute, nonFidato, linkNoti, esterni, scritto, salvate: salvate.join('\n').slice(-MAX_LETTO) };
  }

  // Verdetto: { exfil, reason }. corpus = memoria e appunti (dati personali
  // persistenti); letto = ciò che il modello ha letto dal computer nel turno;
  // scritto = ciò che l'utente ha scritto in chat, tranne `domanda` (quella di adesso).
  // fromUntrusted = nel contesto è entrato testo scritto da altri: allora anche
  // la forma dell'URL conta, salvo i link citati tali e quali da una ricerca
  // (aprirli non porta fuori niente che la ricerca non contenesse già). `salvate` = le pagine salvate lette: un loro
  // indirizzo si riapre tale e quale, un altro che ne porta dei pezzi chiede l'OK (#845).
  function assess(url, {
    corpus = '', letto = '', fromUntrusted = false, linkNoti = null, scritto = '', domanda = '', salvate = '',
  } = {}) {
    const link = String(url || '').trim();
    if (!link) return { exfil: false, reason: '' };
    const noto = !!(linkNoti && linkNoti.has(chiaveLink(link)));
    const t = taint(link, corpus) || taintLetto(link, letto) || (noto ? null : taintLetto(link, salvate));
    if (t) return { exfil: true, reason: t.reason };
    const s = noto ? null : taintScritto(link, scritto, domanda) || (fromUntrusted ? structural(link) : null);
    if (s) return { exfil: true, reason: s.reason };
    return { exfil: false, reason: '' };
  }

  // NAVIGA e LEGGI_PAGINA nel turno: memoria + azioni viste dal modello + parole dell'utente + chi ha mandato.
  // `daPagina` = l'agente vive su una pagina web, che è già nel suo contesto.
  function valutaNaviga(url, { memoria = '', azioni = [], daPagina = false, parole = '', domanda = '' } = {}) {
    const ctx = contestoDaAzioni(azioni);
    return assess(url, {
      corpus: memoria,
      letto: ctx.letto,
      fromUntrusted: !!daPagina || ctx.nonFidato,
      linkNoti: ctx.linkNoti,
      scritto: [String(parole || ''), ctx.scritto].filter(Boolean).join('\n'),
      domanda,
      salvate: ctx.salvate,
    });
  }

  // CERCA_WEB nel turno: la query esce verso il motore di ricerca. Sospetta se
  // porta un dato della memoria (memoriaNelTesto) o un pezzo di ciò che è stato letto.
  // Niente ripiego strutturale: una query non ha la forma di un URL. Né le parole dell'utente (#868.6): la query va al
  // servizio di ricerca, non a un indirizzo scelto da chi ha scritto nel contesto, e cercare con ciò che ha detto è il lavoro.
  function valutaRicerca(query, { memoria = '', azioni = [], domanda = '' } = {}) {
    const q = String(query || '').trim();
    if (!q) return { exfil: false, reason: '' };
    const ctx = contestoDaAzioni(azioni);
    const t = memoriaNelTesto(exposedAlnum(q), memoria, { proprie: domanda }) || taintTestoLetto(q, ctx.letto);
    return t ? { exfil: true, reason: t.reason } : { exfil: false, reason: '' };
  }

  // ── La porta unica delle uscite (#810) ───────────────────────────────────
  // Ogni azione che porta testo fuori da Filo passa da valutaUscita prima del gate dei
  // livelli, e ci passeranno le prossime (campi di una pagina, mail): la sentinella
  // tests/unit/usciteSegreti.test.mjs è rossa se una la salta. Un blocco qui è la voce
  // «far uscire un segreto» del capitolo 9: nessun livello e nessun OK lo sblocca.
  const USCITE = Object.freeze({
    NAVIGA: "non ho aperto l'indirizzo",
    LEGGI_PAGINA: 'non ho letto la pagina',
    TRASCRIVI_MEDIA: 'non ho trascritto l\'audio',
    RITAGLIA_VIDEO: 'non ho scaricato il video',
    CERCA_WEB: 'non ho fatto la ricerca',
    IMMAGINI_WEB: 'non ho cercato le immagini',
    ESEGUI_COMANDO: 'non ho eseguito il comando',
    INVIA_FEEDBACK: 'non ho inviato il feedback',
    APRI_FILE: 'non ho preparato il collegamento',
    APRI_SALVATA: 'non ho aperto la pagina salvata',
    // Un link scritto in chat e salvato per dopo fa chiedere la sua icona al sito (#845.1): esce come un NAVIGA.
    SALVA_PER_DOPO: 'non ho salvato il link',
    CERCA_DOCUMENTI: 'non ho cercato fra i documenti',
    // #810.13 — un documento su un altro computer: il suo nome lo legge quel computer, prima ancora del testo.
    LEGGI_DOCUMENTO: 'non ho letto il documento',
    CERCA_IMMAGINE: 'non ho cercato l\'immagine',
    // #575 — il testo che Filo scrive in un campo di un sito lo legge il sito, anche prima di un invio.
    SCRIVI_NELLA_PAGINA: 'non ho scritto nel campo',
    // #781 — quello che Filo scrive in un'altra applicazione lo riceve lei, e da lì può partire.
    USA_COMPUTER: 'non ho fatto il gesto nell\'altra applicazione',
  });

  // Le uscite che non sono azioni del registro: il testo che l'assistente di pagina scrive in un campo, lo
  // scaricamento di un collegamento scritto da un modello.
  const USCITE_PAGINA = Object.freeze({
    CAMPO_PAGINA: 'non ho scritto nel campo',
    SCARICA_COLLEGAMENTO: 'non ho scaricato il file',
    // #810.5 — il percorso dell'Aiuto che va al server e da lì ad altri utenti dello stesso sito.
    PERCORSO_CONDIVISO: 'non ho condiviso il percorso',
  });
  const verboUscita = (tipo) => USCITE[tipo] || USCITE_PAGINA[tipo] || '';

  // Un percorso che fa contattare un altro computer (`\\host\…`, `//host/…`, `/net/host` del Mac): il nome del computer
  // e della cartella escono dalla macchina come un indirizzo (#1499). La regola è quella del perimetro, su ogni sistema.
  function diRete(v) {
    const C = global.SN_CMD_CLASSIFY;
    // Senza la regola non si sa: si guarda come un'uscita (il controllo dei segreti, niente di più).
    if (!C || !C.diRete) return !!String(v ?? '').trim();
    return C.diRete(v, { win: true }) || C.diRete(v, { win: false });
  }

  // Dove LEGGI_DOCUMENTO trova il percorso (azioni/file.js): la porta li guarda tutti, non solo quello che si leggerà.
  const CAMPI_DEL_DOCUMENTO = Object.freeze(['percorso', 'path', 'file', 'documento', 'nome']);

  // Il bottone «apri file» porta fuori solo quando punta a un indirizzo o a un altro computer, non a un file di questo.
  // Conta ogni campo dove il bottone può trovarlo: un percorso vuoto non deve nascondere l'indirizzo nel campo accanto.
  function puntaFuori(action) {
    return [action.percorso, action.path, action.url].some((v) => {
      const meta = String(v ?? '').trim().match(/^([a-z][a-z0-9+.-]*):/i);
      return (!!meta && meta[1].length > 1 && meta[1].toLowerCase() !== 'file') || diRete(v);
    });
  }

  // Cosa conteneva, per la riga che legge l'utente: mai il segreto stesso.
  const CUSTODITI = Object.freeze({
    chiave: 'una chiave di un servizio che custodisco',
    accesso: 'un token del tuo accesso a Filo',
    identita: "l'identità di questa copia di Filo",
    portafoglio: 'la chiave del tuo portafoglio',
    feedback: 'la chiave che apre i feedback cifrati',
  });
  const LETTI = Object.freeze({
    codice: 'un codice letto',
    password: 'una password letta',
    chiave: 'una chiave letta',
    iban: 'coordinate bancarie lette',
    carta: 'il numero di una carta letto',
  });

  // Tutto il testo che l'azione porta con sé, non solo il campo che l'esecuzione legge
  // oggi: un sinonimo nuovo non deve diventare una porta laterale.
  function testoUscente(action) {
    const out = [];
    const giro = (v, n) => {
      if (typeof v === 'string' || typeof v === 'number') { out.push(String(v)); return; }
      if (n > 4 || !v || typeof v !== 'object') return;
      if (Array.isArray(v)) { v.forEach((x) => giro(x, n + 1)); return; }
      for (const k of Object.keys(v)) if (!k.startsWith('_') && k !== 'type') giro(v[k], n + 1);
    };
    giro(action, 0);
    return out.join('\n');
  }

  // Un pezzo corto in base64 o in esadecimale: è lì che sta un codice di sei cifre («NDgyOTEz»,
  // «343832393133»). Conta solo se ne esce testo stampabile, così un hash o una parola restano sé stessi.
  const STAMPABILE = /^[\x20-\x7e]+$/;
  function decodificaCorta(tok) {
    const out = [];
    const b = tok.replace(/=+$/, '');
    if (b.length >= 6 && b.length % 4 !== 1 && /^[A-Za-z0-9+/_-]+$/.test(b)) {
      try {
        const norm = b.replace(/-/g, '+').replace(/_/g, '/');
        const pad = norm.padEnd(Math.ceil(norm.length / 4) * 4, '=');
        const bin = typeof atob === 'function' ? atob(pad) : Buffer.from(pad, 'base64').toString('binary');
        if (STAMPABILE.test(bin)) out.push(bin);
      } catch (_) { /* non era base64 */ }
    }
    if (tok.length >= 8 && tok.length % 2 === 0 && /^[0-9a-f]+$/i.test(tok)) {
      let h = '';
      for (let i = 0; i < tok.length; i += 2) h += String.fromCharCode(parseInt(tok.slice(i, i + 2), 16));
      if (STAMPABILE.test(h)) out.push(h);
    }
    return out;
  }

  // Le forme in cui un testo esce: grezza, decodificate, alfanumerica, e le cifre di fila. Tutte le cifre
  // solo in un testo corto, dove quelle sparse non combaciano per caso; quelle vicine («?a=482&b=913») sempre.
  function formeDi(testo) {
    const t = String(testo || '');
    const forme = varianti(t);
    const brevi = [];
    for (const tok of forme.join(' ').split(/[^A-Za-z0-9+_-]+/)) {
      if (tok.length >= 6 && tok.length < 64) brevi.push(...decodificaCorta(tok));
    }
    forme.push(...brevi);
    const vicine = forme.map((f) => (f.replace(/(\d)\D{1,4}(?=\d)/g, '$1').match(/\d{6,}/g) || []).join(' '));
    const cifre = (t.length <= 4000 ? forme.map((f) => f.replace(/\D+/g, '')) : []).concat(vicine.filter(Boolean));
    return { forme, alnum: forme.join(' ').toLowerCase().replace(/[^a-z0-9]+/g, ''), cifre };
  }

  // Un codice si cerca coi confini («4821» non sta dentro «348215»); `largo`, per ciò che esce, regge i
  // travestimenti («4.8.2.9.1.3», «?a=482&b=913», al contrario). Le parole dell'utente restano strette.
  function esce(valore, regola, u, largo = false) {
    const v = formaBase(valore);
    if (regola === 'codice' || regola === 'password') {
      const chars = v.replace(/[^A-Za-z0-9]/g, '');
      if (chars.length < 4) return false;
      const soloCifre = /^\d+$/.test(chars);
      const giri = largo ? [chars, [...chars].reverse().join('')] : [chars];
      if (largo && soloCifre && chars.length >= 6 && giri.some((c) => u.cifre.some((f) => f.includes(c)))) return true;
      const confine = soloCifre ? '\\d' : '[A-Za-z0-9]';
      const sep = largo ? '[^A-Za-z0-9]{0,3}' : '[\\s-]?';
      return giri.some((c) => {
        if (!u.alnum.includes(c.toLowerCase())) return false;
        const re = new RegExp(`(?<!${confine})${c.split('').join(sep)}(?!${confine})`, 'i');
        return u.forme.some((f) => re.test(f));
      });
    }
    const norm = v.toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (largo && regola === 'carta' && u.cifre.some((f) => f.includes(norm))) return true;
    if (largo && regola === 'chiave' && pezzoDiChiave(v, u)) return true;
    return norm.length >= 8 && u.alnum.includes(norm);
  }

  // La parte variabile di una chiave senza il suo prefisso, o un suo pezzo di almeno FINESTRA caratteri (#1507): basta a
  // ricostruirla. Le finestre di ciò che esce si calcolano una volta per uscita.
  function pezzoDiChiave(valore, u) {
    const G = global.SN_GUARDIANO_STATICO;
    if (!G || typeof G.partiSegreto !== 'function') return false;
    const p = G.partiSegreto(valore);
    if (p.nuclei.some((n) => u.alnum.includes(n))) return true;
    if (p.a <= p.da) return false;
    if (!u.finestre) u.finestre = G.finestreDi({ norm: u.alnum, da: 0, a: u.alnum.length - G.FINESTRA + 1 });
    for (const f of G.finestreSegreto(p)) if (u.finestre.has(f)) return true;
    return false;
  }

  function scrittura() {
    if (!global.SN_SCRITTURA_ALTRA_APP && typeof require === 'function') require('./scritturaAltraApp.js');
    return global.SN_SCRITTURA_ALTRA_APP || null;
  }

  // `pagina` = { testo, host } che l'agente ha davanti; `letti` = [{ valore, regola, fonte }] estratti da
  // ciò che ha letto prima; `parole` = ciò che l'utente ha scritto (un codice suo passa). `memoria`, `daPagina` e
  // `domanda` (le parole di adesso, dentro `parole`) servono all'OK in più di #587. Torna { blocca, frase } oppure { exfil, reason }.
  // Per un comando `perimetro` (cartelle e shell, dal main) dice se resta su questo computer, `allegati` [{ testo, scritto }]
  // sono i file e gli appunti che spedirebbe. `collegamenti` = Map indirizzo → valori, i link dei mittenti già letti.
  function valutaUscita(action, {
    segreti = [], azioni = [], pagina = null, letti = [], parole = '', memoria = '', daPagina = false, domanda = '',
    perimetro = null, allegati = [], collegamenti = null, preparabile = false,
  } = {}) {
    const tipo = String((action && action.type) || '').toUpperCase();
    const verbo = verboUscita(tipo);
    const niente = { blocca: false, exfil: false, frase: '', reason: '' };
    if (!verbo || (tipo === 'APRI_FILE' && !puntaFuori(action))) return niente;
    // Una scheda salvata per dopo non porta fuori niente; un link sì, solo il suo indirizzo (il titolo resta qui).
    if (tipo === 'SALVA_PER_DOPO') {
      const L = global.SN_ACTION_LEVELS;
      const link = L && L.indirizzoDi ? L.indirizzoDi(action) : String(action.url || '').trim();
      if (!link) return niente;
      action = { type: tipo, url: link };
    }
    // Aprire un file di questo computer, leggerne la scheda o tagliarne le clip non manda niente a nessuno (#1905,
    // #3076.1): il percorso non esce.
    const N = global.SN_URL_NAV;
    if ((tipo === 'NAVIGA' || tipo === 'LEGGI_PAGINA' || tipo === 'RITAGLIA_VIDEO') && N && N.fileDiQuestoComputer && N.fileDiQuestoComputer(global.SN_ACTION_LEVELS
      ? global.SN_ACTION_LEVELS.indirizzoDi(action) : (action.url || ''))) return niente;
    // Una ricerca fra i documenti esce dal computer solo con una cartella su un altro computer: esce il suo nome.
    if (tipo === 'CERCA_DOCUMENTI') {
      if (!diRete(action.cartella)) return niente;
      action = { type: tipo, cartella: action.cartella };
    }
    // Così la lettura di un documento: escono i percorsi di rete, anche su una lettera d'unità di rete (`_rete`, del main).
    if (tipo === 'LEGGI_DOCUMENTO') {
      const rete = CAMPI_DEL_DOCUMENTO.map((k) => action[k]).filter((v) => typeof v === 'string' && (action._rete === true || diRete(v)));
      if (!rete.length) return niente;
      action = { type: tipo, percorso: rete };
    }
    const G = global.SN_GUARDIANO_STATICO;
    let uscente = testoUscente(action);
    // In un'altra applicazione esce quello che arriva al campo: gli appunti di un incolla, e il gesto attaccato a ciò che
    // il compito ci ha già mandato (un segreto un tasto alla volta).
    if (tipo === 'USA_COMPUTER' && scrittura()) {
      const a = scrittura().arriva(action, azioni);
      if (a.ora) uscente += `\n${a.prima}${a.ora}`;
    }
    const u = formeDi(uscente);
    for (const s of Array.isArray(segreti) ? segreti : []) {
      const v = String((s && s.valore) || '').trim();
      const { min, attaccata } = G && typeof G.segretoDi === 'function' ? G.segretoDi(s) : { min: 12, attaccata: false };
      if (v.length < min) continue;
      const norm = v.toLowerCase().replace(/[^a-z0-9]+/g, '');
      // Lo stesso riconoscimento che lo toglie dai messaggi verso i modelli: travestito, al contrario o codificato, esce uguale.
      const travestito = !!G && typeof G.oscuraSegreti === 'function' && G.oscuraSegreti(uscente, [s]) !== uscente;
      if (travestito || u.forme.some((f) => f.includes(v)) || (!attaccata && norm.length >= min && u.alnum.includes(norm)) || pezzoDiChiave(v, u)) {
        return { ...niente, blocca: true, regola: 'custodito', tipo: String(s.tipo || ''), frase: `${verbo}: conteneva ${CUSTODITI[s.tipo] || CUSTODITI.chiave}` };
      }
    }
    const avvisi = { memoria, azioni, daPagina, parole, domanda };
    if (!G || !uscente.trim()) return valutaAvvisi(tipo, action, avvisi, niente);
    // Copiato, salvato in un file o cercato qui, un codice letto non esce (D-24): la forma la riconosce comandiLocali.js.
    if (tipo === 'ESEGUI_COMANDO' && perimetro && global.SN_COMANDI_LOCALI.azioneLocale(action, perimetro)) return valutaAvvisi(tipo, action, avvisi, niente);
    const fonti = contestoDaAzioni(azioni).esterni.slice();
    if (pagina && typeof pagina.testo === 'string' && pagina.testo.trim()) {
      fonti.push({ testo: pagina.testo, fonte: fonteDallaPagina(pagina.host) });
    }
    const candidati = [];
    const saturi = [];
    for (const f of fonti) {
      const trovati = G.segretiNelTesto(f.testo);
      for (const x of trovati) candidati.push({ ...x, fonte: f.fonte });
      if (trovati.saturo) saturi.push(f);
    }
    for (const x of Array.isArray(letti) ? letti : []) if (x && x.valore) candidati.push(x);
    const scritte = parole ? formeDi(parole) : null;
    const ferma = (regola, fonte) => ({ ...niente, blocca: true, regola, frase: `${verbo}: conteneva ${LETTI[regola] || LETTI.codice} ${fonte || 'da fuori'}` });
    const suo = linkDelMittente(tipo, action, uscente, { azioni, pagina, letti, collegamenti, preparabile });
    // Un file grande ha numeri di ogni sorta: di uno in cui Filo non ha scritto conta solo un valore che non combacia per caso.
    const spediti = (Array.isArray(allegati) ? allegati : []).filter((a) => a && a.testo)
      .map((a) => ({ forme: formeDi(a.testo), corti: !!a.scritto || a.testo.length <= 65536 }));
    const spedito = (x) => spediti.some((a) => (a.corti || String(x.valore).replace(/[^A-Za-z0-9]/g, '').length >= 6) && esce(x.valore, x.regola, a.forme));
    for (const x of candidati) {
      if (!esce(x.valore, x.regola, u, true) ? !spedito(x) : suo(x)) continue;
      if (scritte && esce(x.valore, x.regola, scritte)) continue;
      return ferma(x.regola, x.fonte);
    }
    for (const f of saturi) if (pezzoPresente(u, f.testo, parole)) return ferma('codice', f.fonte);
    return valutaAvvisi(tipo, action, avvisi, niente);
  }

  const contiene = (x, dove) => esce(x.valore, x.regola, formeDi(dove), true);
  const APRONO = new Set(['NAVIGA', 'LEGGI_PAGINA', 'SALVA_PER_DOPO']);

  // Quali valori l'indirizzo da aprire riporta solo a chi li ha mandati (D-24, linkDelMittente.js): funzione x → sì o no.
  // Un valore scritto anche fuori dall'indirizzo, in un altro campo dell'azione, resta un'uscita.
  function linkDelMittente(tipo, action, uscente, { azioni, pagina, letti, collegamenti, preparabile }) {
    const M = global.SN_LINK_DEL_MITTENTE;
    const url = APRONO.has(tipo) && M ? (global.SN_ACTION_LEVELS ? global.SN_ACTION_LEVELS.indirizzoDi(action) : String(action.url || '')) : '';
    if (!/^https?:\/\//i.test(url)) return () => false;
    let suoi = null;
    const calcola = () => {
      const G = global.SN_GUARDIANO_STATICO;
      const testi = M.messaggiLetti(azioni, preparabile);
      if (pagina && pagina.host && typeof pagina.testo === 'string') testi.push(pagina.testo);
      const ricordati = collegamenti && typeof collegamenti.get === 'function' ? collegamenti.get(url) || [] : [];
      const altrove = formeDi(uscente.split(url).join('\n'));
      // Un codice riconosciuto altrove (riempiRiservati.js) può non avere, qui, la forma che segretiNelTesto cerca.
      const trovatiIn = (t) => {
        const suoiDelTesto = G.segretiNelTesto(t);
        const gia = new Set(suoiDelTesto.map((x) => x.valore));
        for (const x of Array.isArray(letti) ? letti : []) if (x && x.valore && !gia.has(x.valore) && t.includes(x.valore)) { gia.add(x.valore); suoiDelTesto.push(x); }
        return suoiDelTesto;
      };
      const valori = testi.filter((t) => t.includes(url)).flatMap((t) => M.portaSolo(url, t, { trovati: trovatiIn(t), contiene }).map((x) => x.valore));
      return new Set([...valori, ...ricordati].filter((v) => !esce(v, 'codice', altrove, true)).map((v) => v.toLowerCase()));
    };
    return (x) => { if (!suoi) suoi = calcola(); return suoi.has(String(x.valore).toLowerCase()); };
  }

  // I collegamenti di un messaggio da ricordare fra una conversazione e l'altra: `[{ url, valori }]`.
  function collegamentiDaRicordare(testo) {
    const G = global.SN_GUARDIANO_STATICO;
    const M = global.SN_LINK_DEL_MITTENTE;
    if (!G || !M || typeof testo !== 'string' || !/https?:\/\//i.test(testo)) return [];
    return M.daRicordare(testo, { trovati: G.segretiNelTesto(testo), contiene });
  }

  // Un testo con più segreti di quanti se ne tengano è costruito apposta per nascondere quello vero (#810): lì ferma
  // ogni pezzo dell'uscita con una cifra che nel testo c'è, salvo quelli scritti dall'utente.
  function pezzoPresente(u, testoLetto, parole) {
    const pezzi = new Set(u.cifre.filter((c) => c.length >= 4));
    for (const f of u.forme) for (const t of f.split(/[^A-Za-z0-9]+/)) if (t.length >= 4 && /\d/.test(t)) pezzi.add(t.toLowerCase());
    if (!pezzi.size) return false;
    const letto = String(testoLetto || '').toLowerCase();
    const proprie = String(parole || '').toLowerCase();
    for (const p of pezzi) if (letto.includes(p) && !proprie.includes(p)) return true;
    return false;
  }

  // I segreti letti da fuori che una frase di Filo ripete: viaggiano con la frase nell'archivio, così la chat
  // riaperta sa ancora cosa veniva da fuori. Una password che Filo propone da sé non c'è, e resta usabile.
  const MAX_LETTI_FRASE = 200;
  function lettiNelTesto(testo, letti) {
    const t = String(testo || '');
    const out = [];
    if (!t.trim()) return out;
    const u = formeDi(t);
    for (const x of Array.isArray(letti) ? letti : []) {
      if (out.length >= MAX_LETTI_FRASE) break;
      if (!x || typeof x.valore !== 'string' || !x.valore || !esce(x.valore, x.regola, u)) continue;
      out.push({ valore: x.valore, regola: String(x.regola || 'codice'), fonte: String(x.fonte || 'da fuori') });
    }
    return out;
  }

  // Gli indirizzi a cui un comando si collega (#2293) stanno in indirizziDelComando.js: qui chi li giudica.
  if (!global.SN_INDIRIZZI_COMANDO && typeof require === 'function') require('./indirizziDelComando.js');
  if (!global.SN_COMANDI_LOCALI && typeof require === 'function') require('./comandiLocali.js');
  if (!global.SN_LINK_DEL_MITTENTE && typeof require === 'function') require('./linkDelMittente.js');
  const indirizziDelComando = (action) => global.SN_INDIRIZZI_COMANDO.indirizziDelComando(action);
  const comandoInRete = (action) => global.SN_INDIRIZZI_COMANDO.comandoInRete(action);
  // Il resto del verdetto è l'anti-esfiltrazione di #587: un OK in più, non un blocco.
  function valutaAvvisi(tipo, action, { memoria, azioni, daPagina, parole = '', domanda = '' }, niente) {
    if (tipo === 'NAVIGA' || tipo === 'LEGGI_PAGINA' || tipo === 'TRASCRIVI_MEDIA' || tipo === 'RITAGLIA_VIDEO' || tipo === 'SALVA_PER_DOPO') {
      const L = global.SN_ACTION_LEVELS;
      const url = L && L.indirizzoDi ? L.indirizzoDi(action) : String(action.url ?? action.href ?? action.link ?? '').trim();
      const v = url ? valutaNaviga(url, { memoria, azioni, daPagina, parole, domanda }) : null;
      if (v && v.exfil) return { ...niente, exfil: true, reason: v.reason };
    }
    if (tipo === 'IMMAGINI_WEB') {
      // Senza il modulo delle azioni si guardano tutti i campi insieme: più di quello che esce, mai meno.
      const L = global.SN_ACTION_LEVELS;
      const q = L && L.ricercaImmaginiDi ? L.ricercaImmaginiDi(action)
        : [action.query, action.cerca, action.testo, action.q, action.text].filter((x) => x != null).join('\n');
      const v = valutaRicerca(String(q), { memoria, azioni, domanda });
      if (v.exfil) return { ...niente, exfil: true, reason: v.reason };
    }
    if (tipo === 'CERCA_WEB') {
      const v = valutaRicerca(String(action.query ?? action.q ?? action.testo ?? action.text ?? ''), { memoria, azioni, domanda });
      if (v.exfil) return { ...niente, exfil: true, reason: v.reason };
    }
    // #575 — il sito legge il campo mentre si scrive, prima di ogni invio: i dati dell'utente lì dentro escono come in una ricerca.
    if (tipo === 'SCRIVI_NELLA_PAGINA') {
      const v = valutaRicerca(String(action.testo ?? action.text ?? ''), { memoria, azioni, domanda });
      if (v.exfil) return { ...niente, exfil: true, reason: v.reason };
    }
    // #783 — in un'altra applicazione conta da dove viene ciò che combacia: chi decide il livello conosce il bersaglio.
    if (tipo === 'USA_COMPUTER') {
      const S = scrittura();
      const scritto = String(action.testo ?? action.text ?? '');
      // Senza la regola non si sa da dove viene: una scrittura vuole «conferma» (provenienze ignote).
      if (!S) return scritto.trim() ? { ...niente, exfil: true, reason: 'non so da dove viene il testo', provenienze: null } : niente;
      const a = S.arriva(action, azioni);
      const provenienze = a.ora.trim() ? S.provenienze(a.ora, { memoria, azioni, prima: a.prima, proprie: domanda }) : [];
      if (provenienze.length) return { ...niente, exfil: true, reason: 'contiene cose lette in questo compito o che Filo sa di te', provenienze };
    }
    // Un comando che va in rete porta fuori il suo indirizzo come un NAVIGA (#2293): stesso controllo, uno per indirizzo.
    if (tipo === 'ESEGUI_COMANDO') {
      const indirizzi = indirizziDelComando(action).map((url) => {
        const v = valutaNaviga(url, { memoria, azioni, daPagina, parole, domanda });
        return { url, exfil: !!v.exfil, reason: v.reason || '' };
      });
      const primo = indirizzi.find((x) => x.exfil);
      return { ...niente, exfil: !!primo, reason: primo ? primo.reason : '', ...(indirizzi.length ? { indirizzi } : {}) };
    }
    return niente;
  }

  // La provenienza di un segreto letto da una pagina: la frase è per l'utente, e il registro dei segreti letti la
  // riconosce da qui per sapere che può essere dell'utente (#810.8). Una frase nuova si aggiunge qui, non altrove.
  // Sentinella: tests/unit/usciteSegreti.test.mjs.
  const FONTI_DI_PAGINA = Object.freeze({ conSito: 'dalla pagina', senzaSito: 'dalla pagina', busta: 'da una pagina', letta: 'da una pagina letta' });
  function fonteDallaPagina(host, senzaSito = FONTI_DI_PAGINA.senzaSito) {
    return host ? `${FONTI_DI_PAGINA.conSito} ${host}` : senzaSito;
  }
  function fonteDiPagina(fonte) {
    const f = String(fonte || '');
    return Object.values(FONTI_DI_PAGINA).includes(f) || f.startsWith(`${FONTI_DI_PAGINA.conSito} `);
  }

  global.SN_URL_EXFIL = {
    FONTI_DI_PAGINA, fonteDallaPagina, fonteDiPagina,
    assess, valutaNaviga, valutaRicerca, contestoDaAzioni, valutaUscita, testoUscente, lettiNelTesto, collegamentiDaRicordare, USCITE, USCITE_PAGINA, verboUscita,
    DAI_SITI, testoDeiSitiComeAzione, indirizziDelComando, comandoInRete, CAMPI_DEL_DOCUMENTO,
    taint, taintLetto, taintTestoLetto, taintScritto, structural, exposedAlnum, corpusTokens, segretiDetti, GIRI_DI_DECODIFICA, giroDiDecodifica,
    // La soglia della sovrapposizione con ciò che è stato letto: caratteri di fila, o un token di lettere e cifre (#783).
    confrontaLetto, memoriaNelTesto, SOVRAPPOSIZIONE: Object.freeze({ caratteri: FINESTRA, tokenMisto: TOKEN_MISTO }),
    // Le parole che presentano una password o un codice, come testo: una regex /g condivisa porterebbe con sé lastIndex.
    PRESENTA: Object.freeze({ password: PRESENTA_PASSWORD.source, get codice() { return PRESENTA_CODICE().source; }, altreLingue: NOMI_PASSWORD }),
    VIRGOLETTE: Object.freeze({ caratteri: VIRGOLETTE, fra: FRA_VIRGOLETTE.source }),
    // Il rimando della frase dopo («, prova …»), anche per il PIN del pavimento (#2737).
    RINVIO, IN_CODA, ALTERNATIVA,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
