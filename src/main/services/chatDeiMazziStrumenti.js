// Gli strumenti della chat dei Mazzi (#976): ogni cosa che la chat faceva riempiendo un modulo fisso è uno strumento con
// lo stesso effetto. Le modifiche al mazzo vanno nella bozza del turno: le scrive chatDeiMazzi.js a turno finito (#792).
// Prove: tests/decks-chat-strumenti.spec.mjs e gli spec decks-chat*; i nomi per il filo in tests/unit/chatDeiMazzi.test.mjs.
'use strict';

// Sei pagine di Scryfall per una ricerca che passa dal giudice: circa 20 lotti, meno di un centesimo col modello
// economico. Una rete più larga di così la chat la dichiara col numero e chiede un vincolo in più.
const JUDGE_MAX_CARDS = 1050;
const SORT_WORDS = { cmc: 'costo di mana', name: 'nome', price: 'prezzo' };
// Lotti della probabilità in chat: dieci tengono l'errore sotto i tre decimi di punto e la risposta sotto il mezzo secondo.
const CHAT_PROB_BATCHES = 10;
// Quante carte di una lista il modello legge per nome; le altre le chiede con carte_mostrate, che le dà tutte.
const RIGHE_PER_IL_MODELLO = 60;

const g = () => globalThis;

// Il nome dello strumento → il tipo che il filo dell'attesa conosce (TITOLI di filo-attesa.js).
const TIPI = {
  cerca_carte: 'CERCA_CARTE',
  carte_dei_mazzi: 'CARTE_DEI_MAZZI',
  imposta_commander: 'IMPOSTA_COMMANDER',
  importa_lista: 'IMPORTA_LISTA',
  aggiungi_carte: 'AGGIUNGI_CARTE',
  imposta_budget: 'IMPOSTA_BUDGET',
  calcola_probabilita: 'CALCOLA_PROBABILITA',
  tagga_carte: 'TAGGA_CARTE',
  valuta_carte: 'VALUTA_CARTE',
  ordina_lista: 'ORDINA_LISTA',
  svuota_chat: 'SVUOTA_CHAT',
  carte_mostrate: 'CARTE_MOSTRATE',
  apri_ricerca: 'APRI_RICERCA',
  togli_carte: 'TOGLI_CARTE',
  sposta_carte: 'SPOSTA_CARTE',
  cambia_tag: 'CAMBIA_TAG',
  altro_mazzo: 'ALTRO_MAZZO',
  togli_commander: 'TOGLI_COMMANDER',
  cambia_vista: 'CAMBIA_VISTA',
  rinomina_mazzo: 'RINOMINA_MAZZO',
  esporta_mazzo: 'ESPORTA_MAZZO',
  annulla_modifica: 'ANNULLA_MODIFICA',
  duplica_mazzo: 'DUPLICA_MAZZO',
  elimina_mazzo: 'ELIMINA_MAZZO',
  apri_carta: 'APRI_CARTA',
  apri_mazzo: 'APRI_MAZZO',
};

// `finito` è sempre obbligatorio: lasciato facoltativo il modello lo dimentica una volta su due, e paga un giro in più.
function fn(name, description, properties, required = []) {
  return { type: 'function', function: { name, description, parameters: { type: 'object', properties, required: properties.finito ? [...required, 'finito'] : required } } };
}
const categorie = {
  type: 'object',
  additionalProperties: { type: 'integer' },
  description: 'Categoria → quante carte. Categorie valide: i tag del mazzo, più "terre".',
};

// Il giro in più serviva solo a commentare un'azione già fatta (#977): se il modello sa di aver finito, il turno si
// chiude sull'esito, che lo scrive Filo. Lo decide lui, con la richiesta davanti.
const FINITO = {
  type: 'boolean',
  description: 'true se con questa chiamata hai fatto tutto ciò che l\'utente ha chiesto e non hai altro da dirgli: Filo mostra l\'esito e il turno si chiude subito.',
};

