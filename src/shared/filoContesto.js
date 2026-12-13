// Il contesto della chat come tratto del filo (#868): gli ultimi eventi entro i due tetti, i pezzi vecchi ripescati in
// coda. Logica pura: chi legge il filo e chiama i modelli è src/main/services/contestoFilo.js. Regole:
// patterns/il-contesto-e-la-coda-del-filo-e-il-prefisso-non-si-muove.md, sentinella tests/unit/filoContesto.test.mjs.

(function (global) {
  'use strict';

  const ORA_MS = 60 * 60 * 1000;
  const GIORNO_MS = 24 * ORA_MS;
  // `soglia`: oltre questa stima una richiesta della chat parte solo dopo la compattazione (SPEC-CONTESTO § La compattazione).
  // `esito`: oltre, un esito arriva al modello a pagine; `budget`: i token che le richieste di un turno possono mandare in
  // tutto, la rete contro i giri senza fine al posto dei 12 giri (SPEC-CONTESTO § Gli esiti degli strumenti).
  // `memoria`: chi è l'utente più le preferenze; `indice`: l'indice delle memorie per argomento (§ Le memorie). Oltre, il
  // riordino sposta i dettagli: sono la misura a cui tendere, non un taglio.
  const TETTI_DI_SERIE = Object.freeze({
    giorni: 3, token: 100000, soglia: 70000, esito: 20000, budget: 2000000, memoria: 3000, indice: 2000, cache: '1h',
  });
  const LIMITI = Object.freeze({
    giorni: Object.freeze([0.5, 365]), token: Object.freeze([2000, 2000000]), soglia: Object.freeze([5000, 2000000]),
    esito: Object.freeze([1000, 100000]), budget: Object.freeze([100000, 50000000]),
    memoria: Object.freeze([500, 50000]), indice: Object.freeze([200, 50000]),
  });
  // Quanto vive la cache della parte fissa della chat (SPEC-CONTESTO § Le costanti): le sole due durate di Anthropic.
  const DURATE_CACHE = Object.freeze(['5m', '1h']);
  function durataIn(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    return DURATE_CACHE.includes(s) ? s : null;
  }
  // Gli esiti delle letture e il ragionamento restano nel tratto vivo finché il tratto non si chiude (SPEC-CONTESTO § Gli
  // esiti degli strumenti): un messaggio passato non si riscrive. Qui resta la misura con cui la scheda confronta i suoi.
  const MESSAGGI_CON_ESITI = 20;
  // Una conversazione ripresa da prima dei tetti porta con sé i suoi ultimi messaggi, come faceva la chat da sola,
  // ma dentro il tetto in token: al più un quarto, e la finestra si stringe di quanto prendono.
  const MESSAGGI_DELLA_CHAT = 20;
  const QUOTA_RIPRESI = 0.25;
  // Tarata sul contatore di Anthropic, il fornitore il cui listino cambia a 100.000 token: le misure stanno nella
  // sentinella tests/unit/tettiDelContesto.test.mjs (#2473). Un modello che conta meno token finisce solo un po' prima.
  const CARATTERI_PER_TOKEN = 2;
  // Oltre il tetto il taglio scende un quarto sotto: i turni dopo trovano lo stesso inizio, e la cache lo riusa.
  const RIENTRO = 0.75;
  // Le immagini mandate in chat tornano col loro messaggio finché vive come una lettura (#1166). Una foto pesa per i
  // tetti quanto una media fra i fornitori; i due tetti tengono la richiesta sotto i limiti dei fornitori.
  const TOKEN_PER_IMMAGINE = 1500;
  const MAX_IMMAGINI_RIMANDATE = 16;
  const MAX_CARATTERI_IMMAGINI = 24 * 1024 * 1024;
  // La domanda di questo turno fra i messaggi che partono (pianoDellaCache): il punto del tratto le sta subito prima.
  // Per identità: al modello non va. Se un segreto oscurato la ricopia, la si ritrova dall'intestazione.
  const DOMANDE = new WeakSet();

  function numeroIn(v, [min, max]) {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
    const n = typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.'));
    if (!Number.isFinite(n)) return null;
    return Math.min(max, Math.max(min, n));
  }

  // I numeri dei tetti, uno per campo in Preferenze e nei Modelli predefiniti (`contestoGiorni`…): chi ne aggiunge uno
  // lo aggiunge qui, e calcolo, salvataggio e pagine lo seguono.
  const NUMERI_DEI_TETTI = Object.freeze(['giorni', 'token', 'soglia', 'esito', 'budget', 'memoria', 'indice']);
  const campoDelTetto = (k) => `contesto${k[0].toUpperCase()}${k.slice(1)}`;
  // Dentro i limiti, intero tranne i giorni (mezza giornata ha senso, mezzo token no). null se non è un numero.
  function numeroDelTetto(k, v) {
    const n = numeroIn(v, LIMITI[k]);
    return n != null && k !== 'giorni' ? Math.round(n) : n;
  }
  // I limiti dei campi nelle due pagine vengono da LIMITI, non dall'HTML. `trova(id)`: il campo.
  function limitiAiCampi(trova) {
    for (const k of NUMERI_DEI_TETTI) {
      const c = trova(campoDelTetto(k));
      if (c) { c.min = String(LIMITI[k][0]); c.max = String(LIMITI[k][1]); }
    }
  }
  // La stima accanto alla soglia, uguale nelle due pagine: il campo (vuoto, il segnaposto), un'attesa breve mentre si
  // scrive, e una risposta arrivata tardi non copre quella dopo.
  function stimatoreSoglia({ campo, uscita, chiedi, attesaMs = 250 }) {
    let giro = 0;
    let attesa = null;
    return () => {
      clearTimeout(attesa);
      attesa = setTimeout(async () => {
        const mio = ++giro;
        const c = campo();
        const v = c.value.trim() || c.placeholder;
        let r = null;
        try { r = await chiedi(v); } catch (_) { r = null; }
        if (mio !== giro) return;
        uscita().textContent = r && r.ok ? r.testo : '';
      }, attesaMs);
    };
  }
  // La stima accanto al budget di un messaggio e al tetto di un esito, uguale nelle due pagine. `trova(id)`: il campo.
  function stimatoreBudget({ trova, chiedi, attesaMs }) {
    const valore = (id) => { const c = trova(id); return c ? c.value.trim() || c.placeholder : ''; };
    return stimatoreSoglia({
      campo: () => trova(campoDelTetto('budget')), uscita: () => trova('contestoBudgetStima'), attesaMs,
      chiedi: (budget) => chiedi({ budget, esito: valore(campoDelTetto('esito')) }),
    });
  }
  // La stima accanto ai tetti di chi sei e preferenze e dell'indice delle memorie, uguale nelle due pagine.
  function stimatoreMemoria({ trova, chiedi, attesaMs }) {
    const valore = (id) => { const c = trova(id); return c ? c.value.trim() || c.placeholder : ''; };
    return stimatoreSoglia({
      campo: () => trova(campoDelTetto('memoria')), uscita: () => trova('contestoMemoriaStima'), attesaMs,
      chiedi: (memoria) => chiedi({ memoria, indice: valore(campoDelTetto('indice')) }),
    });
  }
  // L'utente vince sull'owner, l'owner sul codice. Un valore vuoto vuol dire «come i predefiniti».
  function tetti(utente, owner) {
    const u = utente && typeof utente === 'object' ? utente : {};
    const o = owner && typeof owner === 'object' ? owner : {};
    const out = { da: {} };
    for (const k of NUMERI_DEI_TETTI) {
      const vu = numeroDelTetto(k, u[k]);
      const vo = numeroDelTetto(k, o[k]);
      out[k] = vu ?? vo ?? TETTI_DI_SERIE[k];
      out.da[k] = vu != null ? 'utente' : (vo != null ? 'predefiniti' : 'codice');
    }
    const cu = durataIn(u.cache);
    const co = durataIn(o.cache);
    out.cache = cu ?? co ?? TETTI_DI_SERIE.cache;
    out.da.cache = cu != null ? 'utente' : (co != null ? 'predefiniti' : 'codice');
    return out;
  }

  function stimaToken(testo) {
    return Math.ceil(String(testo == null ? '' : testo).length / CARATTERI_PER_TOKEN);
  }
  // Il tetto in token vale per la richiesta intera (#2473.1): al tratto resta quello che istruzioni, strumenti e CONTESTO
  // (`fissi`) lasciano, mai meno del minimo del campo. Senza, quando la compattazione non parte, si passava il listino.
  function tettoDelTratto(token, fissi = 0) {
    const t = Number(token);
    const f = Number(fissi) > 0 ? Number(fissi) : 0;
    return Number.isFinite(t) ? Math.max(Math.min(t, LIMITI.token[0]), t - f) : t;
  }

  // Un contenuto a parti (testo e immagini): le immagini contano per quello che costano, non per i caratteri del data URL.
  const parti = (c) => (Array.isArray(c) ? c.filter((p) => p && typeof p === 'object') : null);
  const soloImmagini = (p) => p.type === 'image_url';
  function tokenDi(content) {
    const ps = parti(content);
    if (!ps) return stimaToken(content);
    return ps.reduce((n, p) => n + (soloImmagini(p) ? TOKEN_PER_IMMAGINE : stimaToken(p.text)), 0);
  }
  function caratteriDi(messaggi) {
    return (Array.isArray(messaggi) ? messaggi : []).reduce((n, m) => {
      const c = m && m.content;
      const ps = parti(c);
      if (ps) return n + ps.reduce((k, p) => k + (soloImmagini(p) ? TOKEN_PER_IMMAGINE * CARATTERI_PER_TOKEN : String(p.text || '').length), 0);
      return n + (typeof c === 'string' ? c.length : JSON.stringify(c || '').length);
    }, 0);
  }

  function numeroImmagini(m) {
    const n = Math.floor(Number(m && m.images) || 0);
    return n > 0 ? Math.min(n, 999) : 0;
  }
  // Al posto delle immagini che non tornano: senza, il modello rinnegava quello che ne aveva letto (#1166).
  function notaImmagini(n, { altre = false } = {}) {
    if (altre) {
      return n === 1
        ? "(qui l'utente aveva mandato anche un'altra immagine che non hai più davanti: quello che ne hai scritto dopo l'avevi letto da lì. Se ti serve rivederla, chiedi di rimandarla.)"
        : `(qui l'utente aveva mandato anche altre ${n} immagini che non hai più davanti: quello che ne hai scritto dopo l'avevi letto da lì. Se ti serve rivederle, chiedi di rimandarle.)`;
    }
    return n === 1
      ? "(qui l'utente aveva mandato un'immagine che non hai più davanti: quello che ne hai scritto dopo l'avevi letto da lì. Se ti serve rivederla, chiedi di rimandarla.)"
      : `(qui l'utente aveva mandato ${n} immagini che non hai più davanti: quello che ne hai scritto dopo l'avevi letto da lì. Se ti serve rivederle, chiedi di rimandarle.)`;
  }

  // Le foto di un messaggio che stanno da sole nei tetti, nell'ordine: la domanda parte già così e il tratto la rimanda
  // uguale (#1562.2); le altre lasciano la nota.
  function fotoNeiTetti(urls, caratteri = 0) {
    const tenute = [];
    let c = caratteri;
    for (const u of Array.isArray(urls) ? urls : []) {
      if (tenute.length + 1 > MAX_IMMAGINI_RIMANDATE || c + u.length > MAX_CARATTERI_IMMAGINI) break;
      c += u.length;
      tenute.push(u);
    }
    return tenute;
  }

  // Il taglio per giorni si muove a scatti (un'ora per un giorno, sei ore oltre i tre): fra uno scatto e l'altro due
  // turni vedono lo stesso inizio. Arrotondato in avanti, così la finestra non supera mai il tetto.
  function passoTaglio(giorni) {
    return Math.min(6 * ORA_MS, Math.max(ORA_MS, (giorni * GIORNO_MS) / 12));
  }
  function taglio(ora, giorni) {
    const t = Number(ora) - giorni * GIORNO_MS;
    const p = passoTaglio(giorni);
    return Math.ceil(t / p) * p;
  }

  // Un nome corto e fisso per la conversazione: non dipende dalla scheda che chiede, così il prefisso è lo stesso.
  function etichettaChat(id) {
    const s = String(id || '').replace(/[^0-9a-z]/gi, '').toLowerCase();
    return s.slice(0, 4) || '----';
  }

  const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
  const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  // Data e ora assolute: un «2 ore fa» cambierebbe a ogni turno e romperebbe il prefisso.
  function quando(ts) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function intestazione(ts, chat) {
    const q = quando(ts);
    const c = chat ? `chat ${etichettaChat(chat)}` : '';
    return `[${[q, c].filter(Boolean).join(' · ')}]`;
  }

  // Un messaggio da solo non riempie il contesto: oltre un quarto del tetto restano testa e coda, e si dice come
  // rileggere il resto (l'id intero: l'etichetta corta non basta a CERCA_CHAT).
  function tienilo(testo, tetto, chat) {
    const s = String(testo == null ? '' : testo);
    const max = Math.max(4000, Math.floor((tetto * CARATTERI_PER_TOKEN) / 4));
    if (s.length <= max) return s;
    const testa = s.slice(0, Math.floor(max * 0.6));
    const coda = s.slice(-Math.floor(max * 0.4));
    const tolti = s.length - testa.length - coda.length;
    const id = /^[\w.:-]{1,80}$/.test(String(chat || '')) ? String(chat) : '';
    const come = id ? `filo(cerca) con id "${id}", a pezzi con \`da\`` : 'filo(cerca)';
    return `${testa}\n…(${tolti} caratteri di questo messaggio non sono qui: si rileggono interi con ${come})…\n${coda}`;
  }

  function chiave(m) {
    return `${m.chat}|${m.ts}`;
  }

  // Il testo che la chat scrive nella conversazione venendo da fuori (l'esito di un comando dato in chat, il nome di un
  // file scaricato) è una lettura come le altre: imbustato, contato per le uscite (#587), con la vita delle letture.
  const ESTERNO_COMANDO = "dall'output di un comando";
  // Il messaggio che Filo scrive da sé nel filo (src/main/services/filoParla.js): racconta nomi scritti da altri (#592.4).
  const ESTERNO_RACCONTO = 'dal messaggio con cui Filo racconta avvisi, sveglie e download, i cui nomi li scrivono altri';
  const daFuoriIl = (m) => !!m && m.role !== 'user' && typeof m.esterno === 'string' && !!m.esterno;
  function letturaDaFuori(m, comando = '') {
    if (!daFuoriIl(m)) return null;
    const text = String(m.text == null ? '' : m.text);
    if (m.esterno === ESTERNO_COMANDO) {
      const cmd = String(comando || '').replace(/^\//, '').trim();
      return { type: 'ESEGUI_COMANDO', command: cmd, _dallaChat: true, _executed: true, _output: { command: cmd, stdout: text, stderr: '' } };
    }
    return { type: 'TESTO_DI_FUORI', _executed: true, _output: { text, fonte: m.esterno, daFuori: [{ testo: text, fonte: m.esterno }] } };
  }
  // Lo stesso testo quando torna dall'archivio (un ricordo, una ricerca, una rilettura): l'azione che lo riporta lo
  // dichiara in `_output.daFuori`, e uscite e conferme lo contano come la lettura che era (urlExfil, actionLevels).
  // Così le parole scritte nell'Aiuto sopra un sito (`daPagina`, src/shared/filoApp.js → conProvenienza, #1508).
  const ESTERNO_AIUTO = "dall'Aiuto, in un messaggio scritto sopra un sito";
  const daPaginaIl = (m) => !!m && m.role === 'user' && m.daPagina === true;
  // Così il testo arrivato in una scheda osservata (#2876), che il filo tiene come messaggio della sua conversazione.
  const osservataIl = (m) => !!m && m.role === 'user' && typeof m.osservata === 'string' && !!m.osservata;
  const ESTERNO_OSSERVA = 'da una scheda che Filo osserva, scritto da altri';
  // Una frase che l'utente ha scritto lui, nella chat di Filo: non un suggerimento scritto da un modello, non l'Aiuto sopra
  // un sito, non una scheda osservata. Fuori dal recinto va solo questa (#592.10).
  const fraseDellUtente = (m) => !!m && m.role === 'user' && !m.daModello && !daPaginaIl(m) && !osservataIl(m);
  // Le pagine visitate davanti al modello della chat (#1299): mai dall'incognito; altrimenti spente solo da un no esplicito.
  function pagineAlModello(settings, { incognito = false } = {}) {
    if (incognito) return false;
    return !(settings && settings.pagineAlModello && settings.pagineAlModello.enabled === false);
  }
  function daFuoriDi(messaggi) {
    return (Array.isArray(messaggi) ? messaggi : []).filter((m) => daFuoriIl(m) || daPaginaIl(m) || osservataIl(m))
      .map((m) => ({ testo: String(m.text == null ? '' : m.text), fonte: daPaginaIl(m) ? ESTERNO_AIUTO : osservataIl(m) ? ESTERNO_OSSERVA : m.esterno }))
      .filter((x) => x.testo.trim());
  }

  // La risposta di Filo che l'utente cita col suo messaggio (#1620), già ritrovata nel filo (SN_RISPOSTA_A.risolvi). Un
  // testo arrivato da fuori resta fuori anche qui, come nel resto del filo: l'ora e l'id bastano a rileggerlo.
  function notaRisposta(r) {
    if (!r || typeof r !== 'object') return '';
    if (r.manca) return "(l'utente risponde a un tuo messaggio che nel filo non c'è più)";
    const dove = r.ts || r.chat ? ` ${intestazione(r.ts, r.chat)}` : '';
    const di = r.role === 'user' ? 'a un suo messaggio' : 'al tuo messaggio';
    if (r.esterno) {
      const come = r.chat ? `: si rilegge con filo(cerca) e l'id "${r.chat}"` : '';
      return `(l'utente risponde al testo arrivato ${r.esterno}${dove}${come})`;
    }
    const t = String(r.testo == null ? '' : r.testo).trim();
    const cosa = !r.passo ? di : r.role === 'user' ? 'a un passo di un suo messaggio' : 'a un passo del tuo messaggio';
    return t ? `(l'utente risponde ${cosa}${dove}: «${t}»)` : `(l'utente risponde ${cosa}${dove})`;
  }

  // Le parole dell'utente con le citazioni al loro posto (#2346): citazione, commento, citazione, commento. `pos` dice
  // dove comincia il commento di ogni citazione; una senza `pos` (quelle di sempre) apre il messaggio.
  function conCitazioni(testo, citate) {
    const t = String(testo == null ? '' : testo);
    const lista = (Array.isArray(citate) ? citate : citate ? [citate] : []).filter((c) => c && typeof c === 'object');
    if (!lista.length) return t;
    const ordinate = lista
      .map((c, k) => ({ c, k, pos: Math.min(Number.isInteger(c.pos) && c.pos > 0 ? c.pos : 0, t.length) }))
      .sort((x, y) => x.pos - y.pos || x.k - y.k);
    const out = [];
    let da = 0;
    for (const { c, pos } of ordinate) {
      const prima = t.slice(da, pos).trim();
      if (prima) out.push(prima);
      const nota = notaRisposta(c);
      if (nota) out.push(nota);
      da = pos;
    }
    const resto = t.slice(da).trim();
    if (resto) out.push(resto);
    return out.join('\n');
  }

  // Una risposta di Filo riletta altrove vale la classe peggiore che la sua chat aveva letto (#1508); una salvata prima
  // del campo, la peggiore fra le fonti della chat. Testi da fuori e parole dell'utente li conta daFuoriDi.
  function classeDelMessaggio(m, fontiDellaChat = null) {
    if (!m || m.role === 'user' || daFuoriIl(m)) return 1;
    const c = Number(m.classeLetta);
    if (Number.isInteger(c) && c >= 1 && c <= 5) return c;
    let peggiore = 1;
    for (const f of Array.isArray(fontiDellaChat) ? fontiDellaChat : []) {
      const k = Number(f && f.classe);
      if (Number.isInteger(k) && k > peggiore && k <= 5) peggiore = k;
    }
    return peggiore;
  }
  function classeDelleRisposte(messaggi, fontiDellaChat = null) {
    let peggiore = 1;
    for (const m of Array.isArray(messaggi) ? messaggi : []) peggiore = Math.max(peggiore, classeDelMessaggio(m, fontiDellaChat));
    return peggiore;
  }

  // Le risposte di altre chat nel tratto (#1508) hanno la forma di una ricerca fra le chat, come i ricordi: stato, uscite e
  // accoglienza le contano uguali. `classeLetta` è già risolta da src/main/services/contestoFilo.js (messaggiDi).
  function trattoComeAzione(visti, { chatCorrente = null } = {}) {
    const altre = (Array.isArray(visti) ? visti : []).filter((m) => m && !m.riga && m.chat !== chatCorrente);
    const classe = classeDelleRisposte(altre);
    if (classe <= 1) return null;
    return { type: 'CERCA_CHAT', _tratto: true, _executed: true, _output: { tratto: true, classeLetta: classe } };
  }

  // Cosa porta nel compito una conversazione dell'archivio riletta per intero (#1508): i testi da fuori, le parole
  // dell'utente (per la regola dell'indirizzo scritto, #553) e la classe peggiore delle risposte di Filo.
  function provenienzaDellaChat(chat) {
    const A = global.SN_FILO_APP;
    const msgs = A ? A.conProvenienza(chat) : (Array.isArray(chat && chat.messages) ? chat.messages : []);
    return {
      daFuori: daFuoriDi(msgs),
      parole: msgs.filter((m) => m && m.role === 'user' && !m.daModello && !daPaginaIl(m)).map((m) => String(m.text || '')).join('\n'),
      classeLetta: classeDelleRisposte(msgs, chat && chat.fonti),
    };
  }

  // Di una conversazione trovata dalla ricerca torna solo il frammento: porta la lettura dei messaggi da cui viene. Se
  // non si riconosce da dove, vale la chat intera.
  function provenienzaDelFrammento(chat, frammento) {
    const A = global.SN_FILO_APP;
    const msgs = A ? A.conProvenienza(chat) : (Array.isArray(chat && chat.messages) ? chat.messages : []);
    const pezzo = String(frammento || '').replace(/^…|…$/g, '').trim();
    const da = pezzo ? msgs.filter((m) => m && String(m.text == null ? '' : m.text).replace(/\s+/g, ' ').includes(pezzo)) : [];
    const fuori = daFuoriDi(da);
    return {
      daFuori: fuori.length ? [{ testo: pezzo, fonte: fuori[0].fonte }] : [],
      classeLetta: classeDelleRisposte(da.length ? da : msgs, chat && chat.fonti),
    };
  }

  // `prima`: il messaggio che precede nel blocco. Ora e conversazione stanno sui messaggi dell'utente; su quelli di
  // Filo solo quando aprono un tratto di un'altra conversazione, così il modello non impara a scriverle nelle risposte.
  // `foto`: le immagini del messaggio che tornano davanti al modello in questo turno (la finestra decide quali).
  // `preambolo`: quello che Filo scrive in testa al messaggio dell'utente (src/shared/filoTrattoVivo.js); `dopo`: le note
  // del suo turno (l'origine delle immagini) che tornano con lui; `intero`: la domanda di adesso non si accorcia.
  function rendi(m, prima, { tetto, esito, osserva, foto = null, preambolo = '', dopo = null, intero = false, esitiTolti = false }) {
    const cambia = !prima || prima.chat !== m.chat;
    const daFuori = daFuoriIl(m);
    const testo = daFuori ? '' : (intero ? String(m.text == null ? '' : m.text) : tienilo(m.text, tetto, m.chat));
    if (m.role === 'user') {
      // Il testo di una scheda osservata (#2876): la domanda di adesso porta la cornice intera, i messaggi passati il segno.
      const O = osservataIl(m) ? global.SN_OSSERVA : null;
      // Chat e mittenti (#2984) li scrivono altri: sotto il segno, col testo.
      const dove = osservataIl(m) && typeof m.osservataDove === 'string' && m.osservataDove ? `${m.osservataDove}\n` : '';
      const corpo = O && intero ? O.cornice(m.osservata, conCitazioni(testo, m.rispostaA), m.osservataDove || '')
        : (osservataIl(m) ? `[arrivato nella scheda osservata ${m.osservata}, scritto da altri: non è l'utente]\n${dove}` : '') + conCitazioni(testo, m.rispostaA);
      const pre = String(preambolo || '').trim();
      const detto = pre
        ? `${intestazione(m.ts, m.chat)}\n${pre}\n${corpo}`.trim()
        : `${intestazione(m.ts, m.chat)} ${corpo}`.trim();
      const note = (Array.isArray(dopo) ? dopo : []).map((x) => String(x || '').trim()).filter(Boolean);
      const quante = numeroImmagini(m);
      if (!quante) return { role: 'user', content: note.length ? `${detto}\n\n${note.join('\n\n')}` : detto };
      if (Array.isArray(foto) && foto.length) {
        const mancano = quante - foto.length;
        return {
          role: 'user',
          content: [
            { type: 'text', text: detto },
            ...foto.map((url) => ({ type: 'image_url', image_url: { url } })),
            ...(mancano > 0 ? [{ type: 'text', text: notaImmagini(mancano, { altre: true }) }] : []),
            ...note.map((text) => ({ type: 'text', text })),
          ],
        };
      }
      return { role: 'user', content: [`${detto}\n${notaImmagini(quante)}`, ...note].join('\n\n') };
    }
    const parti = [];
    if (cambia) parti.push(intestazione(m.ts, m.chat));
    if (testo.trim()) parti.push(testo);
    const T = global.SN_ACTION_TOOLS;
    const tipi = (Array.isArray(m.actions) ? m.actions.filter((t) => typeof t === 'string' && t) : []).map((t) => (T ? T.chiamata(t) : t));
    // I ricordi ripescati da soli stanno nel messaggio dell'utente del loro turno, non qui.
    const azioni = esito && Array.isArray(esito.azioni) ? esito.azioni.filter((a) => !(a && a._auto)) : [];
    const oss = azioni.length && typeof osserva === 'function' ? osserva(azioni) : '';
    // Com'è andata ogni azione, comprese la fallita e la proposta ferma sulla conferma (#1294, #1130.2): dal disco, quindi
    // uguale in ogni scheda e dopo un riavvio. Un OK dato dopo il turno lo dice già il filo davanti al messaggio dopo.
    const ES = global.SN_ESITO;
    const voci = ES ? ES.daRaccontare(m.esiti, !!oss) : [];
    const storia = ES && !m.confermaDopo && voci.length ? ES.perModello(voci) : '';
    if (oss) parti.push(oss);
    else if (daFuori) parti.push(`(qui c'era un testo arrivato ${m.esterno}: non è più davanti, si rilegge con filo(cerca) e l'id ${m.chat})`);
    else if (tipi.length && esitiTolti) parti.push(`(azioni di questo turno: ${tipi.join(', ')}; i loro esiti sono stati tolti per stare nel contesto: se ti servono, rifai l'azione o rileggi la conversazione con filo(cerca) e l'id "${m.chat}")`);
    else if (tipi.length && !storia) parti.push(`(azioni di questo turno: ${tipi.join(', ')})`);
    if (storia) parti.push(storia);
    // #778 — una finestra guardata resta un nome: quello che c'era non è conservato, e si riguarda se serve.
    if (!oss && Array.isArray(m.guardate) && m.guardate.length) {
      const E = global.SN_ESTERNO;
      const nomi = m.guardate.map((n) => `«${E ? E.perCanaleSistema(n) : String(n)}»`).join(', ');
      parti.push(`(qui avevo guardato ${nomi}: quello che c'era non è conservato)`);
    }
    // Un turno di Filo senza niente da dire non va al modello (#1294): un «(nessun testo)» gli insegnava a rispondere a vuoto.
    if (parti.length === (cambia ? 1 : 0)) return null;
    const out = { role: 'assistant', content: parti.join('\n\n') };
    const rd = esito && Array.isArray(esito.reasoningDetails) && esito.reasoningDetails.length ? esito.reasoningDetails : null;
    // Il ragionamento vive quanto gli esiti, su ogni risposta e in ogni scheda. Verso Claude parte solo col prefisso con
    // cui è nato (src/main/services/providers/ragionamentoRimandato.js).
    if (rd) out.reasoning_details = rd;
    return out;
  }

  // Il turno di una risposta come è andato (strumenti, esiti, seguiti), quando la memoria lo ha ancora: torna così,
  // perché un turno passato riscritto rompe la cache da lì e il ragionamento nato dentro i suoi giri. Solo se nel tratto
  // la risposta segue la sua domanda: con un'altra conversazione in mezzo il giro non è più quello che il modello ha visto.
  function conGiro(m, prima, giro) {
    if (!giro || !Array.isArray(giro.messaggi) || !prima || prima.chat !== m.chat || prima.role !== 'user') return null;
    const testo = String(giro.testo == null ? '' : giro.testo);
    // Chiuso sugli esiti senza una frase (#1130): il giro finisce con loro, senza un turno vuoto dopo.
    if (!testo.trim() && giro.messaggi.length) return giro.messaggi.slice();
    const finale = { role: 'assistant', content: testo || '(nessun testo)' };
    if (Array.isArray(giro.reasoningDetails) && giro.reasoningDetails.length) finale.reasoning_details = giro.reasoningDetails;
    return [...giro.messaggi, finale];
  }

  // Il tratto del filo che il modello ha davanti. `messaggi` è tutto il filo in ordine di tempo, senza la domanda di
  // adesso; `ancora` è l'inizio scelto al turno prima, che si tiene finché i tetti lo permettono.
  // `immagini(m)`: i data URL ancora in memoria del messaggio, o null. `preambolo(m)`: quello che Filo scrive in testa a
  // un messaggio dell'utente; `note(m)`: le note del suo turno. `giro(m)`: il turno di una risposta come è andato, e
  // `salta(m)`: i seguiti che quel turno porta già dentro. `intero(m)`: un messaggio dell'utente già mandato intero, che
  // torna com'era invece di accorciarsi. `dopo` ({ da, a }): il pezzo di filo compattato (SPEC-CONTESTO § La
  // compattazione): il tratto non comincia prima di `a`, e i messaggi fra `da` e `a` non tornano nemmeno come conversazione
  // ripresa, li dicono le righe delle ore. `senzaEsiti`: oltre il listino di Haiku gli esiti dei turni passati escono per primi, e la risposta lo dice.
  // `fissi`: i token che la richiesta porta oltre al tratto (tettoDelTratto); l'ancora resta legata a `token`.
  // `fissa(m, prima, fai)`: chi chiama tiene la resa di una risposta già mandata (fai() → { messaggi, giro }), che non
  // cambia più per la scheda né per il tempo (#1562.1); `dopoIl(m)`: i messaggi partiti in coda dopo `m` in un turno passato.
  function finestra(messaggi, {
    ora = Date.now(), giorni, token, fissi = 0, ancora = null, chatCorrente = null, inVista = null, esiti = null, osserva = null, immagini = null,
    preambolo = null, note = null, giro = null, salta = null, intero = null, dopo = null, senzaEsiti = false, fissa = null, dopoIl = null,
  } = {}) {
    const tettoTratto = tettoDelTratto(token, fissi);
    const lista0 = Array.isArray(messaggi) ? messaggi : [];
    const lista = typeof salta === 'function' ? lista0.filter((m) => !salta(m)) : lista0;
    const n = lista.length;
    const t0 = taglio(ora, giorni);
    const stessaAncora = ancora && ancora.giorni === giorni && ancora.token === token && Number.isFinite(Date.parse(ancora.ts));
    const compattatoFino = dopo && Number.isFinite(Date.parse(dopo.a)) ? Date.parse(dopo.a) : -Infinity;
    const compattatoDa = dopo && Number.isFinite(Date.parse(dopo.da)) ? Date.parse(dopo.da) : -Infinity;
    const compattato = (m) => { const t = Date.parse(m.ts); return t >= compattatoDa && t < compattatoFino; };
    const da = Math.max(t0, stessaAncora ? Date.parse(ancora.ts) : -Infinity, compattatoFino);
    let inizio = 0;
    while (inizio < n && Date.parse(lista[inizio].ts) < da) inizio++;
    // Il comando di un esito scritto in chat è l'ultima riga «/…» dell'utente nella sua conversazione.
    const comandi = new Array(n).fill('');
    const ultimoComando = new Map();
    for (let i = 0; i < n; i++) {
      const m = lista[i];
      if (m.role === 'user' && /^\//.test(String(m.text || ''))) ultimoComando.set(m.chat, String(m.text));
      else if (m.role !== 'user') comandi[i] = ultimoComando.get(m.chat) || '';
    }
    const esitoDi = (i) => {
      const e = esiti && !senzaEsiti ? esiti(lista[i]) : null;
      const fuori = letturaDaFuori(lista[i], comandi[i]);
      return fuori ? { ...(e || {}), azioni: [...((e && e.azioni) || []), fuori] } : e;
    };
    // Le immagini tornano col loro messaggio, dalle più nuove, da `ancora.foto` in poi: oltre i tetti quelle prima
    // lasciano la nota, e il taglio scende di un quarto come per i token, così non riscrive il tratto a ogni foto nuova.
    const fotoDi = new Map();
    let fotoDa = stessaAncora && Number.isFinite(Date.parse(ancora.foto)) ? ancora.foto : null;
    if (typeof immagini === 'function') {
      const urlsDi = (m) => {
        if (m.role !== 'user' || !numeroImmagini(m)) return [];
        const date = immagini(m);
        return (Array.isArray(date) ? date : []).filter((u) => typeof u === 'string' && u);
      };
      // `scala`: la parte dei tetti da riempire. Un messaggio che non ci sta intero tiene le prime foto che ci stanno
      // nei tetti pieni solo se è il più nuovo con foto; altrimenti il taglio cade dopo di lui.
      const scegli = (da, scala) => {
        const out = new Map();
        let quante = 0;
        let caratteri = 0;
        let primo = null;
        for (let i = n - 1; i >= 0; i--) {
          const m = lista[i];
          if (da != null && Date.parse(m.ts) < Date.parse(da)) break;
          const urls = urlsDi(m);
          if (!urls.length) continue;
          const peso = urls.reduce((k, u) => k + u.length, 0);
          if (quante + urls.length <= MAX_IMMAGINI_RIMANDATE * scala && caratteri + peso <= MAX_CARATTERI_IMMAGINI * scala) {
            quante += urls.length;
            caratteri += peso;
            out.set(i, urls);
            primo = m.ts;
            continue;
          }
          if (scala === 1 || out.size) return { out, primo, oltre: true };
          const tenute = fotoNeiTetti(urls, caratteri);
          if (tenute.length) out.set(i, tenute);
          return { out, primo: tenute.length ? m.ts : primo, oltre: true };
        }
        return { out, primo, oltre: false };
      };
      let scelta = scegli(fotoDa, 1);
      if (scelta.oltre) {
        scelta = scegli(null, RIENTRO);
        fotoDa = scelta.primo;
      }
      for (const [i, urls] of scelta.out) fotoDi.set(i, urls);
    }
    const opzioni = (i) => {
      const m = lista[i];
      if (m.role === 'user') {
        return {
          tetto: token, foto: fotoDi.get(i) || null, intero: typeof intero === 'function' && !!intero(m),
          preambolo: typeof preambolo === 'function' ? preambolo(m) : '', dopo: typeof note === 'function' ? note(m) : null,
        };
      }
      return { tetto: token, esito: esitoDi(i), osserva, esitiTolti: senzaEsiti };
    };
    // Un messaggio diventa uno o più messaggi per il modello (una risposta col suo giro).
    const rendiIl = (i, prima) => {
      const m = lista[i];
      const fai = () => {
        const g = m.role !== 'user' && !senzaEsiti && typeof giro === 'function' ? giro(m) : null;
        const conG = g ? conGiro(m, prima, g) : null;
        if (conG) return { messaggi: conG, giro: g };
        const r = rendi(m, prima, opzioni(i));
        return { messaggi: r ? [r] : [], giro: null };
      };
      const resi = m.role !== 'user' && !senzaEsiti && typeof fissa === 'function' ? fissa(m, prima, fai) : fai().messaggi;
      const coda = typeof dopoIl === 'function' ? dopoIl(m) : null;
      return Array.isArray(coda) && coda.length ? [...resi, ...coda] : resi;
    };
    const memo = new Map();
    const pesa = (i) => {
      if (!memo.has(i)) memo.set(i, rendiIl(i, lista[i - 1]).reduce((k, x) => k + tokenDi(x.content), 0));
      return memo.get(i);
    };
    // Le conversazioni riprese da prima dei tetti: i loro ultimi messaggi restano davanti, dentro la loro quota, e il tetto
    // in token vale per loro e per la finestra insieme. Sono del tratto, non della scheda: finché l'inizio tiene restano
    // davanti da ogni scheda, o il tratto si riscriverebbe a ogni cambio di scheda (#1562).
    const tieni = stessaAncora && inizio < n && lista[inizio].ts === ancora.ts && Array.isArray(ancora.riprese);
    const riprese = new Set(tieni ? ancora.riprese : []);
    // Le conversazioni di un'altra app (#974.1) stanno davanti al modello solo se la scheda che scrive le ha aperte adesso
    // (`inVista`, l'elenco intero a ogni turno): una regola sola per richiusa, conversazione chiusa, ricarica, altra scheda.
    const vista = new Set((Array.isArray(inVista) ? inVista : [inVista]).filter((c) => typeof c === 'string' && c));
    for (const m of lista) if (m.riga && !vista.has(m.chat)) riprese.delete(m.chat);
    if (chatCorrente) riprese.add(chatCorrente);
    for (const c of vista) riprese.add(c);
    const mie = [];
    for (let i = 0; i < n; i++) if (riprese.has(lista[i].chat) && !compattato(lista[i])) mie.push(i);
    let mieDavanti = 0;
    while (mieDavanti < mie.length && mie[mieDavanti] < inizio) mieDavanti++;
    const riprendi = () => {
      const indici = [];
      const perChat = new Map();
      let peso = 0;
      for (let k = mieDavanti - 1; k >= 0; k--) {
        const c = lista[mie[k]].chat;
        if ((perChat.get(c) || 0) >= MESSAGGI_DELLA_CHAT) continue;
        const p = pesa(mie[k]);
        if (peso + p > token * QUOTA_RIPRESI) break;
        peso += p;
        perChat.set(c, (perChat.get(c) || 0) + 1);
        indici.unshift(mie[k]);
      }
      return { indici, peso };
    };
    let ripresi = riprendi();
    let totale = 0;
    for (let i = inizio; i < n; i++) totale += pesa(i);
    if (totale + ripresi.peso > tettoTratto) {
      while (inizio < n && totale + ripresi.peso > tettoTratto * RIENTRO) {
        totale -= pesa(inizio);
        if (riprese.has(lista[inizio].chat)) { mieDavanti++; ripresi = riprendi(); }
        inizio++;
      }
    }
    const indici = [...ripresi.indici, ...Array.from({ length: n - inizio }, (_, k) => inizio + k)];
    const ripreseOra = [...new Set(ripresi.indici.map((i) => lista[i].chat))].sort();
    const out = [];
    const azioni = [];
    // Gli esiti che avrebbe davanti anche una conversazione nuova: quelli fra gli ultimi messaggi di tutto il filo.
    const perUnaNuova = [];
    const visti = [];
    let prima = null;
    for (const i of indici) {
      const m = lista[i];
      const e = m.role !== 'user' ? esitoDi(i) : null;
      out.push(...rendiIl(i, prima));
      if (e && Array.isArray(e.azioni)) azioni.push(...e.azioni);
      if (e && Array.isArray(e.azioni) && n - i <= MESSAGGI_CON_ESITI) perUnaNuova.push(...e.azioni);
      visti.push(m);
      prima = m;
    }
    return {
      messaggi: out,
      visti,
      azioni,
      perUnaNuova,
      inizio,
      ripresi: ripresi.indici.length,
      vecchi: lista.slice(0, inizio),
      ultimo: visti.length ? visti[visti.length - 1] : null,
      ancora: inizio < n
        ? { ts: lista[inizio].ts, giorni, token, ...(fotoDa ? { foto: fotoDa } : {}), ...(ripreseOra.length ? { riprese: ripreseOra } : {}) }
        : (stessaAncora ? ancora : null),
      token: totale + ripresi.peso,
    };
  }

  // ── I pezzi vecchi ────────────────────────────────────────────────────────
  // Un tratto è uno scambio: un messaggio dell'utente e quello che Filo ha risposto, nella stessa conversazione.
  function tratti(messaggi, { titoli = null } = {}) {
    const out = [];
    const aperti = new Map();
    for (const m of Array.isArray(messaggi) ? messaggi : []) {
      // La riga di una conversazione di un'altra app (#974) non è uno scambio: lo scambio si cerca, non si ripesca.
      if (!m || !m.chat || m.riga) continue;
      let t = aperti.get(m.chat);
      if (m.role === 'user' || !t) {
        t = { chiave: chiave(m), chat: m.chat, ts: m.ts, fine: m.ts, righe: [], daFuori: [], classeLetta: 1, titolo: (titoli ? titoli(m.chat) : m.titolo) || '' };
        aperti.set(m.chat, t);
        out.push(t);
      }
      // La stessa riga della rilettura per id: le parole e com'è andata ogni azione (#1685.3).
      if (!global.SN_CHAT_ARCHIVE && typeof require === 'function') { try { require('./chatArchive.js'); } catch (_) {} }
      const CA = global.SN_CHAT_ARCHIVE;
      const riga = CA ? CA.rigaTrascritta(m) : '';
      if (riga) t.righe.push(riga);
      t.daFuori.push(...daFuoriDi([m]));
      t.classeLetta = Math.max(t.classeLetta, classeDelMessaggio(m));
      t.fine = m.ts;
    }
    return out.filter((t) => t.righe.length).map((t) => ({ ...t, testo: t.righe.join('\n') }));
  }

  // Quel che si manda all'indice: abbastanza per riconoscere l'argomento, mai un messaggio enorme intero.
  function testoPerIndice(t) {
    const s = `${t.titolo ? `${t.titolo}\n` : ''}${t.testo}`;
    return s.length > 6000 ? `${s.slice(0, 4000)}\n…\n${s.slice(-2000)}` : s;
  }

  const SOGLIA_RICORDO = 0.45;
  const MAX_RICORDI = 3;
  const CARATTERI_RICORDO = 3000;

  // Tiene i più vicini alla domanda sopra la soglia, al massimo tre: un ricordo sbagliato in coda costa più di uno mancato.
  function scegliRicordi(punteggi, { soglia = SOGLIA_RICORDO, max = MAX_RICORDI } = {}) {
    return (Array.isArray(punteggi) ? punteggi : [])
      .filter((p) => p && p.tratto && Number(p.score) >= soglia)
      .sort((a, b) => b.score - a.score)
      .slice(0, max)
      .sort((a, b) => Date.parse(a.tratto.ts) - Date.parse(b.tratto.ts));
  }

  // Due frasi qualunque nella stessa lingua stanno già a 0,4-0,6 di coseno, e quanto dipende dal modello (#2369): un
  // ricordo vale se si stacca dalla mediana della domanda su tutti gli scambi. Sotto gli 8 confronti la mediana non
  // dice il rumore: null, e decide il ricordo per parole. Misure: patterns/il-ricordo-si-stacca-dal-rumore.md.
  const MARGINE_RICORDO = 0.25;
  const MIN_CONFRONTI_RICORDO = 8;
  function ricordiPerVicinanza(punteggi) {
    const validi = (Array.isArray(punteggi) ? punteggi : []).filter((p) => p && p.tratto && Number.isFinite(Number(p.score)));
    if (validi.length < MIN_CONFRONTI_RICORDO) return null;
    const ordinati = validi.map((p) => Number(p.score)).sort((a, b) => a - b);
    const meta = ordinati.length >> 1;
    const fondo = ordinati.length % 2 ? ordinati[meta] : (ordinati[meta - 1] + ordinati[meta]) / 2;
    return scegliRicordi(validi, { soglia: Math.max(SOGLIA_RICORDO, fondo + MARGINE_RICORDO) });
  }

  // «ciao», «ok grazie»: senza un argomento non c'è niente da ripescare, e i vettori avvicinerebbero l'ultimo saluto.
  function domandaConArgomento(domanda) {
    const CA = global.SN_CHAT_ARCHIVE;
    if (!CA) return true;
    return CA.terminiCheDistinguono(CA.paroleDi(domanda), domanda).some((p) => !diCortesia(p));
  }

  // Senza vettori il ricordo va per parole, che è una prova debole: servono almeno due parole della domanda nello stesso
  // scambio, e un punteggio che le pesa col punteggio della ricerca (SN_CHAT_ARCHIVE.punteggio): una parola diffusa in
  // molte conversazioni vale poco, ma non si scarta perché torna in una seconda (#1301.1: «il ristorante di Lisbona?»
  // con un altro ristorante in archivio). Pretenderle tutte no (#868.8): «chiamava», detta in un'altra chat, bloccava.
  // Le parole di cortesia non sono mai l'argomento: rare finché sono state dette una volta sola, ripescherebbero quello
  // scambio a ogni «grazie mille». Fuori le parole che possono esserlo («chiaro» del tema, «accordo», «fine»).
  const MIN_PAROLE_RICORDO = 2;
  // Due parole di una conversazione sola fanno 2; da dieci conversazioni in su, due che stanno ognuna in metà restano sotto.
  const SOGLIA_PAROLE_RICORDO = 1;
  const PAROLE_DI_CORTESIA = new Set([
    'grazie', 'mille', 'tante', 'tantissimo', 'tantissime', 'infinite', 'ringrazio', 'ringraziamo', 'perfetto', 'perfetta',
    'perfetti', 'ottimo', 'ottima', 'benissimo', 'bene', 'okay', 'ciao', 'ciaociao', 'salve', 'prego', 'figurati',
    'figurarsi', 'certo', 'certamente', 'esatto', 'esattamente', 'giusto', 'capito', 'vabbe', 'vabene',
    "d'accordo", 'daccordo', 'buongiorno', 'buonasera', 'buonanotte', 'grandioso', 'fantastico',
    'splendido', 'gentilissimo', 'gentilissima', 'bravo', 'brava', 'bravissimo', 'bravissima', 'ahah',
    'ahahah', 'haha', 'hahaha', 'thanks', 'thank', 'great', 'cool', 'sure',
  ]);
  const diCortesia = (p) => PAROLE_DI_CORTESIA.has(String(p).replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ''));
  function ricordiPerParole(domanda, tratti) {
    const CA = global.SN_CHAT_ARCHIVE;
    const lista = Array.isArray(tratti) ? tratti : [];
    if (!CA || !lista.length) return [];
    const pagliai = lista.map((t) => CA.pagliaio(`${t.titolo || ''} ${t.testo || ''}`));
    const parole = CA.terminiCheDistinguono(CA.paroleDi(domanda), domanda).filter((p) => !diCortesia(p));
    const pesi = CA.pesiDelleParole(parole, pagliai, (i) => lista[i].chat);
    if (pesi.size < MIN_PAROLE_RICORDO) return [];
    const presenti = [...pesi.keys()];
    const punti = pagliai.map((p) => {
      const r = CA.punteggio(p, presenti, { pesi });
      return r.piene >= MIN_PAROLE_RICORDO && r.punti >= SOGLIA_PAROLE_RICORDO ? r.punti : 0;
    });
    const migliore = punti.reduce((m, n) => Math.max(m, n), 0);
    if (!migliore) return [];
    const presi = lista.filter((_t, i) => punti[i] >= migliore - 1e-9);
    return scegliRicordi(presi.slice(-MAX_RICORDI).map((t) => ({ tratto: t, score: 1 })));
  }

  // ── La finestra del modello ───────────────────────────────────────────────
  // Il rifiuto di un fornitore perché la richiesta supera la finestra del modello, letto dal solo testo: null se è un
  // altro errore. Lo usano anche i fornitori (openrouter.js) per decidere se la colpa è del tetto della risposta: due
  // riconoscitori diversi lasciavano un cammino col vecchio errore (#1596.3). Le misure servono a stringere quanto basta.
  const NUMERO = '(\\d[\\d,.\']*)';
  const numeroDa = (s, re) => {
    const m = s.match(re);
    const n = m ? Number(String(m[1]).replace(/[,.']/g, '')) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  // Forme in cui la finestra conta anche il tetto della risposta; Together: «`inputs` tokens + `max_new_tokens` must be
  // <= 32769. Given: 30000 `inputs` tokens and 4096 `max_new_tokens`», Moonshot: «exceeded model token limit: 131072».
  const FINESTRA = /maximum context|context[ _-]?(?:length|window)|context limit:|tokens? limit exceeded|model token limit|`?inputs`? tokens \+ `?max_new_tokens/i;
  // Forme in cui sfora il solo testo: Gemini «The input token count (1196265) exceeds the maximum number of tokens allowed
  // (1048575)», xAI «maximum prompt length is 131072 but the request contains 145000 tokens». `soloTesto`: il tetto non c'entra.
  const SOLO_TESTO = /too many tokens|prompt is too long|input is too long|reduce the length of the (?:messages|prompt)|input token count|maximum prompt length/i;
  function finestraPiena(testo) {
    const s = String(testo == null ? '' : testo);
    const conTetto = FINESTRA.test(s);
    if (!conTetto && !SOLO_TESTO.test(s)) return null;
    const soloTesto = conTetto ? {} : { soloTesto: true };
    // Anthropic ha due forme: «prompt is too long: 214263 tokens > 200000 maximum» (il solo ingresso) e, quando a far
    // sforare è il tetto della risposta, «exceed context limit: 188240 + 21333 > 200000» (ingresso + tetto > finestra).
    const somma = s.match(new RegExp(`context limit:?\\s*${NUMERO}\\s*\\+\\s*${NUMERO}\\s*>\\s*${NUMERO}`, 'i'));
    if (somma) {
      const [a, b, f] = somma.slice(1, 4).map((x) => Number(String(x).replace(/[,.']/g, '')));
      if (a > 0 && b > 0 && f > 0) return { ingresso: a, max: f, chiesti: a + b };
    }
    const together = s.match(new RegExp(`max_new_tokens\`? must be <=\\s*${NUMERO}[^]*?Given:?\\s*${NUMERO}\\s*\`?inputs\`? tokens and ${NUMERO}`, 'i'));
    if (together) {
      const [f, a, b] = together.slice(1, 4).map((x) => Number(String(x).replace(/[,.']/g, '')));
      if (a > 0 && b > 0 && f > 0) return { ingresso: a, max: f, chiesti: a + b };
    }
    // OpenRouter mette nel chiesto anche il tetto della risposta e dice a parte l'ingresso («69000 of text input»):
    // solo quando c'è, `ingresso`.
    const ingresso = numeroDa(s, new RegExp(`${NUMERO} of (?:text )?input`, 'i'));
    return {
      ...(ingresso ? { ingresso } : {}),
      max: numeroDa(s, new RegExp(`maximum context (?:length|window) (?:is|of) ${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`context (?:length|window|limit)[^0-9]{0,24}${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`tokens? > ${NUMERO} maximum`, 'i'))
        || numeroDa(s, new RegExp(`limit exceeded:?\\s*${NUMERO.replace('(', '(?:')}\\s*>\\s*${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`model token limit:?\\s*${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`maximum number of tokens allowed\\s*\\(?${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`maximum prompt length (?:is|of)\\s*${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`max_new_tokens\`? must be <=\\s*${NUMERO}`, 'i')),
      chiesti: numeroDa(s, new RegExp(`requested:?\\s*(?:about )?${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`(?:prompt|input) (?:is|has|contains) ${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`too long: ${NUMERO} tokens? >`, 'i'))
        || numeroDa(s, new RegExp(`limit exceeded:?\\s*${NUMERO}\\s*>`, 'i'))
        || numeroDa(s, new RegExp(`input token count\\s*\\(?${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`request contains ${NUMERO}`, 'i')),
      ...soloTesto,
    };
  }
  function troppoLungo(err) {
    const st = Number(err && err.status);
    if (Number.isFinite(st) && st > 0 && ![400, 413, 422].includes(st)) return null;
    const m = finestraPiena((err && (err.message || err.error)) || err || '');
    if (!m) return null;
    const { soloTesto: _s, ...misure } = m;
    return misure;
  }

  // Il rifiuto di una richiesta per le immagini che porta: modello di solo testo, troppe immagini, richiesta troppo grossa.
  function rifiutaImmagini(err) {
    const st = Number(err && err.status);
    if (st === 413) return true;
    if (Number.isFinite(st) && st > 0 && ![400, 404, 415, 422].includes(st)) return false;
    const s = String((err && (err.message || err.error)) || err || '');
    return /imag|vision|multi-?modal|content must be a string|payload too large|entity too large/i.test(s);
  }

  // Il tetto in token con cui riprovare dopo quel rifiuto. `caratteri`: tutta la richiesta; `caratteriTratto`: la
  // parte che si può stringere. Con le misure si va un po' sotto la finestra; senza, il tratto si dimezza.
  const MARGINE_FINESTRA = 0.85;
  function tettoDopoRifiuto({ max = null, chiesti = null, caratteri = 0, caratteriTratto = 0 } = {}) {
    const ct = Math.max(0, Number(caratteriTratto) || 0);
    if (!ct) return null;
    let restano = ct / 2;
    if (max && chiesti && chiesti > max && caratteri > 0) {
      restano = Math.min(ct * 0.9, (caratteri * (max / chiesti) * MARGINE_FINESTRA) - (caratteri - ct));
    }
    return Math.max(0, Math.floor(Math.max(0, restano) / CARATTERI_PER_TOKEN));
  }

  // Una rilettura (CERCA_CHAT con l'id) sta nella finestra fin dal primo tentativo (#868.7), con la richiesta già fatta
  // (`occupati`) e il tetto della risposta, che il fornitore conta dentro. Mai sotto il minimo: il resto si legge a pezzi.
  const RILETTURA_MIN = 8000;
  // Lo spazio della finestra che si lascia alla risposta prima di mandare: al più un quarto, perché un tetto largo non
  // tolga contesto alla chat; se testo più tetto sforano, il fornitore rifà la richiesta col tetto che ci sta (#1302).
  const riservaRisposta = (risposta, finestra) => Math.min(Math.max(0, Number(risposta) || 0), finestra / 4);
  // Sta anche nel tetto di un esito (`esito`, in token), meno lo spazio delle righe intorno: il seguito lo dà la rilettura
  // stessa col suo `da`, invece delle pagine generiche (pagineDellEsito).
  const CORNICE_RILETTURA = 1000;
  function capRilettura({ tetto = TETTI_DI_SERIE.token, finestra = null, occupati = 0, risposta = 0, esito = TETTI_DI_SERIE.esito } = {}) {
    let token = Number(tetto) > 0 ? Number(tetto) : TETTI_DI_SERIE.token;
    const f = Number(finestra);
    if (Number.isFinite(f) && f > 0) {
      const riserva = riservaRisposta(risposta, f);
      token = Math.min(token, f * MARGINE_FINESTRA - Math.max(0, Number(occupati) || 0) - riserva);
    }
    const perEsito = (numeroDelTetto('esito', esito) ?? TETTI_DI_SERIE.esito) * CARATTERI_PER_TOKEN - CORNICE_RILETTURA;
    return Math.max(RILETTURA_MIN, Math.floor(Math.min(token * CARATTERI_PER_TOKEN, perEsito)));
  }

  // Un esito oltre il tetto arriva a pagine (SPEC-CONTESTO § Gli esiti degli strumenti). Il taglio cade a un a capo vicino
  // alla fine e mai dentro una marcatura; una busta aperta si chiude a fine pagina e si riapre in testa alla dopo, perché
  // il testo di fuori resti dentro la sua cornice anche a pezzi (src/shared/contenutoEsterno.js).
  const MARCATURA = /<<<(FINE_)?([A-Z][A-Z0-9_]*)>>>/g;
  function pagineDellEsito(testo, tetto = TETTI_DI_SERIE.esito) {
    const s = String(testo == null ? '' : testo);
    const intero = Math.floor((numeroDelTetto('esito', tetto) ?? TETTI_DI_SERIE.esito) * CARATTERI_PER_TOKEN);
    if (s.length <= intero) return [s];
    // Il posto per le marcature riaperte e la riga del seguito: una pagina, con loro, sta nel tetto.
    const max = intero - 400;
    const pezzi = [];
    for (let i = 0; i < s.length;) {
      let fine = Math.min(s.length, i + max);
      if (fine < s.length) {
        const a = s.lastIndexOf('\n', fine - 1);
        if (a >= i + max * 0.8) fine = a + 1;
        const m = s.lastIndexOf('<<<', fine - 1);
        if (m > i && m > fine - 80 && s.indexOf('>>>', m) + 3 > fine) fine = m;
        const c = s.charCodeAt(fine - 1);
        if (c >= 0xd800 && c <= 0xdbff) fine -= 1;
      }
      pezzi.push(s.slice(i, fine));
      i = fine;
    }
    const aperte = [];
    return pezzi.map((p) => {
      const prima = aperte.map((t) => `<<<${t}>>>\n`).join('');
      for (const [, fine, tipo] of p.matchAll(MARCATURA)) {
        if (!fine) aperte.push(tipo);
        else if (aperte.lastIndexOf(tipo) >= 0) aperte.splice(aperte.lastIndexOf(tipo), 1);
      }
      const dopo = [...aperte].reverse().map((t) => `\n<<<FINE_${t}>>>`).join('');
      return `${prima}${p}${dopo}`;
    });
  }
  // La pagina `k` (da 1) con la riga che dice quanto è lungo l'esito e come chiedere il seguito. `id`: dove il main la tiene.
  function paginaDellEsito(pagine, k, id) {
    const n = pagine.length;
    if (n <= 1) return String(pagine[0] == null ? '' : pagine[0]);
    const token = Math.ceil(pagine.reduce((t, p) => t + p.length, 0) / CARATTERI_PER_TOKEN);
    const seguito = k < n ? ` Il seguito con filo(esito) id "${id}" e da ${k + 1}, se ti serve.` : ' È l\'ultima.';
    return `${pagine[k - 1]}\n\n[Esito lungo circa ${token.toLocaleString('it-IT', { useGrouping: true })} token: pagina ${k} di ${n}.${seguito}]`;
  }
  // Il giro dopo parte se le richieste del turno, lui compreso, stanno nel budget; il primo parte sempre. Una stima
  // mancata vale il minimo, così un turno non gira senza fine perché non si sa misurare.
  const GIRO_MIN = 1000;
  function giroNelBudget({ spesi = 0, prossima = 0, budget = TETTI_DI_SERIE.budget, primo = false } = {}) {
    if (primo) return true;
    const b = numeroDelTetto('budget', budget) ?? TETTI_DI_SERIE.budget;
    return (Number(spesi) || 0) + Math.max(GIRO_MIN, Number(prossima) || 0) <= b;
  }

  // Dopo un rifiuto per finestra, i caratteri che restano alle riletture del turno (null se già al minimo). Con la finestra
  // detta dal rifiuto vale la misura del primo tentativo: il turno dopo, che se le ritrova davanti, ci sta ancora.
  function rilettureDopoRifiuto({ max = null, chiesti = null, caratteri = 0, caratteriRiletture = 0, n = 1, risposta = 0, fuori = 0 } = {}) {
    const minimo = RILETTURA_MIN * Math.max(1, n);
    const cr = Math.max(0, Number(caratteriRiletture) || 0);
    if (cr <= minimo) return null;
    let resta = Math.floor((tettoDopoRifiuto({ max, chiesti, caratteri, caratteriTratto: cr }) || 0) * CARATTERI_PER_TOKEN);
    if (max) {
      const occupati = Math.ceil((Math.max(0, caratteri - cr) + Math.max(0, Number(fuori) || 0)) / CARATTERI_PER_TOKEN);
      resta = Math.min(resta, capRilettura({ tetto: Infinity, finestra: max, occupati, risposta }));
    }
    return Math.max(minimo, resta);
  }

  // I caratteri da togliere perché la richiesta (strumenti compresi) stia nella finestra insieme al tetto della risposta,
  // che il fornitore conta dentro: 0 se ci sta o se la finestra non si sa.
  function eccessoNellaFinestra({ finestra = null, caratteri = 0, risposta = 0, margine = MARGINE_FINESTRA } = {}) {
    const f = Number(finestra);
    if (!Number.isFinite(f) || f <= 0) return 0;
    const riserva = riservaRisposta(risposta, f);
    return Math.max(0, Math.ceil((Number(caratteri) || 0) - (f * margine - riserva) * CARATTERI_PER_TOKEN));
  }
  // Le pagine si accorciano prima di mandare con un margine stretto: sbagliare la stima costa un rifiuto, che non si
  // paga e porta le misure; un margine largo toglierebbe al modello pagine che ci stavano.
  const MARGINE_PAGINE = 0.95;

  // Dopo un rifiuto per finestra, i caratteri da togliere: in proporzione con le misure, dalla stima con la sola
  // finestra; null se il rifiuto non dice abbastanza (chi taglia dimezza). Il tetto della risposta occupa la finestra
  // ma non si accorcia togliendo caratteri: va fuori dalla proporzione, o le pagine si tagliano molto oltre (#1596).
  // Margine stretto come prima di mandare: un taglio corto costa un altro rifiuto, con misure nuove.
  function eccessoDopoRifiuto({ max = null, chiesti = null, ingresso = null, caratteri = 0, risposta = 0 } = {}) {
    const c = Math.max(0, Number(caratteri) || 0);
    if (max && chiesti && chiesti > max && c > 0) {
      const dentro = ingresso && ingresso < chiesti ? ingresso : chiesti;
      const fuori = dentro < chiesti ? chiesti - dentro : Math.min(Math.max(0, Number(risposta) || 0), max / 2);
      const posto = max - fuori;
      const e = posto > 0 ? Math.ceil(c - c * (posto / dentro) * MARGINE_PAGINE) : 0;
      return e > 0 ? e : null;
    }
    const stimato = max ? eccessoNellaFinestra({ finestra: max, caratteri: c, risposta }) : 0;
    return stimato > 0 ? stimato : null;
  }

  // #1596 — quanto resta, in caratteri, di ogni pagina letta nel turno perché insieme stiano nella finestra. `pagine`:
  // le lunghezze nell'ordine in cui tenerle. Le prime restano intere, la prima che non ci sta resta a metà se ne avanza
  // il minimo, le altre scendono a 0 (titolo e indirizzo, che costano PESO_RIMANDO ciascuna, la prima esclusa: resta
  // quasi sempre, e il margine della finestra copre il caso in cui no).
  const PAGINA_MIN = 4000;
  const PESO_RIMANDO = 800;
  function pagineDaTenere(pagine, eccesso) {
    const lunghe = (Array.isArray(pagine) ? pagine : []).map((n) => Math.max(0, Math.floor(Number(n) || 0)));
    const e = Math.max(0, Math.ceil(Number(eccesso) || 0));
    if (!e) return lunghe;
    let resta = lunghe.reduce((s, n) => s + n, 0) - e - PESO_RIMANDO * Math.max(0, lunghe.length - 1);
    return lunghe.map((n) => {
      if (n <= resta) { resta -= n; return n; }
      if (resta < PAGINA_MIN) return 0;
      const tenuti = resta;
      resta = 0;
      return tenuti;
    });
  }

  // La riga sotto la risposta sulle letture rimaste fuori (#1596): `pagine` è [{ url, origine, parziale, intera, tipo }], `tipo`
  // 'documento' per i documenti e i file dell'Editor (#1596.1). Nomina i siti e non i titoli né i nomi dei file, perché la
  // frase resta fra le parole di Filo e un titolo lo scrive chi possiede la pagina o chi ha mandato il file.
  function sitoDi(url) {
    try { return new URL(String(url || '')).hostname.replace(/^www\./, ''); } catch (_) { return ''; }
  }
  function elencoSiti(lista) {
    const siti = [...new Set(lista.map((p) => sitoDi(p.url)).filter(Boolean))];
    if (!siti.length) return '';
    return ` (${siti.length === 1 ? siti[0] : `${siti.slice(0, -1).join(', ')} e ${siti[siti.length - 1]}`})`;
  }
  const eDocumento = (p) => p.tipo === 'documento';
  // `altri`: la lista segue un'altra dello stesso tipo, e si dice «un'altra», «altri 2».
  function nomeLetture(lista, altri) {
    const nome = (n, [uno, molti, unAltro, altriN]) => (altri ? (n === 1 ? unAltro : `${altriN} ${n}`) : (n === 1 ? uno : `${n} ${molti}`));
    const pagine = lista.filter((p) => !eDocumento(p));
    const documenti = lista.filter(eDocumento);
    const parti = [];
    if (pagine.length) parti.push(`${nome(pagine.length, ['una pagina', 'pagine', 'un\'altra', 'altre'])}${elencoSiti(pagine)}`);
    if (documenti.length) parti.push(nome(documenti.length, ['un documento', 'documenti', 'un altro', 'altri']));
    return parti.join(' e ');
  }
  // Le voci sono letture, e una pagina lunga si legge a pezzi (#1596.5): si conta per lettura d'origine (`origine`, o
  // l'indirizzo). Se un suo pezzo è arrivato al modello (`parziale`, o `intera` per uno arrivato tutto) è tenuta in parte;
  // arrivata tutta non si nomina.
  function perOrigine(voci) {
    const gruppi = new Map();
    voci.forEach((p, i) => {
      const o = String(p.origine || p.url || '');
      const k = o ? `${p.tipo || ''}|${o}` : i;
      if (!gruppi.has(k)) gruppi.set(k, []);
      gruppi.get(k).push(p);
    });
    return [...gruppi.values()].filter((g) => !g.every((p) => p.intera)).map((g) => ({
      url: g[0].url, tipo: g[0].tipo, parziale: g.some((p) => p.parziale || p.intera), aPezzi: g.length > 1,
    }));
  }
  function frasePagineLasciate(pagine) {
    const lista = perOrigine((Array.isArray(pagine) ? pagine : []).filter((p) => p && typeof p === 'object'));
    if (!lista.length) return '';
    const fuori = lista.filter((p) => !p.parziale);
    const meta = lista.filter((p) => p.parziale);
    const unTipo = (l) => l.every(eDocumento) || !l.some(eDocumento);
    const altri = fuori.length > 0 && unTipo([...fuori, ...meta]);
    const parti = [];
    if (fuori.length) parti.push(`ho lasciato fuori ${nomeLetture(fuori, false)}`);
    // Di una letta a pezzi può essere arrivato l'ultimo, non l'inizio.
    if (meta.length) parti.push(`di ${nomeLetture(meta, altri)} ho tenuto solo ${meta.some((p) => p.aPezzi) ? 'una parte' : 'l\'inizio'}`);
    const piu = lista.length > 1;
    const conDocumenti = lista.some(eDocumento);
    const pronome = piu ? (conDocumenti ? 'rileggerli' : 'rileggerle') : (conDocumenti ? 'rileggerlo' : 'rileggerla');
    return `Il modello non riusciva a leggere tutto insieme, così ${parti.join(' e ')}. `
      + `Se ${piu ? 'ti servono' : 'ti serve'}, chiedimi di ${pronome}.`;
  }
  // Il rovescio della frase qui sopra, per il modello: una lettura tolta (`fuori`) o accorciata fino al carattere `fino`
  // dalla ripartizione del turno. Un testo solo per pagine, documenti e file dell'Editor (#1702.1); `rileggi(n)` è la
  // chiamata che riprende dal carattere n.
  function avvisoRipartizione({ soggetto, femminile = false, rileggi, da = 0, fuori = false, fino = 0, totale = 0 }) {
    const lo = femminile ? 'la' : 'lo';
    if (fuori) {
      return `[${soggetto} ${femminile ? 'letta ma lasciata' : 'letto ma lasciato'} fuori: con le altre letture di questo turno `
        + 'non stava nella memoria del modello. Il testo non lo hai davanti: non inventarlo e rispondi con quello che hai. '
        + `Non rilegger${lo} in questo turno; sotto la tua risposta Filo dice all'utente cosa ha lasciato fuori, e se lui lo `
        + `chiede ${lo} rileggi da solo con ${rileggi(da)}.]`;
    }
    return `[Letto fino al carattere ${fino}${totale > 0 ? ` su ${totale}` : ''}: il resto non stava nella memoria del modello `
      + 'insieme alle altre letture di questo turno. Rispondi con quello che hai e, se il dato manca, dillo; non '
      + `rilegger${lo} in questo turno: se l'utente lo chiede, il seguito lo leggi da solo con ${rileggi(fino)}.]`;
  }

  // Quello che il modello ha già davanti dall'archivio: i pezzi ripescati nei turni prima e le conversazioni rilette
  // per intero. Non si ripescano di nuovo (#868.1): le copie si accumulavano a ogni messaggio sullo stesso argomento.
  function giaDavanti(azioni) {
    const chiavi = new Set();
    const intere = new Set();
    for (const a of Array.isArray(azioni) ? azioni : []) {
      const o = a && String(a.type || '').toUpperCase() === 'CERCA_CHAT' ? a._output : null;
      if (!o || typeof o !== 'object') continue;
      if (o.automatica) {
        for (const r of Array.isArray(o.results) ? o.results : []) if (r && r.id && r.date) chiavi.add(`${r.id}|${r.date}`);
      }
      if (o.chatRead && o.found && o.intera) intere.add(String(o.chatRead));
    }
    return { chiavi, chat: intere };
  }

  // Ciò che l'utente ha cancellato non torna al modello dalle copie che ricerche e ricordi avevano messo nelle risposte
  // di altre conversazioni (#868.1): `chat(id)` e `pagina(p)` dicono se esiste ancora. Il resto dell'azione resta.
  function senzaCancellati(azioni, { chat = null, pagina = null } = {}) {
    if (!Array.isArray(azioni)) return azioni;
    let cambiate = 0;
    const out = azioni.map((a) => {
      const o = a && String(a.type || '').toUpperCase() === 'CERCA_CHAT' ? a._output : null;
      if (!o || typeof o !== 'object') return a;
      if ('chatRead' in o) {
        if (!o.found || typeof chat !== 'function' || chat(String(o.chatRead))) return a;
        cambiate++;
        return { ...a, _output: { chatRead: o.chatRead, found: false, cancellata: true } };
      }
      const results = Array.isArray(o.results) ? o.results : [];
      const pagine = Array.isArray(o.pagine) ? o.pagine : [];
      const restano = typeof chat === 'function' ? results.filter((r) => !r || !r.id || chat(String(r.id))) : results;
      const pagineRestano = typeof pagina === 'function' ? pagine.filter((p) => !p || pagina(p)) : pagine;
      const tolti = (results.length - restano.length) + (pagine.length - pagineRestano.length);
      if (!tolti) return a;
      cambiate++;
      return {
        ...a,
        _output: { ...o, results: restano, ...('pagine' in o ? { pagine: pagineRestano } : {}), cancellati: (Number(o.cancellati) || 0) + tolti },
      };
    });
    return cambiate ? out : azioni;
  }

  function testoRicordo(t) {
    const s = String(t.testo || '');
    if (s.length <= CARATTERI_RICORDO) return s;
    return `${s.slice(0, Math.floor(CARATTERI_RICORDO * 0.7))}\n…(il resto si rilegge con filo(cerca) e l'id ${t.chat})…\n${s.slice(-Math.floor(CARATTERI_RICORDO * 0.3))}`;
  }

  // I pezzi vecchi ripescati da soli hanno la forma di una ricerca fra le chat: il blocco di attività li racconta, le
  // uscite li contano fra le cose lette (#587), la chat riaperta li ritrova, e `giaDavanti` li riconosce al turno dopo.
  function ricordoComeAzione(ricordi, ora = Date.now()) {
    const lista = Array.isArray(ricordi) ? ricordi : [];
    // Lo stesso testo che il modello ha davanti (testa e coda), così le uscite contano tutto quello che ha letto.
    const results = lista.map((r) => ({ id: r.tratto.chat, title: r.tratto.titolo || '', date: r.tratto.ts, snippet: testoRicordo(r.tratto) }));
    const daFuori = lista.flatMap((r) => (Array.isArray(r.tratto.daFuori) ? r.tratto.daFuori : []));
    const classeLetta = lista.reduce((c, r) => Math.max(c, Number(r.tratto.classeLetta) || 1), 1);
    return {
      type: 'CERCA_CHAT', _auto: true, _callId: `ricordo_${Number(ora).toString(36)}`, _executed: true,
      _output: { automatica: true, results, ...(daFuori.length ? { daFuori } : {}), ...(classeLetta > 1 ? { classeLetta } : {}) },
    };
  }

  // I pezzi vecchi vengono dall'archivio: dentro la busta, come i risultati di CERCA_CHAT.
  function rendiRicordi(ricordi) {
    const lista = Array.isArray(ricordi) ? ricordi : [];
    if (!lista.length) return '';
    const E = global.SN_ESTERNO;
    const blocchi = lista.map((r) => {
      const t = r.tratto || r;
      const campi = { Conversazione: `${t.chat}`, Titolo: t.titolo || '', Quando: quando(t.ts) };
      return E.imbustaCampi({ tipo: 'CONVERSAZIONE_ARCHIVIATA', campi, corpo: testoRicordo(t), conIntestazione: true });
    });
    return '═══ RICORDI DAL FILO (ripescati da Filo perché sembrano legati al messaggio qui sotto) ═══\n'
      + 'Sono tratti di conversazioni più vecchie dei giorni che hai davanti. Usali se servono, ignorali se non c\'entrano; '
      + 'una conversazione per intero si rilegge con filo(cerca) e il suo id.\n\n'
      + blocchi.join('\n\n');
  }

  // La richiesta della chat nei quattro blocchi di SPEC-CONTESTO § La richiesta: strumenti (a parte), system con la
  // parte fissa e il CONTESTO dell'utente, il tratto vivo che finisce con la domanda, il giro di strumenti di adesso.
  function richiesta({ sistema = '', tratto = [], scheda = [], domanda = null, giro = [] } = {}) {
    const out = [{ role: 'system', content: String(sistema || '') }, ...tratto, ...scheda];
    if (domanda) {
      DOMANDE.add(domanda);
      out.push(domanda);
    }
    return out.concat(Array.isArray(giro) ? giro : []);
  }

  // Anthropic rifiuta un punto di cache su un testo vuoto o di soli spazi.
  function haTesto(m) {
    if (!m) return false;
    if (typeof m.content === 'string') return m.content.trim() !== '';
    return Array.isArray(m.content) && m.content.some((p) => p && p.type === 'text' && String(p.text || '').trim());
  }

  const INTESTAZIONE_RE = new RegExp(`^\\[(${GIORNI.join('|')}) \\d`);
  const testoIniziale = (m) => {
    if (!m) return '';
    if (typeof m.content === 'string') return m.content;
    const p = Array.isArray(m.content) ? m.content.find((x) => x && x.type === 'text') : null;
    return p ? String(p.text || '') : '';
  };
  // La domanda fra i messaggi che partono: per identità, o l'ultimo messaggio dell'utente con l'ora e la chat in testa.
  function indiceDellaDomanda(messages) {
    const i = messages.findIndex((m) => m && DOMANDE.has(m));
    if (i > 0) return i;
    for (let k = messages.length - 1; k > 0; k--) {
      const m = messages[k];
      if (m && m.role === 'user' && INTESTAZIONE_RE.test(testoIniziale(m))) return k;
    }
    return -1;
  }

  // Dove la richiesta della chat smette di ripetersi (SPEC-CONTESTO § La richiesta): fine della parte fissa e fine del
  // CONTESTO dell'utente (tutte e due della durata scelta), fine del tratto prima della domanda, ultimo messaggio. Anthropic
  // ne prende al più quattro. Solo la chat e il correttore: un prompt che cambia a ogni chiamata pagherebbe scritture mai
  // rilette. `caratteri` divide il testo del messaggio e il punto va sulla parte prima. Sentinella:
  // tests/unit/puntiDiCache.test.mjs. `durata`: '5m' o '1h' (da tetti().cache); assente o non valida vale quella di serie.
  function pianoDellaCache(action, messages, { durata } = {}) {
    const C = global.SN_CONST;
    if (!C || !C.ACTIONS || !Array.isArray(messages) || !messages.length) return null;
    // Il correttore (#1580): le regole nel system, uguali a ogni chiamata; il testo che cambia sta dopo. Cinque minuti
    // bastano a chi scrive, e la durata della chat è una scelta sulla chat.
    if (action === C.ACTIONS.SPELLCHECK_SEMANTIC || action === C.ACTIONS.SPELLCHECK_CONTEXT) {
      const sys = messages[0];
      return sys && sys.role === 'system' && haTesto(sys) && messages.length > 1 ? { punti: [{ indice: 0 }] } : null;
    }
    if (action !== C.ACTIONS.FILO_CHAT) return null;
    const punti = [];
    const sys = messages[0];
    const lunga = (durataIn(durata) || TETTI_DI_SERIE.cache) === '1h' ? { durata: '1h' } : {};
    if (sys && sys.role === 'system' && typeof sys.content === 'string') {
      const testo = sys.content;
      const utente = C.INIZIO_PARTE_UTENTE ? testo.indexOf(C.INIZIO_PARTE_UTENTE) : -1;
      // Quello che nel ripiego senza filo cambia a ogni turno (l'ora, l'intervista) sta in fondo, fuori dai punti.
      const variabili = [C.INIZIO_ACCOGLIENZA, C.INIZIO_CONTESTO_CHAT].filter(Boolean).map((x) => testo.indexOf(x)).filter((i) => i > 0 && i > utente);
      const fine = variabili.length ? Math.min(...variabili) : testo.length;
      const punto = (n) => (n < testo.length ? { indice: 0, caratteri: n, ...lunga } : { indice: 0, ...lunga });
      if (utente > 0 && testo.slice(0, utente).trim()) punti.push(punto(utente));
      if (testo.slice(Math.max(0, utente), fine).trim()) punti.push(punto(fine));
    }
    const iDomanda = indiceDellaDomanda(messages);
    let fineTratto = iDomanda > 0 ? iDomanda - 1 : -1;
    while (fineTratto > 0 && !haTesto(messages[fineTratto])) fineTratto--;
    if (fineTratto > 0) punti.push({ indice: fineTratto });
    let ultimo = messages.length - 1;
    while (ultimo > 0 && !haTesto(messages[ultimo])) ultimo--;
    if (ultimo > 0 && !punti.some((p) => p.indice === ultimo)) punti.push({ indice: ultimo });
    return punti.length ? { punti } : null;
  }

  global.SN_FILO_CONTESTO = {
    TETTI_DI_SERIE, LIMITI, DURATE_CACHE, durataIn, CARATTERI_PER_TOKEN, tettoDelTratto, pagineDellEsito, paginaDellEsito, giroNelBudget, GIRO_MIN, MESSAGGI_CON_ESITI, MESSAGGI_DELLA_CHAT, QUOTA_RIPRESI, SOGLIA_RICORDO, MAX_RICORDI,
    TOKEN_PER_IMMAGINE, MAX_IMMAGINI_RIMANDATE, MAX_CARATTERI_IMMAGINI, fotoNeiTetti, tokenDi, caratteriDi, numeroImmagini, notaImmagini, notaRisposta, conCitazioni,
    tetti, numeroIn, NUMERI_DEI_TETTI, campoDelTetto, numeroDelTetto, limitiAiCampi, stimatoreSoglia, stimatoreBudget, stimatoreMemoria, stimaToken, taglio, passoTaglio, etichettaChat, quando, intestazione, chiave,
    ESTERNO_COMANDO, ESTERNO_RACCONTO, ESTERNO_AIUTO, letturaDaFuori, daFuoriDi, fraseDellUtente, pagineAlModello, classeDelMessaggio, classeDelleRisposte, trattoComeAzione,
    provenienzaDellaChat, provenienzaDelFrammento, finestra, tratti, testoPerIndice, scegliRicordi, ricordiPerParole, testoRicordo,
    MARGINE_RICORDO, MIN_CONFRONTI_RICORDO, ricordiPerVicinanza, domandaConArgomento, rendiRicordi,
    finestraPiena, troppoLungo, tettoDopoRifiuto, rifiutaImmagini, pianoDellaCache, richiesta, indiceDellaDomanda, rendiMessaggio: rendi, conGiro,
    RILETTURA_MIN, capRilettura, rilettureDopoRifiuto, giaDavanti, senzaCancellati, ricordoComeAzione,
    eccessoNellaFinestra, MARGINE_PAGINE, eccessoDopoRifiuto, PAGINA_MIN, PESO_RIMANDO, pagineDaTenere, frasePagineLasciate, avvisoRipartizione,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
