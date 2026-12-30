// Chat del banco di lavoro di un mazzo: cosa di una bolla si conserva e come si
// rilegge. Logica pura: l'I/O sta in src/main/services/deckChats.js. Prove: tests/unit/deckChat.test.mjs.

(function (global) {
  'use strict';
  if (!global.SN_RIFIUTO_MODELLO && typeof require === 'function') require('./rifiutoModello.js');
  if (!global.SN_DECK_MODIFICHE && typeof require === 'function') { require('./decks.js'); require('./deckModifiche.js'); }

  // Tetto di sicurezza, non di uso: 2500 scambi su un mazzo solo. Oltre, si rifiuta il salvataggio e la pagina
  // lo dice; niente rotazione delle bolle vecchie.
  const MAX_MESSAGES = 5000;

  function str(v) { return typeof v === 'string' ? v : ''; }

  // Ordinamenti di una lista della chat; il primo è il default, e non si salva.
  const SORTS = ['cmc', 'name', 'price'];

  function idList(v) {
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : [];
  }

  function qtyMap(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const out = {};
    for (const [id, q] of Object.entries(v)) {
      const n = Math.floor(Number(q));
      if (id && n > 0) out[id] = n;
    }
    return Object.keys(out).length ? out : null;
  }

  function nameMap(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const out = {};
    for (const [name, id] of Object.entries(v)) {
      if (name && typeof id === 'string' && id) out[name] = id;
    }
    return Object.keys(out).length ? out : null;
  }

  // Dove si toglie l'ostacolo che la bolla nomina: solo i campi da cui SN_CHAT_ERRORS ricava la pagina, così il tasto
  // resta anche riaprendo la chat e nessun indirizzo viaggia nel salvataggio.
  function rimedioDi(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const out = {};
    if (/^[A-Z_]{1,40}$/.test(str(v.code))) out.code = v.code;
    if (v.keyRefused === true) out.keyRefused = true;
    if (v.reason === 'crediti') out.reason = 'crediti';
    const n = Math.floor(Number(v.maxTokens));
    if (n > 0) out.maxTokens = n;
    if (/^[a-z_]{1,20}$/.test(str(v.finishReason))) out.finishReason = v.finishReason;
    return Object.keys(out).length ? out : null;
  }

  // Il lavoro di una risposta, giro per giro (#1372): il pensiero, la nota scritta fra un giro e l'altro e le azioni con
  // il loro esito. Riaprendo la chat la bolla ridisegna da qui il suo filo dell'attesa.
  const TIPO_AZIONE = /^[A-Z_]{1,40}$/;
  // Argomenti che un fornitore accetta di nuovo: un oggetto JSON, non uno rotto.
  const argomentiBuoni = (t) => {
    if (typeof t !== 'string' || t.length > 4000) return false;
    try { const o = JSON.parse(t); return !!o && typeof o === 'object' && !Array.isArray(o); } catch (_) { return false; }
  };
  function attivitaDi(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const giri = (Array.isArray(v.giri) ? v.giri : []).map((x) => {
      if (!x || typeof x !== 'object') return null;
      const voci = (Array.isArray(x.voci) ? x.voci : [])
        .filter((a) => a && TIPO_AZIONE.test(str(a.tipo)))
        .map((a) => {
          // I pezzi della riga: le parole di Filo come testo, un nome che non è suo nel suo riquadro (#2648).
          const parti = (Array.isArray(a.parti) ? a.parti : [])
            .map((p) => (typeof p === 'string' ? p
              : (p && typeof p.citazione === 'string' ? { citazione: p.citazione, ...(p.nuda === true ? { nuda: true } : {}) } : null)))
            .filter((p) => p !== null);
          return {
            tipo: a.tipo, testo: str(a.testo), esito: a.esito === 'fallita' ? 'fallita' : 'ok',
            // Per lo storico del modello. Una lista incollata di centinaia di carte non torna: la rilegge dal mazzo.
            ...(argomentiBuoni(a.argomenti) ? { argomenti: a.argomenti } : {}),
            ...(parti.some((p) => typeof p !== 'string') ? { parti } : {}),
          };
        });
      const pensiero = str(x.pensiero);
      const nota = str(x.nota);
      if (!pensiero && !nota && !voci.length) return null;
      return { ...(pensiero ? { pensiero } : {}), ...(nota ? { nota } : {}), ...(voci.length ? { voci } : {}) };
    }).filter(Boolean);
    if (!giri.length) return null;
    const ms = Math.floor(Number(v.ms));
    return { giri, ...(ms >= 0 ? { ms } : {}) };
  }

  function listaDi(m) {
    const out = {};
    const cardIds = idList(m.cardIds);
    if (cardIds.length) out.cardIds = cardIds;
    // Le righe che il giudice non ha potuto guardare restano segnate anche riaprendo la chat (#382).
    const mostrate = new Set(cardIds);
    const unchecked = idList(m.uncheckedIds).filter((id) => mostrate.has(id));
    if (unchecked.length) out.uncheckedIds = unchecked;
    // Le scartate (#1269) si riaprono anche domani: qui solo gli id, le carte si richiedono quando si aprono.
    const discarded = idList(m.discardedIds).filter((id) => !mostrate.has(id));
    if (discarded.length) out.discardedIds = discarded;
    const query = str(m.query);
    if (query) out.query = query;
    // Titolo e ordinamento della lista (#788) sono della lista come le sue carte: riaprendo la chat restano.
    const title = str(m.title).replace(/\s+/g, ' ').trim();
    if (title && cardIds.length) out.title = title;
    if (cardIds.length && SORTS.includes(m.sort) && m.sort !== SORTS[0]) out.sort = m.sort;
    return out;
  }

  // Solo DATI: lo stato di vista (lista aperta, ragionamento aperto, «già aggiunte» che si ricava dal mazzo di
  // adesso) non si conserva, così alla riapertura le liste vecchie sono chiuse e l'ultima aperta. Il turno
  // (`turn`) è l'identità di una risposta: chi la completa, la riprova o ne salva i nomi la ritrova da lì. Una
  // risposta in volo senza turno non ha nessuno che la aspetti: è interrotta.
  function cleanMessage(m) {
    if (!m || typeof m !== 'object') return null;
    if (m.who === 'user') {
      const text = str(m.text);
      return text ? { who: 'user', text } : null;
    }
    if (m.who !== 'bot') return null;
    const out = { who: 'bot' };
    const turn = str(m.turn);
    if (turn) out.turn = turn;
    // Il ragionamento in un pezzo solo è delle bolle salvate prima del filo dell'attesa: si rilegge, non si scrive più.
    const reasoning = str(m.reasoning);
    if (reasoning) out.reasoning = reasoning;
    const attivita = attivitaDi(m.attivita);
    if (attivita) out.attivita = attivita;
    const names = nameMap(m.nameIds);
    if (names) out.nameIds = names;
    if (m.pending && turn) { out.pending = true; return out; }
    if (m.pending || m.interrupted) { out.interrupted = true; return out; }
    // Fermata dall'utente (#792): resta detta così, col suo Riprova, anche riaprendo la chat.
    // Le carte arrivate prima di fermarsi o di cadere l'utente le ha già viste: restano (#1269).
    if (m.stopped === true) return { ...out, stopped: true, ...listaDi(m) };
    const rimedio = rimedioDi(m.rimedio);
    if (rimedio) out.rimedio = rimedio;
    if (m.error) return { ...out, error: str(m.error) || 'nessuna risposta', ...listaDi(m) };
    const reply = str(m.reply);
    if (reply) out.reply = reply;
    const rifiuto = global.SN_RIFIUTO_MODELLO ? global.SN_RIFIUTO_MODELLO.perIlDisco(m.rifiuto) : null;
    if (rifiuto) out.rifiuto = rifiuto;
    // «Svuota la chat» chiesto a parole: la bolla tiene il suo tasto, così la richiesta sopravvive ad Annulla e ai cambi di mazzo.
    if (m.clearChat === true) out.clearChat = true;
    // Turno andato solo in parte: il tasto Riprova resta anche riaprendo la chat.
    if (m.retryable === true) out.retryable = true;
    Object.assign(out, listaDi(m));
    const qty = qtyMap(m.importQty);
    if (qty) out.importQty = qty;
    const cmd = str(m.importCommanderId);
    if (cmd) out.importCommanderId = cmd;
    // Il lavoro fatto sul mazzo (#977): si annulla e il file si riprende anche dopo un riavvio.
    const modifica = global.SN_DECK_MODIFICHE.pulisci(m.modifica);
    if (modifica) out.modifica = modifica;
    const file = (Array.isArray(m.file) ? m.file : []).map(fileDi).filter(Boolean);
    if (file.length) out.file = file;
    const mazzi = (Array.isArray(m.mazzi) ? m.mazzi : []).map(mazzoDi).filter(Boolean);
    if (mazzi.length) out.mazzi = mazzi;
    const elimina = mazzoDi(m.eliminaMazzo);
    if (elimina) out.eliminaMazzo = elimina;
    return out;
  }

  const mazzoDi = (v) => (v && str(v.id) ? { id: v.id, nome: str(v.nome) } : null);

  // Il file esportato: l'id fra gli scaricamenti (lo apre il main, mai un percorso), e la lista com'era.
  function fileDi(v) {
    if (!v || typeof v !== 'object' || !str(v.id) || !str(v.nome)) return null;
    return {
      id: v.id, nome: v.nome, deckId: str(v.deckId), testo: str(v.testo), firma: str(v.firma),
      carte: Math.max(0, Math.floor(Number(v.carte)) || 0), ...(str(v.commander) ? { commander: v.commander } : {}),
    };
  }

  function cleanChat(list) {
    return Array.isArray(list) ? list.map(cleanMessage).filter(Boolean) : [];
  }

  function fits(list) {
    return (Array.isArray(list) ? list.length : 0) <= MAX_MESSAGES;
  }

  // Una risposta resta «sta pensando» solo finché la pagina che l'ha chiesta è ancora lì ad aspettarla (`isLive`,
  // lo sa il main); altrimenti si rilegge interrotta, col suo turno per «Riprova».
  function forReading(list, isLive) {
    return cleanChat(list).map((m) => {
      if (!m.pending || (typeof isLive === 'function' && isLive(m.turn))) return m;
      const { pending, ...rest } = m;
      return { ...rest, interrupted: true };
    });
  }

  function turnIndex(list, turn) {
    return turn ? list.findIndex((m) => m.who === 'bot' && m.turn === turn) : -1;
  }

  // Le schede non riscrivono mai la chat intera: ognuna manda la SUA modifica, applicata sulla chat salvata di
  // adesso. Così una scheda rimasta indietro (un'altra ha svuotato, o ha scritto nel frattempo) non riporta in
  // vita niente e non cancella il lavoro dell'altra. Risultato: { list } oppure { error }.
  function applyEdit(list, change) {
    const cur = cleanChat(list);
    const c = change && typeof change === 'object' ? change : {};
    if (c.op === 'append') {
      const next = cur.concat(cleanChat(c.messages));
      return fits(next) ? { list: next } : { error: 'too_many' };
    }
    if (c.op === 'fill') {
      const i = turnIndex(cur, str(c.turn));
      const m = cleanMessage({ ...(c.message || {}), who: 'bot', turn: str(c.turn), pending: false, interrupted: false });
      if (i < 0 || !m) return { error: 'gone' };
      if (!m.nameIds && cur[i].nameIds) m.nameIds = cur[i].nameIds;
      cur[i] = m;
      return { list: cur };
    }
    if (c.op === 'drop') {
      // Riprova: via la risposta fallita e la domanda che l'ha chiesta. Una bolla senza turno (salvata prima dei
      // turni) si riconosce dall'essere l'ultima, fallita, dopo la stessa domanda.
      const text = str(c.userText);
      let i = turnIndex(cur, str(c.turn));
      if (i < 0 && !c.turn) {
        const last = cur.length - 1;
        const m = cur[last];
        if (m && m.who === 'bot' && (m.error || m.interrupted || m.stopped || m.pending)) i = last;
      }
      if (i < 0) return { error: 'gone' };
      const from = i > 0 && cur[i - 1].who === 'user' && (!text || cur[i - 1].text === text) ? i - 1 : i;
      cur.splice(from, i - from + 1);
      return { list: cur };
    }
    if (c.op === 'sort') {
      const i = turnIndex(cur, str(c.turn));
      if (i < 0) return { error: 'gone' };
      if (!SORTS.includes(c.sort)) return { error: 'bad_sort' };
      const { sort, ...rest } = cur[i];
      cur[i] = cleanMessage({ ...rest, sort: c.sort });
      return { list: cur };
    }
    // Annullata o rifatta da qualunque strada: la risposta che l'aveva fatta gira il suo tasto (#977).
    if (c.op === 'annullata') {
      const i = cur.findIndex((m) => m.modifica && m.modifica.id === str(c.id));
      if (i < 0) return { error: 'gone' };
      const { annullata, ...rest } = cur[i].modifica;
      cur[i] = { ...cur[i], modifica: c.annullata === true ? { ...rest, annullata: true } : rest };
      return { list: cur };
    }
    if (c.op === 'names') {
      const i = turnIndex(cur, str(c.turn));
      if (i < 0) return { error: 'gone' };
      const names = nameMap({ ...(cur[i].nameIds || {}), ...(nameMap(c.nameIds) || {}) });
      if (names) cur[i] = { ...cur[i], nameIds: names };
      return { list: cur };
    }
    return { error: 'bad_op' };
  }

  // Le carte di una lista nell'ordine scelto. Stabile: a pari valore resta l'ordine della ricerca; una carta senza
  // prezzo va in fondo, non in testa come se fosse gratis.
  function sortIds(ids, cardsById, sort) {
    const by = cardsById || {};
    const list = idList(ids);
    if (sort === 'name') {
      const name = (id) => str(by[id] && by[id].name) || id;
      return list.sort((a, b) => name(a).localeCompare(name(b), 'it', { sensitivity: 'base' }));
    }
    if (sort === 'price') {
      const price = (id) => {
        const p = by[id] && by[id].priceEur;
        return typeof p === 'number' && Number.isFinite(p) ? p : Infinity;
      };
      return list.sort((a, b) => (price(a) === price(b) ? 0 : price(a) - price(b)));
    }
    const cmc = (id) => Number(by[id] && by[id].cmc) || 0;
    return list.sort((a, b) => cmc(a) - cmc(b));
  }

  // La riga di sintesi di una lista: il numero e la frase del modello, o il ripiego. Mai la query (#788).
  // Il titolo si legge dopo il numero: il suo numero davanti si toglie, e la maiuscola di un titolo («Carte che…»)
  // scende, salvo una parola che non è tutta minuscola dopo l'iniziale o un nome di due parole maiuscole (Sol Ring).
  function listLabel(n, title) {
    const count = Math.max(0, Math.floor(Number(n)) || 0);
    let what = str(title).replace(/^\d+\s+(?=\S)/, '').trim();
    if (/^\p{Lu}\p{Ll}*(?=[\s,:;.!?]|$)/u.test(what) && !/^\S+\s+\p{Lu}/u.test(what)) {
      what = what.charAt(0).toLowerCase() + what.slice(1);
    }
    if (!what) return `${count} risultat${count === 1 ? 'o' : 'i'}`;
    return count === 1 ? `1 risultato: ${what}` : `${count} ${what}`;
  }

  // Lo storico per il modello: domande e risposte scritte, niente bolle d'errore o interrotte. Una risposta porta la
  // lista che ha mostrato, col suo ordine e la ricerca esatta: il main la scrive al modello come la vede l'utente (#976).
  function historyFor(msgs) {
    return (msgs || [])
      .filter((m) => m && ((m.who === 'user' && m.text) || (m.who === 'bot' && !m.pending && (m.reply || idList(m.cardIds).length))))
      .map((m) => {
        if (m.who === 'user') return { role: 'user', content: m.text };
        const ids = idList(m.cardIds);
        const giri = (m.attivita && Array.isArray(m.attivita.giri) && m.attivita.giri) || [];
        // Cosa la risposta ha fatto con gli strumenti: il main lo ridà al modello come chiamate vere (#977).
        const chiamate = giri.flatMap((x) => (Array.isArray(x.voci) ? x.voci : []).filter((v) => argomentiBuoni(v.argomenti))
          .map((v) => ({ tipo: v.tipo, argomenti: v.argomenti, esito: `${v.esito === 'fallita' ? 'Non riuscita. ' : ''}${str(v.testo)}` })));
        const ricerca = { ...(str(m.query) ? { query: m.query } : {}), ...(chiamate.length ? { chiamate } : {}) };
        if (!ids.length) return { role: 'assistant', content: m.reply, ...ricerca };
        return {
          role: 'assistant', content: str(m.reply), cardIds: ids, ...ricerca,
          ...(SORTS.includes(m.sort) && m.sort !== SORTS[0] ? { sort: m.sort } : {}),
          ...(str(m.title) ? { title: str(m.title) } : {}),
        };
      });
  }

  // Una risposta fermata a metà: il testo e, a parte, la riga che lo dice ('' se è intera). La riga può stare da sola:
  // il tetto finito nel ragionamento prima di una parola (#1302).
  function rispostaDivisa(reply) {
    const righe = str(reply).split('\n');
    const ultima = righe[righe.length - 1];
    return global.SN_CHAT_ERRORS?.eFraseInterrotta?.(ultima)
      ? { testo: righe.slice(0, -1).join('\n'), nota: ultima }
      : { testo: str(reply), nota: '' };
  }

  // La domanda in `i` è la richiesta di «Continua»: la scrive Filo, quindi resta per il modello ma non si mostra come
  // parole dell'utente. Si ricava dal testo e dalla risposta interrotta sopra, così vale anche per le chat già salvate.
  function eSeguito(msgs, i) {
    const m = msgs[i];
    const prima = msgs[i - 1];
    return !!m && m.who === 'user' && !!m.text && m.text === global.SN_CHAT_ERRORS?.CHIEDI_SEGUITO
      && !!prima && prima.who === 'bot' && !!rispostaDivisa(prima.reply).nota;
  }

  // Le carte che la chat mostra o cita, dalla bolla più recente: è l'ordine in cui servono a chi guarda.
  function cardIdsOf(msgs) {
    const seen = new Set();
    const list = Array.isArray(msgs) ? msgs : [];
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const m = list[i];
      if (!m || m.who !== 'bot') continue;
      for (const id of idList(m.cardIds)) seen.add(id);
      if (typeof m.importCommanderId === 'string' && m.importCommanderId) seen.add(m.importCommanderId);
      const names = nameMap(m.nameIds);
      if (names) for (const id of Object.values(names)) seen.add(id);
    }
    return [...seen];
  }

  global.SN_DECK_CHAT = {
    MAX_MESSAGES, SORTS, cleanMessage, cleanChat, fits, forReading, applyEdit, historyFor, cardIdsOf, sortIds, listLabel,
    rispostaDivisa, eSeguito,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