// Uguali per ogni turno e ogni mazzo: la parte fissa della richiesta resta in cache.
const DEFINIZIONI = [
  fn('cerca_carte', 'Cerca carte su Scryfall e le mostra all\'utente come lista di questa risposta. Il filtro sui colori del commander lo aggiunge Filo da solo: non mettere id: o id<= nella query. Ti torna quante carte ha trovato e i loro nomi con l\'id, nell\'ordine in cui le vede l\'utente. Se Scryfall rifiuta la query ti dice perché: correggila e richiama lo strumento.', {
    query: { type: 'string', description: 'Query in sintassi Scryfall, termini in inglese (o:, t:, cmc, kw:, is:commander…). Per una richiesta concettuale scrivila LARGA, con sinonimi in OR: (o:parola1 or o:parola2). Niente order:.' },
    criterio: { type: 'string', description: 'In italiano, cosa deve essere o fare la carta per andare bene, con tutti i vincoli della richiesta (anche quelli dei messaggi prima che la richiesta riprende): un secondo modello giudica i risultati uno per uno con questa frase. Descrivi la FUNZIONE, non la parola: "fa guadagnare haste ad altre creature", non "ha haste". Omettilo solo se il messaggio dell\'utente è scritto tutto in sintassi Scryfall: lì, se la query riprende la ricerca di prima, il criterio lo mette Filo.' },
    titolo: { type: 'string', description: 'Titolo della lista: poche parole in italiano, senza numero e senza sintassi Scryfall, che si leggono dopo un numero. Es. "carte che danno rapidità".' },
    ordine: { type: 'string', enum: ['cmc', 'name', 'price'], description: 'Solo se l\'utente chiede un ordine diverso dal costo di mana: price (prezzo), name (nome).' },
  }, ['query']),
  fn('carte_dei_mazzi', 'Mostra all\'utente, come lista di questa risposta, carte scelte dagli ALTRI mazzi elencati nel contesto ("il ramp del mazzo X"). Usa solo id presenti in quelle liste, nel loro ordine.', {
    ids: { type: 'array', items: { type: 'string' }, description: 'Gli scryfall_id scelti.' },
    titolo: { type: 'string', description: 'Titolo della lista, come per cerca_carte.' },
  }, ['ids']),
  fn('imposta_commander', 'Imposta il commander del mazzo corrente quando l\'utente vuole costruirci attorno o dichiara qual è il suo commander. Se il mazzo ne ha già uno lo cambia solo con sostituisci=true, e solo se l\'utente chiede ESPLICITAMENTE di sostituirlo: il vecchio torna nel mazzo come carta normale. Le ricerche dopo restano nei colori del commander nuovo. Non usarlo per un nome detto in una domanda o in un paragone.', {
    nome: { type: 'string', description: 'Nome inglese ufficiale della carta.' },
    sostituisci: { type: 'boolean', description: 'true solo se l\'utente chiede esplicitamente di sostituire il commander già impostato.' },
    finito: FINITO,
  }, ['nome']),
  fn('importa_lista', 'Per una lista di carte INCOLLATA dall\'utente, anche sporca (typo, "1x Nome", nomi in italiano). Filo risolve ogni nome su Scryfall e mostra all\'utente l\'elenco da confermare: nessuna carta entra nel mazzo finché non la conferma lui.', {
    carte: {
      type: 'array',
      items: { type: 'object', properties: { nome: { type: 'string', description: 'Nome inglese ufficiale, la tua migliore interpretazione.' }, quantita: { type: 'integer' } }, required: ['nome'] },
    },
    commander: { type: 'string', description: 'La carta che la lista indica come comandante (sezione "Commander", dicitura esplicita): non ripeterla in carte.' },
    sostituisci_commander: { type: 'boolean', description: 'true solo se l\'utente chiede esplicitamente di mettere quella carta al posto del commander del mazzo.' },
    titolo: { type: 'string', description: 'Titolo della lista, come per cerca_carte.' },
  }, ['carte']),
  fn('aggiungi_carte', 'Aggiunge carte al mazzo corrente, quando l\'utente chiede di aggiungerle ("aggiungi le prime tre di prima", "metti Sol Ring"). Per le carte già mostrate usa il loro id; per una carta mai vista basta il nome inglese. Le carte fuori dai colori del commander non entrano.', {
    carte: {
      type: 'array',
      items: { type: 'object', properties: { id: { type: 'string', description: 'scryfall_id di una carta già mostrata.' }, nome: { type: 'string', description: 'Nome inglese ufficiale, se non hai l\'id.' }, quantita: { type: 'integer' } } },
    },
    finito: FINITO,
  }, ['carte']),
  fn('imposta_budget', 'Imposta il tetto di spesa del mazzo in euro, o lo toglie con null ("budget 40 euro", "togli il budget").', {
    euro: { type: ['number', 'null'], description: 'Il tetto in euro, o null per toglierlo.' },
    finito: FINITO,
  }, ['euro']),
  fn('calcola_probabilita', 'Simula la probabilità di avere certe carte entro un turno ("che probabilità ho di avere 2 ramp e 3 terre al turno 10?"). Le condizioni della partita mettile solo se l\'utente le dice.', {
    turno: { type: 'integer', description: 'Il turno.' },
    servono: categorie,
    partita: { type: 'string', enum: ['multi', 'play', 'draw'], description: 'play: in due e inizia lui; draw: in due e inizia l\'avversario; ometti per una partita a più giocatori.' },
    mulligan: { type: 'integer', description: 'Quante volte al massimo rifà la mano iniziale.' },
    tieni: { ...categorie, description: 'Cosa deve avere la mano per tenerla, con le stesse categorie. Se dice che mano tiene ma non quante volte rifà, ometti mulligan: Filo ne conta uno.' },
    pescate_in_piu: { type: 'integer', description: 'Carte pescate in più entro quel turno.' },
  }, ['turno', 'servono']),
  fn('tagga_carte', 'Tagga le carte del mazzo con i tag chiesti ("tagga il mazzo con ramp, draw, removal"): Filo giudica carta per carta.', {
    tag: { type: 'array', items: { type: 'string' }, description: 'I tag come li ha nominati l\'utente.' },
  }, ['tag']),
  fn('valuta_carte', 'Calcola il parere di Filo carta per carta: su tutto il mazzo ("valuta il mazzo") o sull\'ultima lista mostrata ("valuta questi risultati"). Non per una domanda su una carta sola: quella è conversazione.', {
    cosa: { type: 'string', enum: ['mazzo', 'risultati'] },
  }, ['cosa']),
  fn('ordina_lista', 'Riordina la lista di questa risposta o, se non ce n\'è, l\'ultima mostrata ("ordinale per prezzo").', {
    ordine: { type: 'string', enum: ['cmc', 'name', 'price'] },
  }, ['ordine']),
  fn('svuota_chat', 'L\'utente chiede di svuotare o cancellare questa chat: Filo gli chiede conferma, il mazzo resta com\'è. Chiamalo da solo, senza altri strumenti.', {}),
  fn('carte_mostrate', 'Tutte le carte di una lista mostrata in una risposta precedente, nell\'ordine in cui le vede l\'utente: serve quando nello storico ne leggi solo una parte.', {
    risposta: { type: 'integer', description: '1 = l\'ultima lista mostrata, 2 = quella prima, e così via.' },
  }, ['risposta']),
  fn('apri_ricerca', 'Apre su Scryfall, in una scheda nuova, la ricerca esatta che ha prodotto una lista ("aprimela su Scryfall"). L\'indirizzo lo mette Filo. Per dire solo quale ricerca è stata usata non serve: la leggi accanto alla lista.', {
    risposta: { type: 'integer', description: 'Il numero della lista, come per carte_mostrate; ometti per l\'ultima ricerca.' },
  }),
];

