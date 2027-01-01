// Le chat con Filo (#525) lette e scritte come segmenti del filo (#866): qui le regole della chat, il disco lo tocca
// solo src/main/services/ilFilo.js. Logica pura di titoli, tipi e ricerca: src/shared/chatArchive.js.
// Niente cap sul numero di chat: il cap È la cancellazione automatica che il #525 esclude.

(function (global) {
  'use strict';

  const CA = () => global.SN_CHAT_ARCHIVE;
  const F = () => global.SN_IL_FILO;
  const T = () => global.SN_FILO_EVENTI.TIPI;

  function uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  // Le nascoste (#1295) restano fuori se non si chiedono: `{ nascoste: true }` tutte, `'solo'` solo quelle.
  const list = (opts) => F().chats(opts);
  const get = (id) => (id ? F().chat(String(id)) : Promise.resolve(null));

  // Per la Cronologia: senza i messaggi, che con anni di chat sarebbero megabyte a ogni apertura della pagina.
  async function listIndex() {
    return (await list()).map((c) => CA().toIndexEntry(c)).filter(Boolean);
  }

  // «Riprova» dopo un turno fallito rimanda la STESSA domanda: senza questo controllo resterebbe scritta due volte.
  // Scatta solo se l'ultimo messaggio è dell'utente ed è identico: dopo una risposta la ripetizione è voluta.
  function senzaRiprova(prima, msgs) {
    const ultimo = prima[prima.length - 1];
    const primo = msgs[0];
    if (!ultimo || !primo) return msgs;
    if (ultimo.role !== 'user' || primo.role !== 'user') return msgs;
    if (String(ultimo.text || '') !== String(primo.text || '')) return msgs;
    return msgs.slice(1);
  }

  function open({ id, onboarding = false, startedAt = null } = {}) {
    const chatId = id ? String(id) : uuid();
    return F().transazione(async (t) => {
      const c = t.chat(chatId);
      if (c) return global.SN_FILO_EVENTI.copiaChat(c);
      await t.scrivi([t.evento(T().CHAT_APERTA, { chat: chatId, onboarding: onboarding ? true : undefined },
        { autore: 'utente', ts: startedAt || undefined })]);
      return global.SN_FILO_EVENTI.copiaChat(t.chat(chatId));
    });
  }

  // Ogni messaggio è un evento del filo, su disco appena esiste. `meta.onboarding` marca l'intervista di benvenuto.
  function append(id, turns, meta) {
    const chatId = id ? String(id) : uuid();
    const list0 = Array.isArray(turns) ? turns : [turns];
    const msgs = list0.map((tt) => CA().toStoredMessage(tt)).filter(Boolean);
    if (!msgs.length) return Promise.resolve(null);
    return F().transazione(async (t) => {
      const c = t.chat(chatId);
      const daAggiungere = senzaRiprova(c ? c.messages : [], msgs);
      const eventi = daAggiungere.map((m) => {
        const { ts, ...msg } = m;
        return t.evento(T().MESSAGGIO, {
          chat: chatId, msg, onboarding: meta && meta.onboarding ? true : undefined,
        }, { autore: m.role === 'user' ? 'utente' : 'filo', ts });
      });
      if (eventi.length) await t.scrivi(eventi);
      // `eids`: con quali eventi il turno è entrato nel filo, per le fonti delle memorie (#872).
      return global.SN_FILO_EVENTI.copiaChat(t.chat(chatId), { ids: true });
    });
  }

  // Ciò che la chat ha letto, come classi di fonte (#530): una chat ripresa dall'archivio non riparte pulita,
  // perché l'archivio dei messaggi tiene solo il nome delle azioni.
  function segnaFonti(id, fonti) {
    if (!id) return Promise.resolve(null);
    id = String(id);
    return F().transazione(async (t) => {
      const c = t.chat(id);
      if (!c) return null;
      const prima = Array.isArray(c.fonti) ? c.fonti : [];
      // Una fonte scaduta alla compattazione e letta di nuovo si riscrive con l'ora nuova (filoEventi, CHAT_FONTI).
      const C = globalThis.SN_COMPATTAZIONE;
      const lato = !!(globalThis.SN_CONTESTO_FILO && globalThis.SN_CONTESTO_FILO.diIncognito(id));
      const viva = (p) => !C || !C.fonteScaduta(p, lato);
      const nuove = (Array.isArray(fonti) ? fonti : []).filter((f) => f && Number.isInteger(f.classe)
        && !prima.some((p) => p && p.chiave === f.chiave && p.classe === f.classe && viva(p) && !(Date.parse(f.ts) > Date.parse(p.ts))));
      if (nuove.length) await t.scrivi([t.evento(T().CHAT_FONTI, { chat: id, fonti: nuove }, { autore: 'filo' })]);
      return global.SN_FILO_EVENTI.copiaChat(t.chat(id));
    });
  }

  // Ritorna la chat chiusa, o null se non c'è niente da chiudere: una home aperta e mai usata non è una conversazione.
  // `fine`: chiusa apposta dall'utente, non da una scheda che se ne va (src/shared/filoCoda.js, chatCorrente).
  function close(id, { fine = false } = {}) {
    if (!id) return Promise.resolve(null);
    id = String(id);
    return F().transazione(async (t) => {
      const c = t.chat(id);
      if (!c) return null;
      if (!c.messages.length) {
        await t.scrivi([t.evento(T().CANCELLAZIONE, { chat: id }, { autore: 'utente' })]);
        return null;
      }
      if (!c.closedAt || (fine && !c.finita)) {
        await t.scrivi([t.evento(T().CHAT_CHIUSA, { chat: id, fine: fine ? true : undefined }, { autore: 'utente' })]);
      }
      return global.SN_FILO_EVENTI.copiaChat(t.chat(id));
    });
  }

  function scriviTitolo(t, c, campi, autore) {
    return t.scrivi([t.evento(T().CHAT_TITOLO, {
      chat: c.id,
      title: campi.title,
      kind: campi.kind,
      titleByUser: campi.titleByUser ? true : undefined,
      kindByUser: campi.kindByUser ? true : undefined,
      triagedCount: c.messages.length,
    }, { autore })]);
  }

  // Titolo e tipo scelti DALL'UTENTE vincono e non vengono più riscritti dal classificatore.
  function setUserTriage(id, { title, kind } = {}) {
    if (!id) return Promise.resolve(null);
    id = String(id);
    return F().transazione(async (t) => {
      const c = t.chat(id);
      if (!c) return null;
      const campi = { title: c.title, kind: c.kind, titleByUser: !!c.titleByUser, kindByUser: !!c.kindByUser };
      if (title != null) {
        const pulito = String(title).replace(/\s+/g, ' ').trim();
        if (pulito) { campi.title = CA().clampTitle(pulito); campi.titleByUser = true; }
      }
      if (kind != null) { campi.kind = CA().normalizeKind(kind); campi.kindByUser = true; }
      await scriviTitolo(t, c, campi, 'utente');
      return global.SN_FILO_EVENTI.copiaChat(t.chat(id));
    });
  }

  // Titolo e tipo del classificatore (li calcola chi ha il modello: handlers.js).
  function setTriage(id, { title, kind } = {}) {
    if (!id) return Promise.resolve(null);
    id = String(id);
    return F().transazione(async (t) => {
      const c = t.chat(id);
      if (!c) return null;
      const campi = { title: c.title, kind: c.kind };
      if (title && !c.titleByUser) campi.title = CA().clampTitle(title);
      if (c.kindByUser) {
        // L'utente ha già detto dove va questa chat: il modello non lo smentisce.
      } else if (c.onboarding) {
        // L'intervista di benvenuto resta una conversazione qualunque cosa dica il modello.
        campi.kind = CA().KIND_TALK;
      } else if (kind == null) {
        // Classificatore senza risposta: il tipo resta IGNOTO (si riprova alla partenza dopo), non «conversazione».
        campi.kind = null;
      } else {
        campi.kind = CA().normalizeKind(kind);
      }
      await scriviTitolo(t, c, campi, 'filo');
      return global.SN_FILO_EVENTI.copiaChat(t.chat(id));
    });
  }

  // Va (ri)classificata se non lo è mai stata o se da allora la conversazione è andata avanti: un «comando»
  // diventato discussione resterebbe nascosto sotto il filtro.
  function needsTriage(chat) {
    if (!chat) return true;
    if (chat.titleByUser && chat.kindByUser) return false;
    if (!chat.kind || !chat.title) return true;
    const n = Array.isArray(chat.messages) ? chat.messages.length : 0;
    return Number(chat.triagedCount) !== n;
  }

  // Il testo di una chat cancellata se ne va anche dalle sue copie: cache, richieste ai modelli, vettori ed esiti
  // tenuti per il contesto della chat, righe del diario della compattazione (#868).
  async function dimenticaCopie(chat) {
    try { global.SN_CONTESTO_FILO?.dimentica(chat.id); } catch (_) {}
    await global.SN_RICORDI_FILO?.dimentica(chat.id);
    await global.SN_COMPATTAZIONE?.dimenticaChat(chat.id).catch((e) => console.warn('[Filo] diario della chat cancellata:', e?.message || e));
    // Le immagini delle sue risposte (#2272): la copia che nessun'altra chat nomina sparisce dal disco.
    try { require('./copieIcone').togliSeOrfane(global.SN_IMMAGINI_RISPOSTA.copieDi(chat.messages)); } catch (_) {}
    await ripulisciCopie((chat.messages || []).map((m) => m && m.text), inizioDi(chat));
  }

  async function ripulisciCopie(testi, inizio) {
    const forme = CA().formeDaDimenticare(testi);
    if (!forme.length) return;
    const C = global.SN_AI_CACHE;
    const H = global.SN_HISTORY;
    if (C && C.togli) await C.togli((e) => CA().riguardaChat(e, forme));
    // La Cronologia AI può essere di centinaia di MB (#1259): la si ripulisce dopo, a pezzi, senza tenere ferma la
    // cancellazione; chi deve sapere quando ha finito aspetta `copieDimenticate()`.
    if (H && H.redigi) {
      const ripulita = H.redigi((it) => (CA().riguardaChat([it.input, it.output], forme)
        ? { ...it, input: CA().redigiChat(it.input, forme), output: CA().redigiChat(it.output, forme) }
        : it), { inizio, grezza: CA().filtroGrezzo(forme) })
        .catch((e) => console.warn('[Filo] Cronologia AI della chat cancellata:', e?.message || e));
      copieInCorso = Promise.all([copieInCorso, ripulita]);
    }
  }

  // Prima di questo istante nessuna richiesta poteva portare la chat (#1259). Un messaggio senza ora: nessun limite.
  function inizioDi(chat) {
    const ore = [chat.startedAt, ...(chat.messages || []).map((m) => m && m.ts)]
      .map((t) => (typeof t === 'number' ? t : Date.parse(t)));
    if (!ore.length || ore.some((t) => !Number.isFinite(t))) return null;
    return Math.min(...ore) - 60_000;
  }

  let copieInCorso = Promise.resolve();

  // Righe di memoria dimenticate per sempre (#1541), `null` tutta la memoria: se ne vanno dai campi di memoria delle
  // richieste in Cronologia AI e dalle uscite di chi scrive la memoria, anche in cache, e dalle copie dei turni passati che
  // tornano al modello (#3267). I messaggi delle chat restano. `cerano`: con `null`, le righe che la memoria aveva.
  // `diario`: righe del diario delle conversazioni (#1563.2), anche senza la loro ora o la loro data (un'azione porta la
  // correzione com'è stata scritta); in cache e in Cronologia AI se ne vanno come i messaggi di una chat cancellata.
  async function dimenticaMemoria(righe, { cerano = [], diario = [] } = {}) {
    const tutta = righe == null;
    const piene = (l) => (Array.isArray(l) ? l : [l]).filter((t) => typeof t === 'string' && t.trim());
    const testi = tutta ? [] : piene(righe);
    const senzaTesta = global.SN_FILO_COMPATTAZIONE?.senzaTesta || ((t) => t);
    const delDiario = piene(piene(diario).flatMap((t) => [t, senzaTesta(t)]));
    const ricordi = [...(tutta ? cerano : testi), ...delDiario];
    if (!tutta && !ricordi.length) return;
    try { global.SN_CONTESTO_FILO?.dimenticaRicordi(ricordi); } catch (e) { console.warn('[Filo] memoria nei turni passati:', e?.message || e); }
    if (delDiario.length) await ripulisciCopie(delDiario, null);
    if (!tutta && !testi.length) return;
    const C = global.SN_AI_CACHE;
    const H = global.SN_HISTORY;
    const tocca = (v) => tutta || CA().riguardaMemoria(v, testi);
    if (C && C.togli) await C.togli((e) => C.scriveMemoria(e.action) && tocca(e.text));
    if (!H || !H.redigi) return;
    await H.redigi((it) => {
      const inp = (tutta || H.memoriaDi(it.input).some(tocca)) ? H.senzaMemoria(it.input) : it.input;
      const out = C && C.scriveMemoria(it.action) && it.output && tocca(it.output)
        ? (tutta ? '' : CA().redigiMemoria(it.output, testi)) : it.output;
      return inp === it.input && out === it.output ? it : { ...it, input: inp, output: out };
    });
  }

  // Cancellare è un evento in coda, e il contenuto della chat sparisce anche dal file.
  async function remove(id) {
    if (id) {
      id = String(id);
      const tolta = await F().transazione(async (t) => {
        const c = t.chat(id);
        if (!c) return null;
        await t.scrivi([t.evento(T().CANCELLAZIONE, { chat: id }, { autore: 'utente' })]);
        return c;
      });
      if (tolta) await dimenticaCopie(tolta).catch((e) => console.warn('[Filo] copie della chat cancellata:', e?.message || e));
    }
    return list();
  }

  // Nascondere si disfa: la chat resta intera nel filo, esce da ciò che si vede e da ciò che Filo ha davanti (#1295).
  // Ritorna la chat com'è adesso, o null se non c'è.
  function nascondi(id, nascosta = true) {
    if (!id) return Promise.resolve(null);
    id = String(id);
    return F().transazione(async (t) => {
      const c = t.chat(id);
      if (!c) return null;
      if (!!c.nascosta !== !!nascosta) {
        await t.scrivi([t.evento(T().CHAT_NASCOSTA, { chat: id, nascosta: !!nascosta }, { autore: 'utente' })]);
      }
      return global.SN_FILO_EVENTI.copiaChat(t.chat(id));
    });
  }

  // Le chat rimaste aperte perché l'app è stata chiusa di colpo: alla partenza dopo si chiudono e si classificano.
  // Quelle delle altre app (#974) no: nome e tipo li hanno dalla nascita, e restano aperte finché l'app le continua.
  async function listDangling() {
    return (await list({ nascoste: true })).filter((c) => !c.app && !c.closedAt && c.messages.length);
  }

  // Le chat chiuse ancora senza titolo e tipo (classificazione non riuscita, o conversazione andata avanti).
  async function listUntriaged() {
    return (await list({ nascoste: true })).filter((c) => !c.app && c.closedAt && needsTriage(c));
  }

  async function clear() {
    const tutte = await list({ nascoste: true });
    const ids = tutte.map((c) => c.id);
    if (ids.length) {
      await F().transazione((t) => t.scrivi(ids.map((id) => t.evento(T().CANCELLAZIONE, { chat: id }, { autore: 'utente' }))));
    }
    try { require('./copieIcone').togliSeOrfane(tutte.flatMap((c) => global.SN_IMMAGINI_RISPOSTA.copieDi(c.messages))); } catch (_) {}
    try { global.SN_CONTESTO_FILO?.dimentica(null); } catch (_) {}
    await global.SN_RICORDI_FILO?.dimentica(null).catch(() => {});
    await global.SN_COMPATTAZIONE?.dimenticaChat(null).catch(() => {});
    return [];
  }

  global.SN_FILO_CHATS = {
    list, listIndex, get, needsTriage, listDangling, listUntriaged, uuid, open, append, close, setTriage, setUserTriage,
    remove, clear, segnaFonti, nascondi, dimenticaMemoria, copieDimenticate: () => copieInCorso,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
