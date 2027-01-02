// #525 — archivio delle chat con Filo: la LOGICA PURA.
//
// Prima di questo modulo una chat con Filo viveva solo nella pagina aperta:
// tornando alla home spariva. Restava il registro interno con i primi 200
// caratteri di ogni messaggio, che serve all'agente delle lezioni e non
// all'utente. Una discussione di ieri non si recuperava da nessuna parte.
//
// La regola che governa tutto il resto: **si salva sempre tutto, si classifica
// per decidere cosa mostrare**. La classificazione (`conversazione` da
// rileggere / `comando` di servizio) decide SOLO cosa si vede in
// filo://archive, mai cosa si conserva. Un errore di classificazione così
// costa un clic in più; nell'altro verso costerebbe una chat persa per sempre.
//
// Qui dentro: niente storage, niente rete, niente Electron — solo funzioni
// testabili con `npm run test:unit`. La persistenza sta in
// src/main/services/filoChats.js, la classificazione LLM in handlers.js.
//
// Pattern IIFE su globalThis (vedi CLAUDE.md → "Convenzione IIFE").

(function (global) {
  'use strict';

  // I due tipi. `null` significa «non ancora classificata»: si mostra fra le
  // conversazioni, perché nel dubbio si fa vedere.
  const KIND_TALK = 'conversazione';
  const KIND_COMMAND = 'comando';
  const KINDS = [KIND_TALK, KIND_COMMAND];

  // Quanto è lungo un titolo generato prima di essere accorciato. Sta largo:
  // un titolo è una riga in un elenco, e tagliarlo a 30 caratteri produce
  // «Discussione sulla coscienza e…» dove ci sarebbe stato tutto.
  const TITLE_MAX = 80;

  // Un messaggio come si legge fuori dalla bolla: senza i marcatori delle spiegazioni (SN_MARKDOWN, #2388).
  function leggibile(text) {
    if (!global.SN_MARKDOWN && typeof require === 'function') { try { require('./filoMarkdown.js'); } catch (_) {} }
    const M = global.SN_MARKDOWN;
    return M && typeof M.senzaSpiegazioni === 'function' ? M.senzaSpiegazioni(text) : String(text == null ? '' : text);
  }

  // ── Titolo di ripiego ────────────────────────────────────────────────────
  // Quando il modello non c'è (nessuna chiave, limite di spesa raggiunto, rete
  // assente) la chat NON resta senza nome: prende il primo messaggio
  // dell'utente. Un titolo approssimativo si riconosce lo stesso; una riga
  // vuota in un elenco no.
  function fallbackTitle(messages) {
    const list = (Array.isArray(messages) ? messages : [])
      .filter((m) => m && String(m.text || '').trim());
    // Di norma il titolo di ripiego è la prima cosa che ha detto l'utente. Ma
    // una chat può non averne nemmeno una — l'utente ha scritto solo un comando
    // con lo slash, e a parlare è stato solo Filo: lì si prende la prima riga
    // che c'è. «Chat senza testo» su una chat piena di testo è una bugia in
    // elenco.
    const first = list.find((m) => m.role === 'user') || list[0];
    const raw = first ? leggibile(first.text) : '';
    const oneLine = raw.replace(/\s+/g, ' ').trim();
    if (!oneLine) return 'Chat senza testo';
    return clampTitle(oneLine);
  }

  // Accorcia un titolo senza spezzare una parola a metà quando può evitarlo, e
  // senza lasciare un surrogato solitario (un'emoji tagliata a metà diventa un
  // glifo rotto). Contiamo per punto di codice, non per unità UTF-16.
  function clampTitle(s) {
    const str = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    const units = Array.from(str);
    if (units.length <= TITLE_MAX) return str;
    const cut = units.slice(0, TITLE_MAX).join('');
    const lastSpace = cut.lastIndexOf(' ');
    // Tagliamo sull'ultimo spazio solo se non buttiamo via mezzo titolo.
    const body = lastSpace > TITLE_MAX * 0.6 ? cut.slice(0, lastSpace) : cut;
    return `${body.trimEnd()}…`;
  }

  // ── Tipo ─────────────────────────────────────────────────────────────────
  // Normalizza quello che ha detto il modello. Tutto ciò che non è
  // riconoscibile come «comando» diventa «conversazione»: è il verso in cui
  // sbagliare costa un clic invece di una chat nascosta.
  function normalizeKind(value) {
    const v = String(value == null ? '' : value).trim().toLowerCase();
    if (!v) return KIND_TALK;
    if (v.startsWith('comando') || v === 'command' || v === 'comandi') return KIND_COMMAND;
    return KIND_TALK;
  }

  // Legge la risposta del classificatore. Accetta il JSON puro, il JSON dentro
  // un blocco markdown (```json … ```) e la risposta a una parola: i modelli
  // economici fanno tutte e tre le cose, e una risposta che non si riesce a
  // leggere non deve costare il titolo.
  function parseTriage(raw, messages) {
    const text = String(raw == null ? '' : raw).trim();
    let obj = null;
    if (text) {
      const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
      const candidate = fenced ? fenced[1] : text;
      const start = candidate.indexOf('{');
      const end = candidate.lastIndexOf('}');
      if (start >= 0 && end > start) {
        try { obj = JSON.parse(candidate.slice(start, end + 1)); } catch (_) { obj = null; }
      }
    }
    const titleRaw = obj && (obj.titolo ?? obj.title ?? obj.nome);
    const kindRaw = obj && (obj.tipo ?? obj.kind ?? obj.categoria);
    const title = String(titleRaw == null ? '' : titleRaw).trim();
    return {
      title: title ? clampTitle(title) : fallbackTitle(messages),
      // Senza JSON leggibile può restare una parola sola in chiaro: vale come
      // risposta. Se non è nemmeno quella, resta «conversazione».
      kind: normalizeKind(kindRaw != null ? kindRaw : (obj ? '' : text)),
    };
  }

  // ── Trascrizione da mandare al classificatore ────────────────────────────
  // Testa e coda, mai un taglio muto in mezzo: una chat lunga si riconosce da
  // come comincia e da come finisce, e chi legge deve sapere che in mezzo
  // manca qualcosa (altrimenti «continua» sembra la fine della discussione).
  function transcriptForTriage(messages, maxChars) {
    const cap = Number(maxChars) > 0 ? Number(maxChars) : 4000;
    const lines = (Array.isArray(messages) ? messages : [])
      .filter((m) => m && String(m.text || '').trim())
      .map((m) => `${m.role === 'user' ? 'Utente' : 'Filo'}: ${String(m.text).replace(/\s+/g, ' ').trim()}`);
    const full = lines.join('\n');
    if (full.length <= cap) return full;
    const head = full.slice(0, Math.floor(cap * 0.6));
    const tail = full.slice(-Math.floor(cap * 0.4));
    return `${head}\n…(parte centrale della conversazione omessa)…\n${tail}`;
  }

  // La trascrizione per CERCA_CHAT con l'id: intera fino a `cap`, oltre testa e coda, e la parte omessa si legge
  // davvero, a pezzi, richiamando con `da` (#868: il contesto della chat promette di rileggere intero un messaggio tagliato).
  const PEZZO_RILETTURA = 30000;
  // Un messaggio come lo legge il modello in una conversazione riletta o ripescata, con com'è andata ogni azione di
  // Filo (#1685.3): anche una risposta fatta della sola proposta in attesa del sì (#1130.2). '' se non c'è niente.
  function rigaTrascritta(m) {
    if (!m) return '';
    const testo = String(m.text == null ? '' : m.text).replace(/\s+/g, ' ').trim();
    if (!global.SN_ESITO && typeof require === 'function') { try { require('./esitoAzione.js'); } catch (_) {} }
    const ES = global.SN_ESITO;
    const esiti = m.role !== 'user' && ES && Array.isArray(m.esiti) ? ES.perTrascrizione(ES.daRaccontare(m.esiti, false)) : '';
    if (!testo && !esiti) return '';
    return `${m.role === 'user' ? 'Utente' : 'Filo'}:${testo ? ` ${testo}` : ''}${esiti ? `\n${esiti}` : ''}`;
  }
  function transcriptForReading(messages, { da = null, cap = 8000, pezzo = PEZZO_RILETTURA } = {}) {
    const full = (Array.isArray(messages) ? messages : []).map(rigaTrascritta).filter(Boolean).join('\n');
    const n = full.length;
    const inizio = Number(da);
    if (da == null || da === '' || !Number.isFinite(inizio)) {
      if (n <= cap) return full;
      const a = Math.floor(cap * 0.6);
      const b = n - Math.floor(cap * 0.4);
      return `${full.slice(0, a)}\n…(parte centrale omessa: caratteri ${a}-${b} di ${n}; si legge richiamando filo(cerca) con questo id e da = ${a})…\n${full.slice(b)}`;
    }
    const a = Math.min(n, Math.max(0, Math.floor(inizio)));
    const b = Math.min(n, a + pezzo);
    const dopo = b < n ? `; il seguito con da = ${b}` : '; qui finisce la conversazione';
    return `…(caratteri ${a}-${b} di ${n}${dopo})…\n${full.slice(a, b)}`;
  }

  // ── Voce d'elenco ────────────────────────────────────────────────────────
  // Quello che la pagina Cronologia deve mostrare senza scaricarsi addosso
  // tutte le conversazioni: titolo, date, tipo, quanti messaggi, e un estratto
  // per far capire di cosa si parlava.
  function toIndexEntry(chat) {
    if (!chat || !chat.id) return null;
    const messages = Array.isArray(chat.messages) ? chat.messages : [];
    return {
      id: chat.id,
      title: chat.title || fallbackTitle(messages),
      kind: chat.kind || null,
      onboarding: !!chat.onboarding,
      startedAt: chat.startedAt || null,
      updatedAt: chat.updatedAt || chat.startedAt || null,
      closedAt: chat.closedAt || null,
      messageCount: messages.length,
      excerpt: excerptOf(messages, chat.title || fallbackTitle(messages)),
      // Una conversazione di un'altra app (#974): si riapre nel filo o nella sua app, non si continua dalla home.
      ...(chat.app ? { app: chat.app, dove: typeof chat.dove === 'string' ? chat.dove : '' } : {}),
    };
  }

  // L'anteprima che sta accanto al titolo, in elenco. Di norma è il primo
  // messaggio dell'utente: è quello che fa capire di cosa si parlava.
  //
  // Ma quando il titolo NON è stato generato — la chat è ancora in corso,
  // oppure un modello per i titoli non c'è — il titolo È quel primo messaggio,
  // e la riga finiva per dire due volte la stessa frase, una accanto
  // all'altra. In quel caso l'anteprima passa oltre e mostra il pezzo DOPO:
  // così la riga aggiunge qualcosa invece di ripetersi. Se dopo non c'è
  // niente, meglio niente che un'eco.
  function excerptOf(messages, title) {
    const list = (Array.isArray(messages) ? messages : [])
      .filter((m) => m && String(m.text || '').trim());
    const primoUtente = list.findIndex((m) => m.role === 'user');
    const da = primoUtente >= 0 ? primoUtente : 0;
    const candidati = list.slice(da);
    const base = String(title == null ? '' : title).replace(/…$/, '').trim();
    for (const m of candidati) {
      const oneLine = leggibile(m.text).replace(/\s+/g, ' ').trim();
      // «Già detto nel titolo» si riconosce dall'inizio, non dall'uguaglianza:
      // un titolo di ripiego è il messaggio accorciato, non il messaggio.
      if (base.length >= 8 && oneLine.startsWith(base)) continue;
      return oneLine.length > 180 ? `${oneLine.slice(0, 180)}…` : oneLine;
    }
    return '';
  }

  // Le chat che si VEDONO senza filtri: le conversazioni e quelle non ancora
  // classificate. I comandi ci sono sempre, ma stanno sotto il filtro.
  function isVisibleByDefault(chat) {
    return normalizeKindOrNull(chat && chat.kind) !== KIND_COMMAND;
  }

  function normalizeKindOrNull(value) {
    const v = String(value == null ? '' : value).trim().toLowerCase();
    if (!v) return null;
    return KINDS.includes(v) ? v : null;
  }

  // ── Ricerca per testo ────────────────────────────────────────────────────
  // Cerca in tutta la chat — titolo e testo di ogni messaggio — non solo nel
  // titolo: «riprendi la discussione sulla coscienza» deve trovare la chat
  // anche se quella parola sta a metà conversazione. Senza accenti e senza
  // maiuscole, perché chi cerca scrive «perche» e «PERCHÉ» indifferentemente.
  function senzaAccenti(s) {
    let out = String(s == null ? '' : s);
    try { out = out.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (_) {}
    return out;
  }
  function normalizeForSearch(s) {
    return senzaAccenti(String(s == null ? '' : s).toLowerCase());
  }

  // Le parole di una richiesta senza la punteggiatura ai bordi: «Lisbona?» cerca «lisbona» (#868.8). Quella dentro la
  // parola resta («node.js», «dell'albergo»), e così i segni che fanno il nome («c++», «c#»).
  const PUNTEGGIATURA_AI_BORDI = /^[.,;:!?¿¡…"'`“”‘’«»()[\]{}<>*_]+|[.,;:!?¿¡…"'`“”‘’«»()[\]{}<>*_]+$/g;
  function paroleDi(s) {
    return normalizeForSearch(s).split(/\s+/).map((w) => w.replace(PUNTEGGIATURA_AI_BORDI, '')).filter(Boolean);
  }

  function testoDellaChat(chat) {
    const messages = Array.isArray(chat && chat.messages) ? chat.messages : [];
    return [(chat && chat.title) || '', ...messages.map((m) => (m && m.text) || '')].join('\n');
  }
  function haystackOf(chat) {
    return normalizeForSearch(testoDellaChat(chat));
  }

  // Tutti i termini della query devono comparire (AND), in qualsiasi ordine:
  // «coscienza filosofia» trova la chat che parla di entrambe, non quella che
  // nomina solo la prima.
  function matches(chat, query) {
    const terms = paroleDi(query);
    if (!terms.length) return true;
    const hay = haystackOf(chat);
    return terms.every((t) => hay.includes(t));
  }

  function search(chats, query, opts) {
    const o = opts || {};
    const list = (Array.isArray(chats) ? chats : []).filter((c) => c && c.id);
    const kind = normalizeKindOrNull(o.kind);
    const filtered = list.filter((c) => {
      if (kind && normalizeKindOrNull(c.kind) !== kind) return false;
      if (o.onlyVisible && !isVisibleByDefault(c)) return false;
      return matches(c, query);
    });
    const limit = Number(o.limit) > 0 ? Number(o.limit) : 0;
    return limit ? filtered.slice(0, limit) : filtered;
  }

  // ── Quando pretendere tutte le parole significa non trovare niente ────────
  //
  // «Riprendi la discussione di ieri sulla coscienza» è il modo in cui il
  // feedback stesso descrive la richiesta, ed è la frase che arriva qui dentro
  // quando Filo cerca con le parole dell'utente. Pretendendo che compaiano
  // TUTTE, quella frase non trova la chat sulla coscienza: bastano «di ieri» o
  // «discussione» a farla sparire, e Filo risponde che quella discussione non
  // esiste. Vale anche per chi scrive una frase nel campo di ricerca di
  // Cronologia.
  //
  // Queste sono le parole che non distinguono una chat dall'altra: articoli,
  // preposizioni, i modi di dire «quella volta che ne abbiamo parlato». Non si
  // buttano mai a priori: si tolgono solo quando pretenderle tutte non ha
  // trovato niente, e chi chiama SA che la ricerca si è allargata (lo dice a
  // chi guarda, invece di far finta che la richiesta fosse quella).
  // Una parola corta che non è qui conta (Zen, SQL, IVA): l'elenco è l'unico filtro (#1295).
  const PAROLE_CHE_NON_DISTINGUONO = new Set([
    'di', 'a', 'da', 'in', 'con', 'su', 'per', 'tra', 'fra', 'il', 'lo', 'la', 'i', 'gli', 'le', 'li',
    'un', 'uno', 'una', 'del', 'dello', 'della', 'dei', 'degli', 'delle', 'al', 'allo', 'alla',
    'ai', 'agli', 'alle', 'dal', 'dallo', 'dalla', 'dai', 'dagli', 'dalle', 'nel', 'nello', 'nella',
    'nei', 'negli', 'nelle', 'sul', 'sulla', 'sullo', 'sui', 'sugli', 'sulle', 'col', 'coi',
    'dell', 'all', 'dall', 'nell', 'sull', 'quell', 'quest', 'po',
    'che', 'chi', 'cui', 'cosa', 'come', 'quando', 'dove', 'perche', 'non', 'piu', 'mi', 'ti', 'si',
    'ci', 'vi', 'ne', 'me', 'te', 'se', 'io', 'tu', 'lui', 'lei', 'noi', 'voi', 'loro',
    'e', 'ed', 'o', 'od', 'ma', 'pure', 'anche', 'poi', 'gia', 'qui', 'qua', 'ora', 'mai',
    'no', 'ok', 'eh', 'ah', 'oh', 'boh', 'ben', 'tal',
    'ho', 'hai', 'ha', 'abbiamo', 'avete', 'hanno', 'era', 'erano', 'ero', 'sono', 'sei', 'siamo',
    'sia', 'fu', 'fa', 'fai', 'fare', 'va', 'vai', 'so', 'sa', 'sai', 'sto', 'sta', 'stai', 'puo', 'do', 'dai',
    'ieri', 'oggi', 'altro', 'altra', 'volta', 'quella', 'quello', 'questa', 'questo', 'mio',
    'mia', 'tuo', 'tua', 'suo', 'sua', 'chat', 'discussione', 'discussioni', 'conversazione', 'conversazioni',
    'parlato', 'parlare', 'parlavamo', 'detto', 'dire', 'riprendi', 'riprendere', 'ricordi',
    'avevamo', 'avevo', 'avevi', 'scorsa', 'scorso', 'settimana',
    'the', 'of', 'and', 'or', 'to', 'on', 'at', 'by', 'for', 'is', 'my', 'an',
  ]);

  // Una parola vuota o una lettera sola scritta in maiuscolo è una sigla o un nome («sull'AI», «il linguaggio C», «la chat
  // su Ben», «il Po»): conta, nella sua forma, e vale solo intera e con la maiuscola, perché «ai» preposizione e «ben»
  // avverbio non sono loro (#1295.1). Il nome non vale a inizio frase, salvo quando è la richiesta intera («Ben»); niente
  // vale se ogni parola comincia in maiuscolo (il tasto bloccato, O Tutte Le Iniziali), dove la maiuscola non dice niente.
  function nomiDi(originale) {
    const s = senzaAccenti(originale);
    const nomi = new Map();
    const parole = [...s.matchAll(/[\p{L}\p{N}]+/gu)];
    const sola = parole.length === 1;
    if (!sola && parole.every((m) => /^[\p{Lu}\p{N}]/u.test(m[0]))) return nomi;
    for (const m of parole) {
      const w = m[0];
      const basso = w.toLowerCase();
      if (!/^\p{Lu}/u.test(w) || (w.length > 1 && !PAROLE_CHE_NON_DISTINGUONO.has(basso))) continue;
      const sigla = w.length > 1 && !/\p{Ll}/u.test(w);
      const nome = /^\p{Lu}\p{Ll}*$/u.test(w) && (sola || !/(?:^|[.!?…])[\s"'«“(]*$/u.test(s.slice(0, m.index)));
      if (sigla || nome) nomi.set(basso, w);
    }
    return nomi;
  }

  // Le parole della richiesta che davvero restringono il campo: le altre le
  // scrive chiunque, in qualunque chat. «sull'IVA» porta «iva»: l'apostrofo e la punteggiatura dividono.
  // `originale`: la richiesta com'era scritta, per riconoscerne sigle e nomi (nomiDi).
  function terminiCheDistinguono(terms, originale) {
    const nomi = nomiDi(originale);
    const out = [];
    for (const t of Array.isArray(terms) ? terms : []) {
      for (const w of String(t == null ? '' : t).split(/[^\p{L}\p{N}]+/u)) {
        const x = nomi.get(w) || (w.length > 1 && !PAROLE_CHE_NON_DISTINGUONO.has(w) ? w : '');
        if (x && !out.includes(x)) out.push(x);
      }
    }
    return out;
  }

  // «Le chat che ho nascosto», «la conversazione che avevo tolto»: chi le chiede così le vuole vedere tutte (#1295).
  function chiedeLeNascoste(query) {
    return /(?:^|[^\p{L}])(?:nascost|nascond|tolt|cancellat|eliminat)\p{L}*/u.test(normalizeForSearch(query));
  }

  // ── Quanto vale una parola trovata (#1295.1, #1301.1) ────────────────────
  // Una regola sola per la ricerca nel filo, il richiamo a parole e il ricordo senza vettori. La parola intera vale più
  // di un pezzo; una parola di 2-4 lettere che è solo l'inizio di un'altra («Mac» in «macchina», «Zen» in «zenzero»)
  // vale poco, e una di 3 o meno dentro un'altra niente («iva» in «arrivano»). Un nome o una sigla (nomiDi) vale solo intero.
  const FORZA = Object.freeze({ intera: 1, inizioLunga: 0.8, dentroLunga: 0.5, inizioCorta: 0.25, dentroCorta: 0.1 });
  const CORTA = 4;
  const LETTERA = /[\p{L}\p{N}]/u;
  // Il testo in cui si cerca: `basso` senza accenti né maiuscole, `alto` con le maiuscole per i nomi.
  function pagliaio(testo) {
    if (testo && typeof testo === 'object' && typeof testo.basso === 'string') return testo;
    const t = String(testo == null ? '' : testo);
    let alto = null;
    return { basso: normalizeForSearch(t), get alto() { if (alto == null) alto = senzaAccenti(t); return alto; } };
  }
  // La corrispondenza migliore di `t` in un pagliaio (o in un testo già normalizzato): { at, forza }, at -1 se non c'è.
  function trovaTermine(p, t) {
    const w = String(t == null ? '' : t);
    const meglio = { at: -1, forza: 0 };
    if (!w) return meglio;
    const nome = /\p{Lu}/u.test(w);
    const s = typeof p === 'string' ? (nome ? '' : p) : (nome ? (p && p.alto) || '' : (p && p.basso) || '');
    for (let i = s.indexOf(w); i >= 0; i = s.indexOf(w, i + 1)) {
      const inizio = i === 0 || !LETTERA.test(s[i - 1]);
      const fine = i + w.length >= s.length || !LETTERA.test(s[i + w.length]);
      const f = inizio && fine ? FORZA.intera
        : nome ? 0
          : inizio ? (w.length <= CORTA ? FORZA.inizioCorta : FORZA.inizioLunga)
            : w.length < CORTA ? 0 : w.length === CORTA ? FORZA.dentroCorta : FORZA.dentroLunga;
      if (f > meglio.forza) { meglio.at = i; meglio.forza = f; if (f === FORZA.intera) break; }
    }
    return meglio;
  }
  const posizioneTermine = (hay, t) => trovaTermine(hay, t).at;
  const contieneTermine = (hay, t) => trovaTermine(hay, t).forza > 0;

  // Il peso di ogni parola: più è diffusa fra le conversazioni, meno vale, ma non si scarta mai (#1301.1: con poche chat
  // l'argomento torna proprio in più d'una). 1 per una parola in una conversazione sola. Le parole che non ci sono, fuori.
  // `gruppoDi(i)`: la conversazione del pagliaio i.
  function pesiDelleParole(termini, pagliai, gruppoDi = (i) => i) {
    const lista = Array.isArray(pagliai) ? pagliai : [];
    const tutti = new Set(lista.map((_p, i) => gruppoDi(i))).size;
    const pesi = new Map();
    for (const t of Array.isArray(termini) ? termini : []) {
      const dove = new Set();
      lista.forEach((p, i) => { if (trovaTermine(p, t).forza > 0) dove.add(gruppoDi(i)); });
      if (dove.size) pesi.set(t, tutti > 1 ? Math.log(1 + tutti / dove.size) / Math.log(1 + tutti) : 1);
    }
    return pesi;
  }

  // Il punteggio di un testo: la somma delle parole trovate, ognuna per la sua forza e il suo peso; nel titolo vale doppio.
  // `trovate`: le parole presenti; `piene`: quelle presenti intere o come pezzo di una parola lunga.
  const PIENA = FORZA.dentroLunga;
  function punteggio(p, termini, { pesi = null, titolo = null } = {}) {
    let punti = 0;
    let trovate = 0;
    let piene = 0;
    for (const t of Array.isArray(termini) ? termini : []) {
      const f = trovaTermine(p, t).forza;
      const ft = titolo ? trovaTermine(titolo, t).forza : 0;
      if (!f && !ft) continue;
      trovate++;
      if (Math.max(f, ft) >= PIENA) piene++;
      punti += (pesi ? pesi.get(t) || 0 : 1) * (f + ft);
    }
    return { punti, trovate, piene };
  }

  // In testa chi ha il punteggio più alto; a pari punti resta l'ordine di prima. Senza `pesi`, misurati su `lista`.
  function ordinaPerPunteggio(lista, termini, pagliaioDi, { titoloDi = null, pesi: dati = null } = {}) {
    const pagliai = lista.map(pagliaioDi);
    const pesi = dati || pesiDelleParole(termini, pagliai);
    return lista
      .map((x, i) => ({ x, i, p: punteggio(pagliai[i], termini, { pesi, titolo: titoloDi ? titoloDi(x) : null }).punti }))
      .sort((a, b) => b.p - a.p || a.i - b.i)
      .map((v) => v.x);
  }

  // La ricerca stretta pretende ogni parola com'è scritta, ma un nome o una sigla fra `forti` (nomiDi) vale solo intero:
  // «C» o «Ben» da soli non trovano ogni chat con una «c» o con «bene». Per la ricerca a parole e per il campo
  // «Cerca nel filo» (SN_FILO_CODA.cerca), che devono trovare le stesse chat (#1711.1).
  function combaciaStretta(forti) {
    const nomi = new Map((Array.isArray(forti) ? forti : []).filter((t) => /\p{Lu}/u.test(t)).map((t) => [t.toLowerCase(), t]));
    return (testo, t) => {
      const p = pagliaio(testo);
      return nomi.has(t) ? contieneTermine(p, nomi.get(t)) : p.basso.includes(t);
    };
  }

  function filtraPerTipo(chats, o) {
    const kind = normalizeKindOrNull(o.kind);
    return (Array.isArray(chats) ? chats : []).filter((c) => {
      if (!c || !c.id) return false;
      if (kind && normalizeKindOrNull(c.kind) !== kind) return false;
      if (o.onlyVisible && !isVisibleByDefault(c)) return false;
      return true;
    });
  }

  // Ritorna { results, termini, allargata }:
  //  • `results` le chat trovate;
  //  • `termini` le parole con cui sono state trovate davvero;
  //  • `allargata` vero se pretendere tutte le parole non aveva trovato niente.
  //
  // Tre passi, dal più stretto al più largo, e ci si ferma al primo che trova
  // qualcosa: tutte le parole; poi le sole parole che distinguono; poi almeno
  // una di quelle, con in testa le chat che ne contengono di più.
  function searchWide(chats, query, opts) {
    const o = opts || {};
    const limit = Number(o.limit) > 0 ? Number(o.limit) : 0;
    const taglia = (list) => (limit ? list.slice(0, limit) : list);
    const candidate = filtraPerTipo(chats, o);
    const tutte = paroleDi(query);
    if (!tutte.length) return { results: taglia(candidate), termini: [], allargata: false };

    // `o.testo(c)`: dove cercare quando i candidati non sono chat (le pagine del filo), con gli stessi tre passi.
    const daTesto = typeof o.testo === 'function';
    const hays = new Map(candidate.map((c) => [c.id, pagliaio(daTesto ? o.testo(c) : testoDellaChat(c))]));
    const titoli = daTesto ? null : new Map(candidate.map((c) => [c.id, pagliaio(c.title || '')]));
    const forti = terminiCheDistinguono(tutte, query);
    // In ogni passo prima la chat che ne parla davvero (#1295.1): «Mac» intero batte «macchina», il titolo conta di più.
    const ordina = (lista, termini) => ordinaPerPunteggio(lista, termini, (c) => hays.get(c.id), {
      titoloDi: titoli && ((c) => titoli.get(c.id)),
      pesi: pesiDelleParole(termini, candidate.map((c) => hays.get(c.id))),
    });
    const combacia = combaciaStretta(forti);
    const conTutte = candidate.filter((c) => tutte.every((t) => combacia(hays.get(c.id), t)));
    if (conTutte.length) return { results: taglia(ordina(conTutte, forti.length ? forti : tutte)), termini: tutte, allargata: false };

    // Nessuna parola restringe il campo (l'utente ha cercato «di ieri»):
    // allargare vorrebbe dire tirare fuori mezzo archivio spacciandolo per una
    // risposta. Meglio dire che non si è trovato niente.
    if (!forti.length) return { results: [], termini: tutte, allargata: false };

    const conForti = candidate.filter((c) => forti.every((t) => contieneTermine(hays.get(c.id), t)));
    if (conForti.length) return { results: taglia(ordina(conForti, forti)), termini: forti, allargata: true };

    // Ultimo passo: almeno una parola che distingue, la chat più pertinente in cima.
    const conUna = candidate.filter((c) => forti.some((t) => contieneTermine(hays.get(c.id), t)));
    return { results: taglia(ordina(conUna, forti)), termini: forti, allargata: true };
  }

  // Un frammento della chat attorno alla prima occorrenza della ricerca: è
  // quello che fa capire PERCHÉ una chat è nel risultato. Senza, un elenco di
  // titoli obbliga ad aprirle una per una.
  // `query`: la frase, o i termini con cui si è trovata la chat (così un nome resta un nome).
  function snippetFor(chat, query, radius) {
    const r = Number(radius) > 0 ? Number(radius) : 90;
    const messages = Array.isArray(chat && chat.messages) ? chat.messages : [];
    const terms = Array.isArray(query) ? query.filter(Boolean).map(String) : paroleDi(query);
    if (!terms.length) return excerptOf(messages);
    // La parola da mostrare è quella della richiesta che COMPARE davvero, non
    // la prima scritta: cercando «la coscienza», un frammento costruito attorno
    // a «la» non dice niente a chi legge l'elenco. Vince il messaggio dove compare
    // meglio: «Mac» intero, non «macchina» in un messaggio di prima (#1295.1).
    let scelto = null;
    for (const m of messages) {
      const text = String((m && m.text) || '');
      if (!text.trim()) continue;
      const p = pagliaio(text);
      for (const t of terms) {
        const { at, forza } = trovaTermine(p, t);
        if (at < 0) continue;
        if (!scelto || forza > scelto.forza || (scelto.text === text && forza === scelto.forza && t.length > scelto.t.length)) {
          scelto = { text, at, forza, t };
        }
      }
      if (scelto && scelto.forza === FORZA.intera) break;
    }
    if (!scelto) return excerptOf(messages);
    const { text, at, t } = scelto;
    const from = Math.max(0, at - r);
    const to = Math.min(text.length, at + t.length + r);
    const body = text.slice(from, to).replace(/\s+/g, ' ').trim();
    return `${from > 0 ? '…' : ''}${body}${to < text.length ? '…' : ''}`;
  }

  // Un nome raccontato da Filo e i siti da cui viene, nei soli campi che conosce.
  function nomeEProvenienza(m) {
    const da = (Array.isArray(m.da) ? m.da : []).filter((x) => x && typeof x.sito === 'string' && x.sito).slice(0, 4).map((x) => ({
      sito: x.sito.slice(0, 260),
      ...(typeof x.delicata === 'string' && x.delicata ? { delicata: x.delicata.slice(0, 20) } : {}),
      ...(x.casa === true ? { casa: true } : {}),
    }));
    return { testo: String(m.testo == null ? '' : m.testo).slice(0, 300), ...(da.length ? { da } : {}) };
  }

  // ── Turni → messaggi da salvare ──────────────────────────────────────────
  // Una voce dello storico del thread della dashboard, ridotta a quello che ha
  // senso rileggere. Le immagini incollate NON entrano: sono data URL da
  // centinaia di KB l'una, e l'archivio deve restare leggibile per anni.
  // Restano il testo e le azioni (è quello che Filo ha fatto, e rileggendo la
  // chat si deve capire).
  function toStoredMessage(turn) {
    if (!turn) return null;
    const role = turn.role === 'user' ? 'user' : 'filo';
    const text = String(turn.text == null ? '' : turn.text);
    const out = { role, text, ts: turn.ts || new Date().toISOString() };
    if (Array.isArray(turn.actions) && turn.actions.length) {
      // Un'azione fermata perché portava fuori un segreto resta fermata (#810): riaperta, la chat non la dà per fatta.
      // Un ricordo ripescato da Filo resta un ricordo, non una ricerca chiesta (#1301); i titoli no: una chat cancellata
      // non deve sopravvivere nel nome dentro le altre.
      const nome = (a) => {
        if (a._output && a._output.blocked === 'segreto') return 'FERMATA';
        if (a._auto && String(a.type).toUpperCase() === 'CERCA_CHAT') return 'RICORDO_FILO';
        // Riaperta, la chat distingue l'elenco guardato dalla segnalazione ritirata (#1742).
        if (String(a.type).toUpperCase() === 'RITIRA_FEEDBACK' && a._output && Array.isArray(a._output.segnalazioni)) return 'ELENCO_SEGNALAZIONI';
        if (String(a.type).toUpperCase() === 'IN_SOSPESO' && !a.scarta && !a.rimetti) return 'ELENCO_SOSPESI';
        return String(a.type);
      };
      out.actions = turn.actions.map((a) => (a && a.type ? nome(a) : '')).filter(Boolean);
    }
    if (turn.images) out.images = Number(turn.images) || 0;
    // Un messaggio partito da un suggerimento della home l'ha scritto un modello: riaperta, non è voce dell'utente (#810).
    if (role === 'user' && turn.daModello) out.daModello = true;
    // Il messaggio senza ciò che è incollato: è quello che legge il guardiano (#4500, src/shared/guardiano.js).
    if (role === 'user' && typeof turn.propria === 'string') out.propria = turn.propria;
    // Scritto mentre Filo rispondeva (#1296): sta dentro quel turno, che lo rimanda col suo giro (contestoFilo.js).
    if (role === 'user' && turn.seguito === true) out.seguito = true;
    // Le risposte (o i loro passi) a cui il messaggio risponde (#1620, #2346): il loro posto nel filo, non una copia.
    const rispostaA = role === 'user' && global.SN_RISPOSTA_A ? global.SN_RISPOSTA_A.daSalvare(turn.rispostaA) : null;
    if (rispostaA) out.rispostaA = rispostaA;
    // Scritto nell'Aiuto sopra un sito: riletto è testo da fuori (#1508, src/shared/filoContesto.js → daFuoriDi).
    if (role === 'user' && turn.daPagina === true) out.daPagina = true;
    // Della conversazione di una scheda osservata (#2876): dell'utente è il testo scritto da altri su quel sito, riletto
    // è testo da fuori come sopra; di Filo è una riga dell'osservatore (spenta, saltata).
    if (typeof turn.osservata === 'string' && turn.osservata.trim()) out.osservata = turn.osservata.trim().slice(0, 200);
    // In un'app di messaggi anche chi l'ha scritto e in quale chat (#2984).
    if (out.osservata && typeof turn.osservataDove === 'string' && turn.osservataDove.trim()) out.osservataDove = turn.osservataDove.trim().slice(0, 300);
    // Le schede lasciate nel messaggio (#2085): il filo ridisegna i gettoni anche a scheda chiusa.
    const G = global.SN_SCHEDE_IN_CHAT;
    if (role === 'user' && G && Array.isArray(turn.schede) && turn.schede.length) {
      const schede = G.perIlDisco(turn.schede);
      if (schede.length) out.schede = schede;
    }
    // Da dove venivano i segreti che una frase di Filo ripete, o il testo stesso se l'ha scritto un comando (#810):
    // riaperta, la chat li tratta ancora da letti. Regole: src/shared/urlExfil.js (lettiNelTesto).
    if (role === 'filo') {
      const letti = (Array.isArray(turn.letti) ? turn.letti : [])
        .filter((x) => x && typeof x.valore === 'string' && x.valore)
        .slice(0, 200)
        .map((x) => ({ valore: x.valore.slice(0, 200), regola: String(x.regola || 'codice'), fonte: String(x.fonte || 'da fuori').slice(0, 120) }));
      if (letti.length) out.letti = letti;
      if (typeof turn.esterno === 'string' && turn.esterno.trim()) out.esterno = turn.esterno.trim().slice(0, 120);
      // Arrivata quando la scheda aveva già lasciato la conversazione: nel filo si posa dopo la sua chat (filoCoda).
      if (turn.tardiva === true) out.tardiva = true;
      // Un messaggio che Filo ha scritto di sua iniziativa (#869), e le cose successe che l'hanno fatto nascere.
      if (turn.spontaneo) {
        out.spontaneo = true;
        const motivi = (Array.isArray(turn.motivi) ? turn.motivi : [])
          .filter((m) => m && typeof m.tipo === 'string')
          .map((m) => {
            // Dei file scaricati anche da che siti vengono (#1589.9): al prossimo giro il livello di privacy decide ancora.
            const file = (Array.isArray(m.file) ? m.file : []).filter((x) => x && typeof x === 'object').slice(0, 10).map(nomeEProvenienza);
            return { tipo: m.tipo.slice(0, 20), ...nomeEProvenienza(m), ...(file.length ? { file, n: Math.max(file.length, Math.floor(Number(m.n)) || 0) } : {}) };
          });
        if (motivi.length) out.motivi = motivi.slice(-50);
        // Riscrive il messaggio spontaneo che lo precede invece di aggiungersi (src/shared/filoCoda.js, siFonde).
        if (turn.fonde) out.fonde = true;
        const s = turn.salute;
        if (s && typeof s.id === 'string' && ['proposta', 'resoconto', 'dubbio', 'programmi', 'bios', 'trovato'].includes(s.tipo)) {
          out.salute = { id: s.id.slice(0, 60), tipo: s.tipo, ...(typeof s.voce === 'string' && s.voce ? { voce: s.voce.slice(0, 80) } : {}) };
        }
      }
      // Di una finestra guardata resta il nome (#778): l'immagine e quello che c'era non entrano nell'archivio.
      const guardate = [
        ...(Array.isArray(turn.guardate) ? turn.guardate : []),
        ...(Array.isArray(turn.actions) ? turn.actions : [])
          .filter((a) => a && String(a.type || '').toUpperCase() === 'VEDI_SCHERMO' && a._executed !== false && a._output && a._output.testo)
          .map((a) => a._output.finestra),
      ].filter((n) => typeof n === 'string' && n.trim()).map((n) => n.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120));
      if (guardate.length) out.guardate = [...new Set(guardate)].slice(0, 20);
      // I cambi di stato chiesti con quel messaggio (#867): riaperta, la bolla dell'utente ritrova il suo segno.
      const cambi = (Array.isArray(turn.cambi) ? turn.cambi : []).filter((id) => typeof id === 'string' && /^c[0-9a-f]+$/.test(id));
      if (cambi.length) out.cambi = cambi;
      // I collegamenti che al clic chiedono l'OK (#868.6): riaperta, la chat lo chiede ancora. Tutti quelli che il
      // registro tiene: oltre il tetto del giudizio sono quelli che chiedono l'OK senza essere stati guardati (#1505).
      const daConfermare = (Array.isArray(turn.linkDaConfermare) ? turn.linkDaConfermare : [])
        .filter((x) => x && typeof x.url === 'string' && x.url);
      const linkDaConfermare = daConfermare.slice(0, 5000)
        .map((x) => ({ url: x.url, motivo: String(x.motivo || '').slice(0, 200) }));
      if (linkDaConfermare.length) out.linkDaConfermare = linkDaConfermare;
      // Mai passata dal giudizio dei collegamenti (risposta interrotta, riga scritta dalla pagina), o con più collegamenti
      // da confermare di quanti se ne tengano: riaperta, quelli che mancano non passano per controllati.
      if (turn.senzaVerdetto === true || daConfermare.length > linkDaConfermare.length) out.senzaVerdetto = true;
      // Le fonti controllate della risposta (#2383): i campi del controllo, mai il testo delle pagine.
      const F = global.SN_FONTI_CITATE;
      const fonti = F ? F.perIlDisco(turn.fonti, text) : [];
      // Le immagini della risposta (#2272): rimandi alle copie locali, mai indirizzi del web da caricare.
      const IR = global.SN_IMMAGINI_RISPOSTA;
      const immagini = IR ? IR.perIlDisco(turn.immagini, text) : [];
      if (immagini.length) out.immagini = immagini;
      if (fonti.length) out.fonti = fonti;
      // Sotto un rifiuto del modello (#2923): le parole dell'utente, da cui chi disegna rifà riga e bottone.
      const uscita = global.SN_RIFIUTO_MODELLO ? global.SN_RIFIUTO_MODELLO.perIlDisco(turn.uscitaRifiuto) : null;
      if (uscita) out.uscitaRifiuto = uscita;
      const inArrivo = global.SN_NOVITA_IN_ARRIVO ? global.SN_NOVITA_IN_ARRIVO.perIlDisco(turn.inArrivo) : null;
      if (inArrivo) out.inArrivo = inArrivo;
      // Com'è andata ogni azione del turno, comprese le fallite e quelle ferme sulla conferma (#1294, #1130.2): `actions`
      // resta il nome di quelle successe, per chi lo legge già così.
      const E = global.SN_ESITO;
      const esiti = E && Array.isArray(turn.esiti) ? E.vociArchivio(turn.esiti) : [];
      if (esiti.length) out.esiti = esiti;
      // Un OK dato dopo il turno: al modello lo racconta il filo (l'azione e il suo esito), qui resta per chi rilegge.
      if (esiti.length && turn.confermaDopo === true) out.confermaDopo = true;
    }
    return out;
  }

  // ── L'esito di un comando di terminale ───────────────────────────────────
  // Anche questo è una battuta della conversazione: l'utente l'ha letto a
  // schermo, e rileggendo la chat deve ritrovarlo. Può però essere enorme (un
  // `cat` su un file grosso), e l'archivio resta su disco per anni. Si tiene
  // l'inizio e la fine, e si DICE quanto manca: un taglio muto sull'esito di un
  // comando toglie proprio la riga di errore in fondo.
  const OUTPUT_MAX = 20000;
  function clampOutput(text, maxChars) {
    const cap = Number(maxChars) > 0 ? Number(maxChars) : OUTPUT_MAX;
    const s = String(text == null ? '' : text);
    if (s.length <= cap) return s;
    const testa = s.slice(0, Math.floor(cap * 0.6));
    const coda = s.slice(-Math.floor(cap * 0.4));
    const tolti = s.length - testa.length - coda.length;
    return `${testa}\n…(${tolti} caratteri dell'esito non conservati)…\n${coda}`;
  }

  // ── Le copie di una chat cancellata (#866) ───────────────────────────────
  // Una chat cancellata deve sparire anche dalle sue copie: le richieste ai modelli, la cache, il registro grezzo.
  // Lì un messaggio può stare intero, come stringa JSON, su una riga sola o tagliato in testa o in coda: si confronta
  // a spazi singoli e si toglie tutto il pezzo che coincide. Un messaggio corto vale solo intero e fra confini di parola.
  const CHAT_CANCELLATA = '[chat cancellata]';
  const SEME = 24;
  const FORTE = 12;
  // Tanti caratteri uguali di fila sono il messaggio, comunque la copia continui (il registro grezzo ne tiene 200).
  const LUNGO = 100;
  const PAROLA = /[\p{L}\p{N}]/u;

  const piano = (s) => s.replace(/\s+/g, ' ').trim();

  function formeDaDimenticare(testi) {
    const forme = new Set();
    for (const t of Array.isArray(testi) ? testi : []) {
      const s = String(t == null ? '' : t).trim();
      if (!s) continue;
      const json = (x) => JSON.stringify(x).slice(1, -1);
      for (const f of [piano(s), piano(json(s)), json(piano(s))]) if (f) forme.add(f);
    }
    return [...forme].sort((a, b) => b.length - a.length);
  }

  // Per ogni carattere del testo a spazi singoli, dove sta nell'originale. Lineare e solo a chi trova qualcosa: su un
  // documento di centinaia di KB il conto carattere per carattere fermava l'app per secondi (#1259).
  function posizioniDi(s) {
    const pos = [];
    const re = /\s+/g;
    let i = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      for (; i < m.index; i++) pos.push(i);
      pos.push(m.index);
      i = m.index + m[0].length;
    }
    for (; i < s.length; i++) pos.push(i);
    return pos;
  }

  // Ogni pezzo forte contiene il seme o la coda della sua forma, e quindi il loro tratto più lungo senza spazi: un testo
  // che non ne ha nessuno si scarta senza appianarlo. Null quando una forma non ha un tratto su cui contare.
  const tracceDi = new WeakMap();
  function tracce(forme) {
    let k = tracceDi.get(forme);
    if (k === undefined) {
      k = [];
      for (const f of forme) {
        for (const pezzo of f.length > SEME ? [f.slice(0, SEME), f.slice(-SEME)] : [f]) {
          const run = pezzo.split(/\s/).reduce((a, b) => (b.length > a.length ? b : a), '');
          if (!run) { k = null; break; }
          k.push(run);
        }
        if (!k) break;
      }
      tracceDi.set(forme, k);
    }
    return k;
  }

  // Un pezzo tagliato in coda vale se la copia finisce lì o prosegue coi puntini; tagliato in testa, se la copia
  // comincia lì o dopo i puntini. Oltre LUNGO caratteri uguali vale comunque.
  function pezzi(s, forme) {
    const k0 = Array.isArray(forme) ? tracce(forme) : null;
    if (k0 && !k0.some((x) => s.includes(x))) return [];
    const t = s.replace(/\s+/g, ' ');
    let pos = null;
    const trovati = [];
    const aggiungi = (i, k) => {
      if (!pos) pos = posizioniDi(s);
      const solo = t.slice(0, i).trim() === '' && t.slice(i + k).trim() === '';
      trovati.push({ i: pos[i], k: pos[i + k - 1] + 1 - pos[i], forte: k >= FORTE || solo });
    };
    for (const f of forme) {
      const seme = f.slice(0, Math.min(f.length, SEME));
      for (let i = t.indexOf(seme); i !== -1; i = t.indexOf(seme, i + 1)) {
        let k = seme.length;
        while (k < f.length && i + k < t.length && t[i + k] === f[k]) k++;
        const intero = k === f.length;
        const dopo = t.slice(i + k).trimStart();
        if (!intero && !(dopo === '' || dopo[0] === '…' || k >= LUNGO)) continue;
        if (i > 0 && PAROLA.test(t[i - 1]) && PAROLA.test(f[0])) continue;
        if (intero && i + k < t.length && PAROLA.test(t[i + k]) && PAROLA.test(f[f.length - 1])) continue;
        aggiungi(i, k);
      }
      if (f.length <= SEME) continue;
      const coda = f.slice(-SEME);
      for (let j = t.indexOf(coda); j !== -1; j = t.indexOf(coda, j + 1)) {
        const fine = j + SEME;
        let k = SEME;
        while (k < f.length && fine - k - 1 >= 0 && t[fine - k - 1] === f[f.length - k - 1]) k++;
        if (k === f.length) continue;
        const prima = t.slice(0, fine - k).trimEnd();
        if (!(prima === '' || prima.endsWith('…') || k >= LUNGO)) continue;
        if (fine < t.length && PAROLA.test(t[fine]) && PAROLA.test(f[f.length - 1])) continue;
        aggiungi(fine - k, k);
      }
    }
    return trovati;
  }

  // Vero per una copia grezza (riga JSON, anche annidata) in cui `riguardaChat` potrebbe riconoscere la chat (#1259);
  // falso vuol dire che la riga non serve nemmeno leggerla. Ogni pezzo forte parte dal seme o finisce con la coda, e i
  // caratteri fra uno spazio e l'altro l'escape JSON non li tocca. Un messaggio corto è forte solo da solo in una
  // stringa: fra virgolette, con al più degli spazi (anche scritti `\n`). Null quando non si può scartare niente.
  const SPEZZA_GREZZA = /[\s"\\\u0000-\u001f]|\p{Cs}/u;
  const lungaGrezza = (s) => s.split(SPEZZA_GREZZA).reduce((a, b) => (b.length > a.length ? b : a), '');
  function filtroGrezzo(forme) {
    const chiavi = new Set();
    const soli = [];
    for (const f of Array.isArray(forme) ? forme : []) {
      if (f.length < FORTE && lungaGrezza(f) === f) {
        soli.push(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        continue;
      }
      for (const pezzo of f.length > SEME ? [f.slice(0, SEME), f.slice(-SEME)] : [f]) {
        const k = lungaGrezza(pezzo);
        if (!k) return null;
        chiavi.add(k);
      }
    }
    const spazi = String.raw`(?:\s|\\+(?:[ntrf]|u000[bB]))*`;
    const solo = soli.length ? new RegExp(`"${spazi}(?:${soli.join('|')})${spazi}\\\\*"`, 'u') : null;
    const elenco = [...chiavi];
    return (riga) => elenco.some((k) => riga.includes(k)) || (!!solo && solo.test(riga));
  }

  function stringhe(valore, fn) {
    if (typeof valore === 'string') return fn(valore);
    if (Array.isArray(valore)) return valore.map((v) => stringhe(v, fn));
    if (valore && typeof valore === 'object') {
      const out = {};
      for (const k of Object.keys(valore)) out[k] = stringhe(valore[k], fn);
      return out;
    }
    return valore;
  }

  // Vero se il valore porta un messaggio della chat in modo riconoscibile (lungo, o una stringa che è il messaggio).
  function riguardaChat(valore, forme) {
    let si = false;
    stringhe(valore, (s) => { if (!si && pezzi(s, forme).some((p) => p.forte)) si = true; return s; });
    return si;
  }

  function redigiChat(valore, forme) {
    return stringhe(valore, (s) => {
      const trovati = pezzi(s, forme).sort((a, b) => a.i - b.i || b.k - a.k);
      if (!trovati.length) return s;
      let out = '';
      let fine = 0;
      for (const p of trovati) {
        if (p.i < fine) { fine = Math.max(fine, p.i + p.k); continue; }
        out += s.slice(fine, p.i) + CHAT_CANCELLATA;
        fine = p.i + p.k;
      }
      return out + s.slice(fine);
    });
  }

  // ── Le copie di una riga di memoria dimenticata (#1541) ──────────────────
  // Una riga di memoria è spesso corta («Vive a Roma»): vale a ogni lunghezza, ma solo intera, come riga di un elenco o
  // stringa JSON (a capo vero o scritto «\n», «- », «LEZIONE:», «[R3]», le virgolette). La soglia delle chat non cambia.
  const RICORDO_CANCELLATO = '[ricordo cancellato]';
  const PRIMA_RIGA = String.raw`(^|\n|\\n|["«])([ \t]*(?:(?:[-•*]|\[R\d+\]|LEZIONE:)[ \t]+)?)`;
  const DOPO_RIGA = String.raw`(?=[ \t]*(?:$|\r?\n|\\n|["»]))`;
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function regoleRighe(righe) {
    const forme = new Set();
    for (const r of Array.isArray(righe) ? righe : [righe]) {
      const s = String(r == null ? '' : r).replace(/^\s*[-•*]\s+/, '').trim();
      if (!s) continue;
      forme.add(s);
      forme.add(JSON.stringify(s).slice(1, -1));
    }
    return [...forme].sort((a, b) => b.length - a.length).map((f) => new RegExp(PRIMA_RIGA + escRe(f) + DOPO_RIGA, 'g'));
  }

  function riguardaMemoria(valore, righe) {
    const regole = regoleRighe(righe);
    let si = false;
    stringhe(valore, (s) => { if (!si && regole.some((re) => { re.lastIndex = 0; return re.test(s); })) si = true; return s; });
    return si;
  }

  function redigiMemoria(valore, righe) {
    const regole = regoleRighe(righe);
    return stringhe(valore, (s) => regole.reduce((acc, re) => acc.replace(re, `$1$2${RICORDO_CANCELLATO}`), s));
  }

  // Vero se un testo nomina la riga ovunque, anche dentro una frase o accorciata (il ragionamento, la riga del diario):
  // più largo di `riguardaMemoria`, vale solo dove il testo che la porta si può togliere intero.
  const INIZIO_CHE_BASTA = 30;
  function nominaMemoria(valore, righe) {
    const regole = (Array.isArray(righe) ? righe : [righe])
      .map((r) => String(r == null ? '' : r).replace(/^\s*[-•*]\s+/, '').replace(/\s+/g, ' ').trim()).filter(Boolean)
      .map((s) => new RegExp(`(?<![\\p{L}\\p{N}])${escRe(s.slice(0, INIZIO_CHE_BASTA))}${s.length > INIZIO_CHE_BASTA ? '' : '(?![\\p{L}\\p{N}])'}`, 'iu'));
    let si = false;
    if (regole.length) stringhe(valore, (s) => { if (!si) { const t = s.replace(/\s+/g, ' '); si = regole.some((re) => re.test(t)); } return s; });
    return si;
  }

  // Un'azione sulla memoria (`type`), il suo evento nel filo (`nome`) o la sua riga d'archivio (`riga`) senza le righe
  // cancellate per sempre (#3267). Torna lo stesso oggetto se non ne porta: chi chiama riconosce così cosa è cambiato.
  function senzaRicordi(a, righe) {
    const T = global.SN_ACTION_TOOLS;
    if (!a || !T || !Array.isArray(righe) || !righe.length || !T.chiamata(a.type || a.nome).startsWith('memoria(')) return a;
    if (typeof a.riga === 'string' && typeof a.esito === 'string') {
      if (!nominaMemoria([a.riga, a.motivo], righe)) return a;
      const { parti: _p, motivo: _m, motivoParti: _mp, ...resto } = a;
      return { ...resto, riga: RICORDO_CANCELLATO };
    }
    return riguardaMemoria(a, righe) ? redigiMemoria(a, righe) : a;
  }

  global.SN_CHAT_ARCHIVE = {
    CHAT_CANCELLATA,
    formeDaDimenticare,
    filtroGrezzo,
    riguardaChat,
    redigiChat,
    RICORDO_CANCELLATO,
    riguardaMemoria,
    redigiMemoria,
    nominaMemoria,
    senzaRicordi,
    KIND_TALK,
    KIND_COMMAND,
    KINDS,
    TITLE_MAX,
    OUTPUT_MAX,
    clampTitle,
    clampOutput,
    fallbackTitle,
    leggibile,
    normalizeKind,
    normalizeKindOrNull,
    parseTriage,
    transcriptForTriage,
    transcriptForReading,
    rigaTrascritta,
    PEZZO_RILETTURA,
    toIndexEntry,
    excerptOf,
    isVisibleByDefault,
    normalizeForSearch,
    paroleDi,
    matches,
    search,
    searchWide,
    terminiCheDistinguono,
    combaciaStretta,
    testoDellaChat,
    chiedeLeNascoste,
    contieneTermine,
    posizioneTermine,
    pagliaio,
    trovaTermine,
    pesiDelleParole,
    punteggio,
    ordinaPerPunteggio,
    snippetFor,
    toStoredMessage,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