// Errore → frase per l'utente (#331): la traduzione è la stessa per tutte le chat (shared/chatErrors.js); qui solo
// l'archivio esterno che questa chat interroga oltre al servizio AI.
const SCRYFALL_SOURCE = 'Scryfall (l\'archivio delle carte)';
function friendlyChatError(e) {
  const Scry = g().SN_SCRYFALL;
  if (Scry.isTimeout && Scry.isTimeout(e)) return `${e.userText}. Riprova tra poco.`;
  const CE = g().SN_CHAT_ERRORS;
  if (!CE) return 'qualcosa è andato storto. Riprova.';
  return CE.friendly(e, { dataSource: SCRYFALL_SOURCE });
}
// Il codice e il rifiuto della chiave dicono alla pagina dove si toglie l'ostacolo (#663, #1302.2).
function rimedioDi(e) {
  const CE = g().SN_CHAT_ERRORS;
  return CE ? CE.rimedioDellErrore(e) : {};
}
// Scryfall che non risponde non è una carta che non esiste, né una query sbagliata: la frase dice quale dei due.
function scryfallDownText(e) {
  const Scry = g().SN_SCRYFALL;
  if (Scry.isTimeout && Scry.isTimeout(e)) return e.userText;
  const status = Number(e && e.status);
  if (status >= 500 || status === 429) return 'Scryfall, l\'archivio delle carte, al momento non risponde';
  return 'non sono riuscito a raggiungere Scryfall, l\'archivio delle carte';
}

// Le carte di una lista come le legge il modello: nell'ordine a schermo, col nome e l'id.
function righeLista(ids, cards, sort, { tutte = false, max = RIGHE_PER_IL_MODELLO } = {}) {
  const ordinati = g().SN_DECK_CHAT.sortIds(ids, cards, sort);
  const viste = tutte ? ordinati : ordinati.slice(0, max);
  const righe = viste.map((id, i) => `${i + 1}. ${(cards[id] && cards[id].name) || id} [id: ${id}]`);
  const altre = ordinati.length - viste.length;
  if (altre > 0) righe.push(`… e altre ${altre}: chiedile con carte_mostrate.`);
  return righe.join('\n');
}

// Il mazzo come sarà a fine turno: la bozza se il turno l'ha già toccato, altrimenti quello salvato adesso.
async function mazzoDiAdesso(st) {
  if (st.bozza) return st.bozza;
  return (await g().SN_DECK_STORE.get(st.deck.id)) || st.deck;
}
// Un altro mazzo com'è a questo punto del turno: lo toccano solo le azioni che lo nominano (#977).
const bozzaDi = (st, d) => (d.id === st.deck.id ? st.bozza : st.altri.get(d.id)) || d;
function tieniBozza(st, deck) {
  if (deck.id === st.deck.id) st.bozza = deck; else st.altri.set(deck.id, deck);
}
// `f(mazzo) → mazzo` si rifà a turno finito sul mazzo riletto; `mondo`: id → mazzo.
function modifica(st, deck, f) {
  tieniBozza(st, deck);
  st.modifiche.push((mondo) => { const d = mondo.get(deck.id); if (d) mondo.set(deck.id, f(d)); });
}
function nota(st, testo) {
  if (testo) st.note.push(testo);
}
// Quello che il modello legge di una frase che l'utente vede già: non la ripete.
const giaDetta = (frasi) => (frasi.length ? `\nFilo mostra già all'utente: «${frasi.join(' ')}». Non ripeterlo.` : '');
// Un nome di carta, un titolo o un tag nella riga del filo non sono parole di Filo: stanno nel loro riquadro (#2648).
const suo = (t) => ({ citazione: String(t || '').replace(/\s+/g, ' ').trim(), nuda: true });
// La riga piatta, per chi non disegna i pezzi.
const piatta = (riga) => (Array.isArray(riga) ? riga.map((p) => (typeof p === 'string' ? p : p.citazione)).join('') : String(riga || ''));

// Una lista nuova diventa quella della bolla, e fuori dai colori del commander non ci va niente (invariante dura: il
// filtro sulla query copre il caso normale, qui si filtra sui dati della carta, che nessuna sintassi aggira).
function mostraLista(st, { cardIds, cards, query = '', title = '', sort = '', uncheckedIds = [], importPending = null, scartate = null }) {
  const Q = g().SN_SCRYFALL_Q;
  let fuori = 0;
  const tenute = st.identity && !importPending
    ? cardIds.filter((id) => {
      const c = cards[id];
      if (!c || Q.withinIdentity(c.colorIdentity, st.identity)) return true;
      fuori += 1;
      return false;
    })
    : cardIds;
  const frasi = [];
  if (fuori > 0) frasi.push(`Ho escluso ${fuori} cart${fuori === 1 ? 'a' : 'e'} fuori dai colori del commander.`);
  st.lista = {
    cardIds: tenute,
    cards: Object.fromEntries(tenute.filter((id) => cards[id]).map((id) => [id, cards[id]])),
    query, title: tenute.length ? title : '', sort: sort || '',
    uncheckedIds: uncheckedIds.filter((id) => tenute.includes(id)), importPending, scartate,
  };
  return frasi;
}

// ── Gli strumenti ─────────────────────────────────────────────────────────

async function cercaCarte(st, a, callId) {
  const Q = g().SN_SCRYFALL_Q;
  const Scry = g().SN_SCRYFALL;
  const Op = g().SN_DECK_OPINIONS;
  const query = String(a.query || '').trim();
  if (!query) return { esito: 'fallita', riga: 'Ricerca senza query', perModello: 'Manca la query.' };
  const title = Q.listTitle(a.titolo);
  const sort = Q.listSort(a.ordine, query);
  // Il giudice si salta solo per una ricerca uguale a quella scritta dall'utente: lo decide judgePlan.
  const { criterio: crit, conPrecedenti } = Q.judgePlan({ testo: st.testo, query, criterio: a.criterio, storico: st.storico });
  // Le tenute si vedono man mano (#1269); con un ordine diverso dal costo no: ogni gruppo sposterebbe le righe già viste.
  const manMano = !sort || sort === 'cmc';
  const candidate = {};
  const viste = [];
  let queryEsatta = query;
  let cercato = false;
  let controllate = 0;
  const filtro = crit ? g().SN_DECK_OPINIONS_SVC.filterStream({
    criterion: crit, handleAIRequest: st.ai,
    context: st.contestoGiudice({ criterion: crit, previousAsks: conPrecedenti ? st.previousAsks : [] }),
    judgeModel: st.modelloGiudice(),
    onProgress: ({ done, total }) => { controllate = done; if (cercato) st.avanza(callId, 'controllo', done, total); },
    onKept: ({ ids, unverifiedIds }) => {
      if (!manMano || st.signal.aborted) return;
      const nuove = ids.map((id) => candidate[id])
        .filter((c) => c && (!st.identity || Q.withinIdentity(c.colorIdentity, st.identity)));
      if (!nuove.length) return;
      viste.push(...nuove);
      st.mostra(callId, { cards: nuove, uncheckedIds: unverifiedIds, query: queryEsatta, title });
    },
  }) : null;
  const allaPorta = (list) => { for (const c of list) candidate[c.id] = c; filtro.add(list); };
  // Fermata dall'utente: le carte già in lista restano nella bolla, quindi devono ritrovarsi riaprendo la chat.
  const fermata = () => { if (viste.length) Scry.remember(viste).catch(() => {}); };
  let sr;
  try {
    // Chi passa dal giudice segue le pagine di Scryfall fino al tetto: fermarsi alla prima vedeva solo le 175 più
    // economiche (#382). Oltre il tetto la chat lo dice. Ogni pagina si giudica mentre arrivano le altre.
    sr = filtro
      ? await Scry.search(query, { identity: st.identity, maxCards: JUDGE_MAX_CARDS, remember: false, signal: st.signal,
        onPage: ({ found, total, cards: pagina, query: q }) => {
          queryEsatta = q;
          st.avanza(callId, 'cerco', found, Math.min(total, JUDGE_MAX_CARDS));
          allaPorta(pagina);
        } })
      : await Scry.search(query, { identity: st.identity, signal: st.signal });
  } catch (e) {
    if (st.signal.aborted) { fermata(); throw e; }
    const status = Number(e && e.status);
    const detail = String((e && e.details) || '');
    if (Number.isFinite(status) && status >= 400 && status < 500 && status !== 429) {
      // La riga di Filo resta una frase di Filo; il motivo del rifiuto lo scrive il servizio, e viaggia in una busta (#593).
      st.ricercaFallita = { query, rifiutata: true };
      const E = g().SN_ESTERNO;
      return {
        esito: 'fallita', riga: 'Ricerca rifiutata da Scryfall',
        perModello: `Scryfall ha rifiutato la query «${E.perCanaleSistema(query)}»${detail ? ' e ha spiegato perché qui sotto' : ' (sintassi non valida)'}. `
          + 'Correggi la sintassi e richiama cerca_carte; se la richiesta non si esprime in sintassi Scryfall, spiegalo all\'utente senza codici tecnici.'
          + (detail ? `\n\n${E.imbusta({ tipo: 'ESITO_SERVIZIO', testo: detail, conIntestazione: true, max: 2000 })}` : ''),
      };
    }
    st.ricercaFallita = null;
    st.retryable = true;
    const frase = `La ricerca non è arrivata: ${scryfallDownText(e)}. Riprova tra poco.`;
    nota(st, frase);
    return { esito: 'fallita', riga: 'Scryfall non risponde', perModello: `Scryfall non risponde: non riprovare in questo turno.${giaDetta([frase])}` };
  }
  st.ricercaFallita = null;
  let cardIds = sr.cards.map((c) => c.id);
  let cards = Object.fromEntries(sr.cards.map((c) => [c.id, c]));
  const found = cardIds.length;
  const frasi = [];
  let unchecked = [];
  let scartate = { ids: [], cards: {} };
  // Una pagina che non ha risposto non è un tetto: la bolla tiene Riprova, e la nota lo dice.
  if (sr.broken) st.retryable = true;
  if (!found) {
    frasi.push(Op.searchEmptyNote({ identity: !!st.identity }));
  } else if (crit) {
    cercato = true;
    queryEsatta = sr.query;
    allaPorta(sr.cards);
    st.avanza(callId, 'controllo', controllate, found);
    let fr;
    try {
      fr = await filtro.end();
    } catch (e) {
      fr = { keepIds: cardIds, unverifiedIds: cardIds, discardedIds: [], error: e };
    }
    if (st.signal.aborted) {
      fermata();
      return { esito: 'fallita', riga: 'Ricerca fermata', perModello: 'Fermato.' };
    }
    cardIds = fr.keepIds;
    const fuori = (id) => st.identity && !Q.withinIdentity(cards[id].colorIdentity, st.identity);
    const via = fr.discardedIds.filter((id) => cards[id] && !fuori(id));
    scartate = { ids: via, cards: Object.fromEntries(via.map((id) => [id, cards[id]])) };
    // Segnate in lista solo se sono una parte: se non l'ha controllata nessuna, lo dice già la nota.
    if (fr.unverifiedIds.length < found) unchecked = fr.unverifiedIds;
    if (fr.unverifiedIds.length) st.retryable = true;
    frasi.push(Op.searchFilterNote({
      found, kept: fr.keepIds.length, unverified: fr.unverifiedIds.length, criterion: crit, total: sr.total,
      broken: !!sr.broken, why: fr.error ? (fr.error.userText || friendlyChatError(fr.error)) : '',
    }));
    // Con nessuna tenuta lo dice già la frase sopra.
    if (cardIds.length) scartate.nota = Op.searchDiscardNote(via.length);
    const dove = fr.error ? rimedioDi(fr.error) : null;
    if (dove && g().SN_CHAT_ERRORS && g().SN_CHAT_ERRORS.rimedioPagina(dove)) st.rimedio = dove;
    // In cache vanno le carte che si mostrano, non le centinaia della rete larga.
    Scry.remember(cardIds.map((id) => cards[id]).filter(Boolean)).catch(() => {});
    cards = Object.fromEntries(cardIds.filter((id) => cards[id]).map((id) => [id, cards[id]]));
  } else {
    frasi.push(Op.searchCapNote({ seen: found, total: sr.total, judged: false, broken: !!sr.broken }));
  }
  frasi.push(...mostraLista(st, { cardIds, cards, query: sr.query, title, sort, uncheckedIds: unchecked, scartate }));
  // La lista intera si vede adesso, senza aspettare la risposta del modello.
  st.mostra(callId, {
    intera: true, cards: st.lista.cardIds.map((id) => st.lista.cards[id]).filter(Boolean),
    uncheckedIds: st.lista.uncheckedIds, query: sr.query, title: st.lista.title, sort,
  });
  for (const f of frasi) nota(st, f);
  // Quante ne ha scartate lo dice la lista che resta nella bolla: una ricerca rifatta nello stesso turno la rimpiazza.
  const pulite = [...frasi, scartate.nota].filter(Boolean);
  const n = st.lista.cardIds.length;
  return {
    esito: 'ok',
    riga: ['Cercate carte · ', suo(g().SN_DECK_CHAT.listLabel(n, title || query))],
    perModello: (n
      ? `Trovate ${n} carte, ora nella lista mostrata all'utente, in quest'ordine:\n${righeLista(st.lista.cardIds, st.lista.cards, st.lista.sort)}`
      : 'Nessuna carta trovata.') + `\nRicerca esatta su Scryfall: ${queryPerModello(sr.query)}` + giaDetta(pulite),
  };
}

// La ricerca esatta la vede anche il modello, la stessa del tasto destro sulla lista: su una riga e senza marcature.
const queryPerModello = (q) => g().SN_ESTERNO.perCanaleSistema(String(q || ''));

// Apre la ricerca di una lista già mostrata: l'indirizzo lo fa Filo dalla query registrata, mai dalle parole del modello.
async function apriRicerca(st, a) {
  const k = Math.floor(Number(a.risposta));
  if (k >= 1 && !st.liste[k - 1]) return { esito: 'fallita', riga: 'Lista non trovata', perModello: `Nelle risposte precedenti ci sono ${st.liste.length} liste.` };
  const r = k >= 1 ? st.liste[k - 1] : (st.lista && st.lista.query ? st.lista : st.ultimaRicerca);
  if (!r || !r.query) {
    return {
      esito: 'fallita', riga: 'Nessuna ricerca da aprire',
      perModello: k >= 1 ? 'Quella lista non viene da una ricerca su Scryfall, quindi non c\'è una pagina da aprire.' : 'In questa chat non c\'è ancora una ricerca su Scryfall.',
    };
  }
  const e = await st.apri(g().SN_SCRYFALL_Q.searchUrl(r.query, r.sort));
  if (!e.aperto) {
    const frase = e.frase || 'Non sono riuscito ad aprire la ricerca su Scryfall. Puoi aprirla dal tasto destro sulla riga della lista.';
    nota(st, frase);
    return { esito: 'fallita', riga: 'Ricerca non aperta', perModello: `La pagina non si è aperta.${giaDetta([frase])}` };
  }
  return { esito: 'ok', riga: ['Aperta su Scryfall · ', suo(r.query)], perModello: `Aperta in una scheda nuova la ricerca: ${queryPerModello(r.query)}` };
}

async function carteDeiMazzi(st, a) {
  const ids = Array.isArray(a.ids) ? a.ids.map(String).filter(Boolean) : [];
  // Gli id vengono dal contesto, mai inventati: quelli che la cache non conosce si scartano.
  const cards = ids.length ? await g().SN_SCRYFALL.cards(ids, { signal: st.signal }).catch(() => ({})) : {};
  const cardIds = ids.filter((id) => cards[id]);
  const frasi = mostraLista(st, { cardIds, cards, title: g().SN_SCRYFALL_Q.listTitle(a.titolo) });
  for (const f of frasi) nota(st, f);
  const n = st.lista.cardIds.length;
  return {
    esito: n ? 'ok' : 'fallita',
    riga: n ? `Scelte dagli altri mazzi · ${n} ${n === 1 ? 'carta' : 'carte'}` : 'Nessuna carta dagli altri mazzi',
    perModello: (n ? `Mostrate ${n} carte:\n${righeLista(st.lista.cardIds, st.lista.cards, st.lista.sort)}` : 'Nessuno di quegli id è nelle liste degli altri mazzi.') + giaDetta(frasi),
  };
}

// Commander a parole (#337, #789): su un mazzo senza commander basta il nome (build-around); uno già impostato cambia
// solo col segnale esplicito di sostituzione, e il vecchio rientra nel mazzo.
async function impostaCommander(st, a) {
  const nome = String(a.nome || '').trim();
  if (!nome) return { esito: 'fallita', riga: 'Commander senza nome', perModello: 'Manca il nome.' };
  const base = await mazzoDiAdesso(st);
  const sostituisci = a.sostituisci === true;
  const metaNome = base.commanderMeta && base.commanderMeta.name;
  const fine = (esito, riga, frase, perModello = '') => {
    nota(st, frase);
    return { esito, riga, perModello: `${perModello}${giaDetta([frase])}`.trim() };
  };
  if (base.commander && !sostituisci) {
    if (nome.toLowerCase() === String(metaNome || '').toLowerCase()) {
      return fine('ok', ['Commander · ', suo(metaNome)], `[[${metaNome}]] è già il commander di questo mazzo.`);
    }
    return fine('fallita', 'Commander non cambiato',
      `Il commander resta [[${metaNome || nome}]]. Per cambiarlo chiedimi di sostituirlo, o usa «Imposta come commander» col tasto destro su una carta.`,
      'Il mazzo ha già il suo commander e l\'utente non ha chiesto di sostituirlo.');
  }
  let found = null;
  try {
    found = await g().SN_SCRYFALL.named(nome, { signal: st.signal });
  } catch (e) {
    if (st.signal.aborted) throw e;
    st.retryable = true;
    return fine('fallita', 'Scryfall non risponde', `Il commander non è ${base.commander ? 'cambiato' : 'stato impostato'}: ${scryfallDownText(e)}. Riprova tra poco.`);
  }
  if (!found) {
    return fine('fallita', 'Commander non trovato', `Non ho trovato su Scryfall il commander «${nome}», quindi non l'ho ${base.commander ? 'cambiato' : 'impostato'}.`);
  }
  if (found.id === base.commander) return fine('ok', ['Commander · ', suo(found.name)], `[[${found.name}]] è già il commander di questo mazzo.`);
  const meta = { name: found.name, colors: found.colorIdentity, artCrop: found.artCrop };
  const Decks = g().SN_DECKS;
  const swap = Decks.replaceCommander(base, found.id, meta);
  modifica(st, swap.deck, (d) => Decks.replaceCommander(d, found.id, meta).deck);
  if (Array.isArray(found.colorIdentity)) st.identity = found.colorIdentity;
  st.carte[found.id] = found;
  return fine('ok', ['Commander · ', suo(found.name)], swap.previousId
    ? `Ora il commander è [[${found.name}]] e le ricerche restano nei suoi colori. ${swap.previousName ? `[[${swap.previousName}]]` : 'Quello di prima'} torna nel mazzo come carta normale.`
    : `Ho impostato [[${found.name}]] come commander: le ricerche ora restano nei suoi colori.`);
}

// L'LLM interpreta la lista incollata, ma è il SISTEMA a risolvere ogni nome su Scryfall: mai un id inventato dal
// modello, e l'aggiunta resta un'azione esplicita dell'utente.
async function importaLista(st, a) {
  const voci = (Array.isArray(a.carte) ? a.carte : [])
    .map((it) => ({ name: String((it && it.nome) || '').trim(), qty: Math.max(1, Math.floor(Number(it && it.quantita)) || 1) }))
    .filter((it) => it.name);
  const cmdNome = String(a.commander || '').trim();
  const frasiCmd = [];
  if (cmdNome && a.sostituisci_commander === true) {
    const r = await impostaCommander(st, { nome: cmdNome, sostituisci: true });
    frasiCmd.push(piatta(r.riga));
  }
  const candidato = cmdNome && a.sostituisci_commander !== true ? cmdNome : '';
  const cardIds = [];
  const cards = {};
  const qtyById = {};
  const notFound = [];
  // Al primo nome a cui Scryfall non risponde ci si ferma: gli altri aspetterebbero lo stesso servizio fermo.
  let down = null;
  const lookup = async (name) => {
    try { return await g().SN_SCRYFALL.named(name, { signal: st.signal }); } catch (e) {
      if (st.signal.aborted) throw e;
      down = e;
      return null;
    }
  };
  for (const v of voci) {
    const found = await lookup(v.name);
    if (down) break;
    if (found) { if (!cards[found.id]) cardIds.push(found.id); cards[found.id] = found; qtyById[found.id] = v.qty; } else notFound.push(v.name);
  }
  let commanderId = '';
  if (candidato && !down) {
    const found = await lookup(candidato);
    if (found) {
      commanderId = found.id;
      if (!cards[found.id]) cardIds.unshift(found.id);
      cards[found.id] = found;
      qtyById[found.id] = 1;
    } else if (!down) notFound.push(candidato);
  }
  mostraLista(st, { cardIds, cards, title: g().SN_SCRYFALL_Q.listTitle(a.titolo), importPending: { qtyById, commanderId } });
  const n = cardIds.length;
  // Il commander della lista non scavalca quello del mazzo, ma va detto: una scelta dell'utente non sparisce in silenzio.
  const onDeck = await mazzoDiAdesso(st);
  const keptName = onDeck.commanderMeta && onDeck.commanderMeta.name;
  const kept = commanderId && onDeck.commander && commanderId !== onDeck.commander
    ? `La lista indica [[${cards[commanderId].name}]] come commander, ma il mazzo ha già ${keptName ? `[[${keptName}]]` : 'il suo'}: resta quello. Per cambiarlo, tasto destro su [[${cards[commanderId].name}]] → «Imposta come commander».`
    : '';
  if (down) st.retryable = true;
  const frasi = [n ? `Ho riconosciuto ${n} cart${n === 1 ? 'a' : 'e'}: conferma qui sotto quali aggiungere.` : '',
    kept,
    notFound.length ? `Non ho trovato su Scryfall: ${notFound.join(', ')}.` : '',
    down ? `${n ? 'Le altre carte della lista non le ho potute riconoscere' : 'Non ho potuto riconoscere le carte della lista'}: ${scryfallDownText(down)}. Riprova tra poco.` : '']
    .filter(Boolean);
  for (const f of frasi) nota(st, f);
  return {
    esito: n ? 'ok' : 'fallita',
    riga: n ? `Riconosciuta una lista · ${n} ${n === 1 ? 'carta' : 'carte'} da confermare` : 'Lista non riconosciuta',
    perModello: `${[...frasiCmd, n ? `Riconosciute, da confermare dall'utente:\n${righeLista(cardIds, cards, '', { tutte: true })}` : 'Nessuna carta riconosciuta.'].join('\n')}${giaDetta(frasi)}`,
  };
}

// Su richiesta esplicita dell'utente: le carte entrano nella bozza, e la lista della bolla le mostra col ✓ che le toglie.
async function aggiungiCarte(st, a) {
  const Scry = g().SN_SCRYFALL;
  const Q = g().SN_SCRYFALL_Q;
  const Decks = g().SN_DECKS;
  const voci = (Array.isArray(a.carte) ? a.carte : []).filter((v) => v && (v.id || v.nome));
  const base = await mazzoDiAdesso(st);
  const aggiunte = [];
  const cards = {};
  const qty = {};
  const scartate = [];
  let down = null;
  for (const v of voci) {
    let card = null;
    const id = String(v.id || '').trim();
    if (id) card = (await Scry.cards([id], { signal: st.signal }).catch(() => ({})))[id] || st.carte[id] || null;
    if (!card && v.nome) {
      try { card = await Scry.named(String(v.nome), { signal: st.signal }); } catch (e) {
        if (st.signal.aborted) throw e;
        down = e;
        break;
      }
    }
    const chi = String(v.nome || id);
    if (!card) { scartate.push(`«${chi}» non l'ho trovata`); continue; }
    if (card.id === base.commander) { scartate.push(`[[${card.name}]] è già il commander`); continue; }
    if (st.identity && !Q.withinIdentity(card.colorIdentity, st.identity)) { scartate.push(`[[${card.name}]] è fuori dai colori del commander`); continue; }
    if ((st.bozza || base).carte.some((c) => c.scryfall_id === card.id) || aggiunte.includes(card.id)) { scartate.push(`[[${card.name}]] è già nel mazzo`); continue; }
    const n = Math.max(1, Math.floor(Number(v.quantita)) || 1);
    aggiunte.push(card.id);
    cards[card.id] = card;
    qty[card.id] = n;
    st.carte[card.id] = card;
    modifica(st, Decks.addCard(st.bozza || base, card.id, { qty: n }).deck, (d) => Decks.addCard(d, card.id, { qty: n }).deck);
  }
  if (down) st.retryable = true;
  if (aggiunte.length) st.lista = { cardIds: aggiunte, cards, query: '', title: 'aggiunte al mazzo', sort: '', uncheckedIds: [], importPending: null };
  const nomi = aggiunte.map((id) => `[[${cards[id].name}]]`);
  const frasi = [
    aggiunte.length ? `Aggiunt${aggiunte.length === 1 ? 'a' : 'e'} al mazzo: ${nomi.join(', ')}.` : '',
    scartate.length ? `Non aggiunte: ${scartate.join('; ')}.` : '',
    down ? `Le altre non le ho potute cercare: ${scryfallDownText(down)}. Riprova tra poco.` : '',
  ].filter(Boolean);
  for (const f of frasi) nota(st, f);
  return {
    esito: aggiunte.length ? 'ok' : 'fallita',
    riga: aggiunte.length ? ['Aggiunte al mazzo · ', suo(aggiunte.map((id) => cards[id].name).join(', '))] : 'Nessuna carta aggiunta',
    perModello: giaDetta(frasi).trim() || 'Niente da aggiungere.',
  };
}

// L'LLM dà il numero, il tetto lo applica IL SISTEMA: non ci si fida di un modello che dice di averlo già fatto.
async function impostaBudget(st, a) {
  const Decks = g().SN_DECKS;
  const raw = typeof a.euro === 'string' ? a.euro.trim().replace(',', '.') : a.euro;
  const budget = raw === null || raw === undefined || raw === '' ? null : Number(raw);
  if (budget !== null && !(Number.isFinite(budget) && budget >= 0)) {
    return { esito: 'fallita', riga: 'Budget non valido', perModello: 'Il budget va dato come numero in euro, o null per toglierlo.' };
  }
  modifica(st, Decks.setBudget(await mazzoDiAdesso(st), budget), (d) => Decks.setBudget(d, budget));
  const frase = budget === null ? 'Budget rimosso.' : `Budget impostato a ${Decks.budgetTesto(budget)} €.`;
  nota(st, frase);
  return { esito: 'ok', riga: budget === null ? 'Budget · tolto' : `Budget · ${Decks.budgetTesto(budget)} €`, perModello: giaDetta([frase]).trim() };
}

// Calcolatore di probabilità via chat: la simulazione gira qui, locale e gratis, con le condizioni e i lotti del
// riquadro (stessi seed: a parità di condizioni il numero coincide entro l'errore); fra un lotto e l'altro il main respira.
async function calcolaProbabilita(st, a) {
  const Stats = g().SN_DECK_STATS;
  const p = g().SN_SCRYFALL_Q.normalizeProb({
    turn: a.turno, needs: a.servono, game: a.partita === 'multi' ? '' : a.partita, mulligans: a.mulligan, keep: a.tieni, extraDraws: a.pescate_in_piu,
  });
  if (!p) return { esito: 'fallita', riga: 'Probabilità senza dati', perModello: 'Servono il turno e almeno una categoria con quante carte.' };
  const base = await mazzoDiAdesso(st);
  const cats = Stats.categoriesOf(base, st.carte);
  // Una categoria che il mazzo non ha darebbe 0% o mulligan infiniti: si dice.
  const missing = [...new Set([...p.needs, ...p.keep].map((w) => w.tag))].filter((t) => !cats.includes(t));
  let frase;
  let esito = 'ok';
  if (missing.length) {
    esito = 'fallita';
    frase = `Nel mazzo non c'è la categoria ${missing.map((t) => `«${t}»`).join(', ')}`
      + (cats.length ? `: puoi chiedere ${cats.join(', ')}.` : '. Tagga le carte per averne.');
  } else {
    const library = Stats.buildLibrary(base, st.carte);
    // Le metà del mulligan non dette le completa la regola condivisa col riquadro (#791, #791.1).
    const cond = Stats.resolveConditions(p, { categories: cats });
    let hits = 0; let iters = 0;
    for (let seed = 1; seed <= CHAT_PROB_BATCHES && !st.signal.aborted; seed++) {
      const r2 = Stats.simulate({ library, want: p.needs, turn: p.turn, ...cond, iterations: Stats.PROB_BATCH, seed });
      hits += r2.hits; iters += r2.iterations;
      if (hits === 0 || hits === iters) break; // caso certo o impossibile
      await new Promise((res) => setImmediate(res));
    }
    const pct = g().SN_NUMERI.percento(hits / Math.max(1, iters) * 100);
    const wantsTxt = p.needs.map((w) => `${w.n} ${w.tag}`).join(' + ');
    frase = `Probabilità di avere ${wantsTxt} al turno ${p.turn} (${Stats.describeConditions(cond)}): ≈ ${pct} (${iters.toLocaleString('it-IT', { useGrouping: true })} mani simulate).`;
  }
  nota(st, frase);
  return { esito, riga: esito === 'ok' ? `Calcolata una probabilità · turno ${p.turn}` : 'Categoria che il mazzo non ha', perModello: giaDetta([frase]).trim() };
}

// I giudizi li fa IL SISTEMA, con un LLM economico in batch e cache, mai il modello della chat.
async function taggaCarte(st, a) {
  const tags = (Array.isArray(a.tag) ? a.tag : []).map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  if (!tags.length) return { esito: 'fallita', riga: 'Tag non indicati', perModello: 'Mancano i tag.' };
  // Le etichette le ha chieste l'utente in chat: in modalità leggera partono lo stesso.
  const rt = await require('./suRichiesta').suRichiesta(async () => g().SN_DECK_OPINIONS_SVC.autoTag({
    deck: await mazzoDiAdesso(st), cards: st.carte, tags, handleAIRequest: st.ai,
  }));
  if (rt.changed) modifica(st, rt.deck, (d) => g().SN_DECK_OPINIONS.applyTagMembership(d, rt.tags, rt.membership).deck);
  const frase = rt.taggedCount
    ? `Ho taggato ${rt.taggedCount} cart${rt.taggedCount === 1 ? 'a' : 'e'} con: ${tags.join(', ')}. Raggruppa "per tag" per vederle divise.`
    : 'Nessuna carta del mazzo corrisponde ai tag richiesti.';
  nota(st, frase);
  return { esito: rt.taggedCount ? 'ok' : 'fallita', riga: ['Taggate le carte · ', suo(tags.join(', '))], perModello: giaDetta([frase]).trim() };
}

// MAI in automatico, solo su richiesta: calcola in un colpo i pareri mancanti o stantii e li mette in cache.
async function valutaCarte(st, a) {
  const base = await mazzoDiAdesso(st);
  const risultati = a.cosa === 'risultati';
  const targetIds = risultati ? (st.lista && st.lista.cardIds.length ? st.lista.cardIds : st.lastResults) : base.carte.map((c) => c.scryfall_id);
  if (!targetIds.length) {
    const frase = risultati ? 'Non ho una lista di risultati recente da valutare.' : 'Il mazzo è vuoto: non c\'è ancora nulla da valutare.';
    nota(st, frase);
    return { esito: 'fallita', riga: 'Niente da valutare', perModello: giaDetta([frase]).trim() };
  }
  const targetCards = await g().SN_SCRYFALL.cards(targetIds, { signal: st.signal }).catch(() => ({}));
  const re = await g().SN_DECK_OPINIONS_SVC.computeOpinions({
    deck: base, cards: targetCards, cardIds: targetIds, mode: 'stale', wantSintesi: true, handleAIRequest: st.ai,
  });
  const n = Object.keys(re.opinions).length;
  const frasi = [re.sintesi,
    n ? `Parere pronto su ${n} cart${n === 1 ? 'a' : 'e'}: lo leggi passando il mouse su una carta, col modulo «Parere di Filo» attivo nel riquadro del dettaglio (tasto destro sul riquadro per sceglierlo).` : '']
    .filter(Boolean);
  for (const f of frasi) nota(st, f);
  return { esito: n ? 'ok' : 'fallita', riga: `Valutate le carte · ${n}`, perModello: giaDetta(frasi).trim() || 'Nessun parere calcolato.' };
}

async function ordinaLista(st, a) {
  const sort = g().SN_SCRYFALL_Q.listSort(a.ordine, '');
  if (!sort) return { esito: 'fallita', riga: 'Ordine non valido', perModello: 'Ordini validi: cmc, name, price.' };
  if (st.lista) st.lista.sort = sort;
  else st.ordine = sort;
  const ha = !!st.lista || st.lastResults.length > 0;
  return {
    esito: ha ? 'ok' : 'fallita',
    riga: ha ? `Riordinata la lista · per ${SORT_WORDS[sort]}` : 'Nessuna lista da riordinare',
    perModello: ha ? `La lista è ora ordinata per ${SORT_WORDS[sort]}.` : 'Non c\'è una lista da riordinare.',
  };
}

// Svuotare la chat è della pagina, con la sua conferma: il turno finisce qui e non tocca il mazzo.
async function svuotaChat(st) {
  st.clearChat = true;
  return { esito: 'ok', riga: 'Chiesto di svuotare la chat', perModello: 'Filo chiede conferma all\'utente.' };
}

async function carteMostrate(st, a) {
  const k = Math.max(1, Math.floor(Number(a.risposta)) || 1);
  const l = st.liste[k - 1];
  if (!l) return { esito: 'fallita', riga: 'Lista non trovata', perModello: `Nelle risposte precedenti ci sono ${st.liste.length} liste.` };
  const cards = await g().SN_SCRYFALL.cards(l.cardIds, { cacheOnly: true }).catch(() => ({}));
  for (const [id, c] of Object.entries(cards)) st.carte[id] = c;
  return {
    esito: 'ok',
    riga: ['Riletta una lista · ', suo(g().SN_DECK_CHAT.listLabel(l.cardIds.length, l.title))],
    perModello: righeLista(l.cardIds, cards, l.sort, { tutte: true }),
  };
}

const Azioni = require('./chatDeiMazziAzioni')({ fn, FINITO, mazzoDiAdesso, bozzaDi, tieniBozza, modifica, nota, giaDetta, suo, scryfallDownText });
DEFINIZIONI.push(...Azioni.DEFINIZIONI);

const ESEGUI = {
  ...Azioni.ESEGUI,
  cerca_carte: cercaCarte,
  carte_dei_mazzi: carteDeiMazzi,
  imposta_commander: impostaCommander,
  importa_lista: importaLista,
  aggiungi_carte: aggiungiCarte,
  imposta_budget: impostaBudget,
  calcola_probabilita: calcolaProbabilita,
  tagga_carte: taggaCarte,
  valuta_carte: valutaCarte,
  ordina_lista: ordinaLista,
  svuota_chat: svuotaChat,
  carte_mostrate: carteMostrate,
  apri_ricerca: apriRicerca,
};

// Un nome che non c'è o degli argomenti illeggibili tornano al modello come esito, così si corregge da solo.
async function esegui(st, call) {
  const nome = String(call.name || '').trim();
  const f = ESEGUI[nome];
  if (!f) return { esito: 'fallita', riga: 'Azione sconosciuta', perModello: `Lo strumento «${nome.slice(0, 60)}» non esiste.` };
  let a = call.arguments;
  if (typeof a === 'string') {
    try { a = a.trim() ? JSON.parse(a) : {}; } catch (_) {
      return { esito: 'fallita', riga: 'Argomenti illeggibili', perModello: 'Gli argomenti non sono un JSON valido: richiama lo strumento.' };
    }
  }
  a = a && typeof a === 'object' ? a : {};
  const r = await f(st, a, String(call.id || ''));
  // Con qualcosa di non riuscito il modello ha ancora da lavorare, anche se credeva di aver finito.
  return { ...r, finito: a.finito === true && r.esito === 'ok' && !r.resta };
}

module.exports = {
  DEFINIZIONI, TIPI, SORT_WORDS, esegui, righeLista, queryPerModello, piatta, friendlyChatError, rimedioDi, JUDGE_MAX_CARDS,
};
