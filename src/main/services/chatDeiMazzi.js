// Il turno della chat dei Mazzi sul motore a strumenti della chat principale (#976): stessa strada verso il modello
// (handleAIRequest con gli strumenti: esclusioni e chi ha servito li tiene lei) e stessi eventi del filo dell'attesa (#1372).
// Gli strumenti stanno in chatDeiMazziStrumenti.js. Prove: tests/decks-chat-strumenti.spec.mjs e gli spec decks-chat*.
'use strict';

const S = require('./chatDeiMazziStrumenti');
const { problemiNuovi } = require('./chatDeiMazziAzioni');
const Annulla = require('./deckAnnulla');
const Esporta = require('./deckEsporta');
require('../../shared/filoContesto.js');

// Giri di strumenti in un turno: una richiesta normale ne usa uno o due, una query da correggere tre o quattro.
// All'ultimo il modello non può più chiamarne e risponde con quello che ha.
const MAX_GIRI = 8;
// Lo storico arriva al modello con le liste delle ultime risposte scritte per esteso (fino a tante righe); le più vecchie
// col solo titolo: le rilegge con carte_mostrate.
const LISTE_PER_ESTESO = 3;
const RIGHE_DI_STORICO = 30;
// Quanto storico arriva al modello, in token stimati: sta nella finestra dei modelli in uso col mazzo e gli esiti accanto.
// Oltre, cadono le risposte più vecchie; le richieste dell'utente restano, perché una regola detta all'inizio vale ancora.
const TOKEN_DI_STORICO = 60_000;
const ULTIME_SEMPRE = 4;
const FERMATI_PRIMA_TTL_MS = 60_000;
// Le modifiche che il modello può annullare per numero. Più indietro ci arriva il tasto sotto la risposta che le ha fatte.
const MODIFICHE_NEL_CONTESTO = 15;

module.exports = function creaChatDeiMazzi(ctx) {
  const { handleAIRequest } = ctx;
  const { ACTIONS, PROMPTS } = globalThis.SN_CONST;
  const Tools = globalThis.SN_ACTION_TOOLS;
  const Store = () => globalThis.SN_DECK_STORE;
  const Scry = () => globalThis.SN_SCRYFALL;

  // Turni in volo, per fermarli davvero (#792): reqId → { ac, wcId, committing }. Un «Ferma» arrivato prima che il suo
  // turno si registri si tiene da parte, e vale quando il turno parte.
  const inVolo = new Map();
  const fermatiPrima = new Map();

  function stoppedError() {
    const e = new Error('risposta fermata dall\'utente');
    e.name = 'AbortError';
    e.code = 'ABORT_ERR';
    return e;
  }

  // Ferma solo la scheda che ha avviato il turno. Mentre il mazzo si sta scrivendo la risposta è già arrivata, e
  // arriva anche alla pagina (`fermato: false`): fermarla lì lascerebbe il mazzo cambiato senza dire perché.
  function ferma(msg, sender) {
    const reqId = String(msg?.reqId || '');
    if (!reqId) return { ok: false, error: 'missing' };
    const wcId = sender && sender.wc ? sender.wc.id : null;
    const t = inVolo.get(reqId);
    if (!t) {
      const ora = Date.now();
      for (const [k, v] of fermatiPrima) if (ora - v.at > FERMATI_PRIMA_TTL_MS) fermatiPrima.delete(k);
      fermatiPrima.set(reqId, { wcId, at: ora });
      return { ok: true, fermato: true };
    }
    if (t.wcId !== wcId) return { ok: false, code: 'forbidden', error: 'forbidden' };
    if (t.committing) return { ok: true, fermato: false };
    t.ac.abort();
    return { ok: true, fermato: true };
  }

  // Il modello che giudicherà le carte: i giudizi salvati valgono solo per lui. '' se non è configurato.
  async function modelloGiudice() {
    try {
      const settings = await ctx.getEffectiveSettings();
      const chain = ctx.buildAttemptChain(settings, ctx.modelForAction(settings, ACTIONS.DECKS_SEARCH_FILTER), ACTIONS.DECKS_SEARCH_FILTER);
      return chain[0] ? `${chain[0].provider || ''}/${chain[0].model || ''}` : '';
    } catch (_) { return ''; }
  }

  // Quello che la richiesta dà per scontato e il giudice non vede altrove (#382): il commander del mazzo, le carte del
  // mazzo se il criterio lo richiama, e le richieste di prima quando il modello non ha scritto un criterio.
  async function contestoGiudice({ deck, criterion, previousAsks, deckNames }) {
    const out = [];
    const meta = deck && deck.commanderMeta;
    if (deck && deck.commander) {
      const c = (await Scry().cards([deck.commander]).catch(() => ({})))[deck.commander];
      const body = c
        ? [c.name, c.manaCost ? `costo ${c.manaCost}` : '', c.typeLine, c.oracleText ? `— ${c.oracleText.replace(/\n/g, ' ')}` : '']
          .filter(Boolean).join(' · ')
        : String((meta && meta.name) || '');
      if (body) out.push(`Il commander del mazzo è ${body}`);
    }
    // Stesso metro dei tag contestuali: la lista entra solo se serve, perché ogni carta aggiunta la cambia.
    const asks = [criterion, ...previousAsks].join(' ');
    if (deckNames.length && !globalThis.SN_DECK_OPINIONS.isContextFreeTag(asks)) {
      out.push(`Carte già nel mazzo: ${deckNames.join(', ')}`);
    }
    if (previousAsks.length) {
      out.push(`Richieste precedenti dell'utente in questa chat, dalla più vecchia:\n${previousAsks.map((t) => `- «${t}»`).join('\n')}`);
    }
    return out.join('\n');
  }

  // Riga di contesto per il prompt: l'id solo dove serve al modello, cioè negli altri mazzi.
  function cardLine(entry, card, withId) {
    const name = (card && card.name) || entry.scryfall_id;
    const tags = (entry.tags && entry.tags.length) ? ` — tag: ${entry.tags.join(', ')}` : '';
    return withId ? `  - ${name} [id: ${entry.scryfall_id}]${tags}` : `  - ${name}${tags}`;
  }

  // Le carte del mazzo aperto, con ciò che serve a scegliere «quelle sopra i 6 mana» o «le creature» (#977): copie, costo
  // e tipo. Il gruppo solo dove l'utente l'ha cambiato.
  function rigaMazzo(entry, card, vista) {
    const D = globalThis.SN_DECKS;
    const copie = entry.qty > 1 ? `${entry.qty}× ` : '';
    const dati = card ? ` · costo ${Number(card.cmc) || 0} · ${D.tipoOf(card)}` : '';
    const spostata = entry.gruppo_override && entry.gruppo_override[vista] ? ` · nel gruppo «${entry.gruppo_override[vista]}»` : '';
    return `  - ${copie}${(card && card.name) || entry.scryfall_id}${dati}${spostata}${entry.tags.length ? ` — tag: ${entry.tags.join(', ')}` : ''}`;
  }

  // Cosa ha davanti l'utente, detto dalla pagina: serve a «questa», «chiudi le terre», «il drago che sto guardando».
  function quelloCheVede(deck, vista, known) {
    const D = globalThis.SN_DECKS;
    const v = vista && typeof vista === 'object' ? vista : {};
    const nomi = globalThis.SN_DECK_MODIFICHE.NOMI_VISTA;
    const chiusi = (Array.isArray(v.gruppiChiusi) ? v.gruppiChiusi : []).filter((x) => typeof x === 'string');
    const gruppi = D.groupDeck(deck, known).map((x) => `${x.name}${chiusi.includes(x.name) ? ' (chiuso)' : ''}`);
    const carta = known[v.carta];
    return [
      `Elenco raggruppato per ${nomi[deck.raggruppamento]}: ${gruppi.join(', ') || 'nessun gruppo'}`,
      carta ? `Carta che sta guardando: ${carta.name}` : '',
    ].filter(Boolean).join('\n');
  }

  // La stessa strada del tasto destro sulla lista: la porta delle uscite, poi una scheda nuova.
  async function apriScheda(url, sender) {
    const win = ctx.winOf && ctx.winOf(sender);
    if (!win || !win._filoTabs) return { aperto: false };
    const origine = { tipo: 'filo', gesto: require('./permessiPagine').gestoDellUtente(sender.wc) };
    return ctx.apriDaFilo(url, { wc: sender.wc, avvisa: false, apri: () => win._filoTabs.openTab(url, { origine }) });
  }

  const idList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x).slice(0, 5000) : []);

  // Lo storico dalla pagina, con le liste che ogni risposta ha mostrato (#976): il modello le legge nell'ordine a
  // schermo, così «le prime tre di prima» sono quelle che vede l'utente.
  async function storicoConLeListe(raw) {
    const voci = (Array.isArray(raw) ? raw : [])
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({
        role: m.role, content: m.content,
        ...(m.role === 'assistant' && typeof m.query === 'string' && m.query ? { query: m.query } : {}),
        chiamate: m.role === 'assistant' && Array.isArray(m.chiamate) ? m.chiamate : [],
        ...(m.role === 'assistant' && idList(m.cardIds).length
          ? { cardIds: idList(m.cardIds), sort: String(m.sort || ''), title: typeof m.title === 'string' ? m.title : '' } : {}),
      }));
    const liste = voci.filter((m) => m.cardIds).reverse();
    const ids = [...new Set(liste.slice(0, LISTE_PER_ESTESO).flatMap((l) => l.cardIds))];
    const cards = ids.length ? await Scry().cards(ids, { cacheOnly: true }).catch(() => ({})) : {};
    const testoDi = (m) => {
      // La ricerca esatta (col filtro dei colori) è quella del tasto destro sulla lista: senza, il modello ne inventa una (#1269).
      const query = m.query ? S.queryPerModello(m.query) : '';
      if (!m.cardIds) {
        return { role: m.role, content: query ? `${m.content}\n\n[Ricerca esatta su Scryfall di questa risposta: ${query} — nessuna carta in lista]` : m.content };
      }
      const k = liste.indexOf(m) + 1;
      const label = globalThis.SN_DECK_CHAT.listLabel(m.cardIds.length, m.title);
      const corpo = k <= LISTE_PER_ESTESO
        ? `, nell'ordine in cui la vede l'utente:\n${S.righeLista(m.cardIds, cards, m.sort, { max: RIGHE_DI_STORICO })}`
        : ': rileggila con carte_mostrate.';
      return { role: 'assistant', content: `${m.content}\n\n[Lista ${k} mostrata con questa risposta, «${label}»${query ? ` (ricerca esatta su Scryfall: ${query})` : ''}${corpo}]` };
    };
    // Le azioni di una risposta tornano come chiamate vere: lette solo come frasi («Tolta…»), il modello le imita e dice
    // fatto senza chiamare lo strumento, 3 volte su 13 azioni in fila col modello vero (#977).
    const scritte = voci.map((m, i) => {
      const calls = m.chiamate.map((c, j) => ({ id: `prima_${i}_${j}`, name: Object.keys(S.TIPI).find((n) => S.TIPI[n] === c.tipo), arguments: String(c.argomenti || '{}'), esito: String(c.esito || '') }))
        .filter((c) => c.name);
      if (!calls.length) return [testoDi(m)];
      return [Tools.assistantMessage({ text: '', toolCalls: calls }), ...calls.map((c) => Tools.toolMessage(c.id, c.esito)), testoDi(m)];
    });
    const { tenute, avviso } = entroIlPeso(voci, scritte);
    return { messages: scritte.filter((_, i) => tenute.has(i)).flat(), liste, avviso };
  }

  // Prima le ultime battute, poi le richieste dell'utente, poi le risposte dalla più recente, finché ci stanno.
  function entroIlPeso(voci, scritte) {
    const peso = (i) => globalThis.SN_FILO_CONTESTO.stimaToken(JSON.stringify(scritte[i]));
    const dalFondo = voci.map((_, i) => i).reverse();
    const tenute = new Set(dalFondo.slice(0, ULTIME_SEMPRE));
    let spazio = TOKEN_DI_STORICO - [...tenute].reduce((n, i) => n + peso(i), 0);
    const fuori = { user: 0, assistant: 0 };
    for (const ruolo of ['user', 'assistant']) {
      for (const i of dalFondo) {
        if (tenute.has(i) || voci[i].role !== ruolo) continue;
        // Il primo che non ci sta chiude il suo ruolo: un buco in mezzo si leggerebbe come una conversazione intera.
        if (!fuori[ruolo] && peso(i) <= spazio) { spazio -= peso(i); tenute.add(i); } else fuori[ruolo] += 1;
      }
    }
    if (!fuori.user && !fuori.assistant) return { tenute, avviso: '' };
    const mancano = [fuori.assistant ? `${fuori.assistant} tue risposte` : '', fuori.user ? `${fuori.user} richieste dell'utente` : ''].filter(Boolean).join(' e ');
    return { tenute, avviso: `\n\nLA CONVERSAZIONE È PIÙ LUNGA DI COSÌ: nello storico che leggi mancano, dall'inizio, ${mancano}. `
      + `${fuori.user ? '' : 'Le richieste dell\'utente ci sono tutte, e i vincoli che ha dato all\'inizio valgono ancora. '}`
      + 'Le liste delle risposte che mancano si rileggono con carte_mostrate: i numeri continuano dopo l\'ultimo che vedi. '
      + 'Se l\'utente richiama qualcosa che qui non c\'è, digli che non lo leggi più invece di indovinare.' };
  }

  // Il turno finito diventa vero (#977): prima gli annulli chiesti, poi le modifiche in una scrittura sola (una richiesta,
  // un «Annulla»), poi la lista esportata. Torna le righe da mettere nella risposta e ciò che la pagina deve sapere.
  async function scrivi(st, sender) {
    const D = globalThis.SN_DECKS;
    const Mod = globalThis.SN_DECK_MODIFICHE;
    const out = { prima: [], dopo: [], risposta: {} };
    const conta = (n) => `${n} ${n === 1 ? 'carta' : 'carte'}, commander incluso`;
    const era = new Map(); // mazzo toccato → com'era all'inizio
    let ora = null;
    if (st.annulli.length || st.modifiche.length) for (const d of await Store().list()) era.set(d.id, d);
    for (const a of st.annulli) {
      const r = await Annulla.esegui({ deckId: st.deck.id, id: a.id, verso: a.verso });
      out.prima.push(r.frase);
      if (!r.ok) continue;
      (out.risposta.annullate ||= []).push({ id: r.id, annullata: r.annullata });
      if (r.decks[st.deck.id]) ora = r.decks[st.deck.id];
    }
    let modifica = null;
    const toccati = new Map();
    if (st.modifiche.length) {
      const r = await Store().cambia((mondo) => { for (const f of st.modifiche) f(mondo); });
      ora = r.mondo.get(st.deck.id) || ora;
      modifica = r.modifica;
      for (const c of r.cambiati) toccati.set(c.deck.id, c.deck);
    }
    if (ora) {
      out.risposta.deck = ora;
      toccati.set(ora.id, ora);
    }
    for (const [id, d] of toccati) {
      const p = era.get(id);
      if (!p) continue;
      const qui = id === st.deck.id;
      const cambiaNumero = D.totale(p) !== D.totale(d);
      out.dopo.push(...problemiNuovi(p, d, st.carte).map((f) => (qui ? f : `In «${d.nome}»: ${f}`)));
      if (!qui && cambiaNumero) out.dopo.push(`«${d.nome}» ora ha ${conta(D.totale(d))}.`);
      // Il totale sta nella riga di «Annulla»; un turno che ha solo annullato non ne ha una sua, e lo dice a parole.
      if (qui && cambiaNumero && !modifica) out.dopo.push(`Ora ${conta(D.totale(d))}.`);
      if (qui) {
        const diff = Mod.differenza(p, d);
        const toccate = diff ? diff.carte.filter((c) => c.dopo).map((c) => c.id) : [];
        if (toccate.length) out.risposta.toccate = toccate;
        if (modifica) out.risposta.modifica = { id: modifica.id, parti: modifica.parti, ...(cambiaNumero ? { totale: D.totale(d) } : {}) };
      }
    }
    if (modifica && !out.risposta.modifica) out.risposta.modifica = { id: modifica.id, parti: modifica.parti };
    for (const { foto, soloTesto } of st.esporta) {
      const avvisi = Esporta.avvisi(foto);
      if (soloTesto) {
        const ok = await require('./copiaUnica').copia({ testo: foto.testo }, ctx.winOf ? ctx.winOf(sender) : null);
        out.dopo.push(ok ? 'La lista è negli appunti: incollala dove ti serve.' : 'Non sono riuscito a copiare la lista. Riprova, o chiedimi il file.', ...avvisi);
        continue;
      }
      try {
        const file = await Esporta.salva(foto, ctx.winOf ? ctx.winOf(sender) : null);
        (out.risposta.file ||= []).push(file);
        out.dopo.push('Ho salvato la lista nella cartella dei download.', ...avvisi);
      } catch (e) {
        console.warn('[Filo] mazzo non esportato:', (e && e.message) || e);
        out.dopo.push(`Non ho salvato il file: ${Esporta.perche(e)}`);
      }
    }
    // Tre mazzi esportati insieme: la stessa frase una volta sola, i file tutti.
    out.dopo = [...new Set(out.dopo)];
    return out;
  }

  async function turno(msg, sender) {
    const wc = sender && sender.wc;
    const reqId = msg?.reasoningReqId ? String(msg.reasoningReqId) : '';
    // Fermabile da subito, prima di qualunque attesa. Pagina chiusa o ricaricata: la risposta non la leggerebbe nessuno.
    const ac = new AbortController();
    const { signal } = ac;
    const volo = { ac, wcId: wc ? wc.id : null, committing: false };
    if (reqId) {
      inVolo.set(reqId, volo);
      const prima = fermatiPrima.get(reqId);
      if (prima) {
        fermatiPrima.delete(reqId);
        if (prima.wcId === volo.wcId) ac.abort();
      }
    }
    const Chats = globalThis.SN_DECK_CHATS_SVC;
    const smettiDiGuardare = Chats && Chats.onLeave ? Chats.onLeave(wc, () => ac.abort()) : () => {};
    // Gli stessi canali della chat principale: la pagina li disegna col blocco del filo dell'attesa.
    const push = (canale, dati) => {
      if (!reqId || !wc || wc.isDestroyed?.()) return;
      try { wc.send(canale, { reqId, ...dati }); } catch (_) {}
    };
    // Il lavoro del turno, giro per giro: la bolla lo salva e lo ridisegna riaprendo la chat.
    const t0 = Date.now();
    const giri = [];
    const attivita = () => ({
      ms: Date.now() - t0,
      giri: giri.filter((x) => x.pensiero || x.nota || x.voci.length),
    });
    const fermata = () => ({ ok: false, stopped: true, error: 'fermata', attivita: attivita() });
    // Ogni chiamata al modello del turno porta il segnale, compresi giudice, tag e pareri: fermato, non ne parte un'altra.
    const ai = (args) => (signal.aborted ? Promise.reject(stoppedError())
      : handleAIRequest({ ...args, signal: args && args.signal ? AbortSignal.any([args.signal, signal]) : signal }));
    try {
      const text = String(msg?.text || '').trim();
      if (!text) return { ok: false, error: 'empty' };
      const deckId = String(msg?.deckId || '');
      const deck = deckId ? await Store().get(deckId) : null;
      if (!deck) return { ok: false, error: 'not_found' };

      // Contesto: nomi e tag del mazzo corrente e degli altri, per le richieste cross-mazzo.
      const all = await Store().list();
      const others = all.filter((d) => d.id !== deck.id);
      const allIds = [];
      for (const d of [deck, ...others]) for (const c of d.carte) allIds.push(c.scryfall_id);
      const vista = msg?.vista && typeof msg.vista === 'object' ? msg.vista : {};
      if (typeof vista.carta === 'string' && vista.carta) allIds.push(vista.carta);
      const known = await Scry().cards(allIds, { signal }).catch(() => ({}));
      const fatte = (await Annulla.elenco(deck.id)).slice(0, MODIFICHE_NEL_CONTESTO);
      const racconti = await Annulla.racconta(fatte, deck.id);
      const identity = (deck.commanderMeta && Array.isArray(deck.commanderMeta.colors)) ? deck.commanderMeta.colors : null;
      const sys = PROMPTS.decksChat({
        deckName: deck.nome,
        commanderName: deck.commanderMeta && deck.commanderMeta.name,
        identity: identity ? globalThis.SN_SCRYFALL_Q.identityCode(identity) : '',
        deckCards: deck.carte.map((c) => rigaMazzo(c, known[c.scryfall_id], deck.raggruppamento)).join('\n'),
        view: quelloCheVede(deck, vista, known),
        changes: fatte.map((m, i) => `${i + 1}. ${m.annullata ? '(annullata) ' : ''}${racconti[i].replace(/\[\[|\]\]/g, '').replace(/\{\{([^|{}]*)\|([^{}]*)\}\}/g, '$2')}`).join('\n'),
        otherDecks: others.map((d) => (
          `Mazzo "${d.nome}"${d.commanderMeta && d.commanderMeta.name ? ` (commander: ${d.commanderMeta.name})` : ''}:\n` +
          (d.carte.length ? d.carte.map((c) => cardLine(c, known[c.scryfall_id], true)).join('\n') : '  (vuoto)')
        )).join('\n'),
      });
      const storico = await storicoConLeListe(msg?.history);
      const messages = [{ role: 'system', content: sys + storico.avviso }, ...storico.messages, { role: 'user', content: text }];

      const st = {
        deck, bozza: null, modifiche: [], carte: { ...known }, identity, signal, ai, testo: text,
        previousAsks: storico.messages.filter((m) => m.role === 'user').slice(-3)
          .map((m) => (m.content.length > 300 ? `${m.content.slice(0, 299)}…` : m.content)),
        lastResults: idList(msg?.lastResults),
        liste: storico.liste,
        // Tutta la chat, non le ultime voci: la richiesta o la ricerca a cui l'utente si riferisce può stare più su.
        storico: Array.isArray(msg?.history) ? msg.history : [],
        ultimaRicerca: (Array.isArray(msg?.history) ? msg.history : []).findLast((m) => m && m.role === 'assistant' && typeof m.query === 'string' && m.query) || null,
        apri: (url) => apriScheda(url, sender),
        // Le carte di una ricerca in corso, per la bolla che aspetta.
        mostra: (callId, dati) => push('filo:action', { kind: 'carte', type: 'CERCA_CARTE', callId, ...dati }),
        // Gli altri mazzi e le loro bozze, le modifiche già fatte che si possono annullare, e ciò che si fa a turno finito (#977).
        mazzi: [...others], altri: new Map(), fatte, annulli: [], esporta: [], pagina: [], apribili: [], extra: {}, eliminaMazzo: null,
        note: [], lista: null, ordine: '', retryable: false, rimedio: null, clearChat: false, ricercaFallita: null,
        // L'avanzamento della ricerca: la riga del nodo dice a che punto è (#382).
        avanza: (callId, fase, fatti, totali) => push('filo:action', { kind: 'progress', type: 'CERCA_CARTE', callId, fase, fatti, totali }),
        contestoGiudice: ({ criterion, previousAsks }) => {
          const d = st.bozza || deck;
          return contestoGiudice({ deck: d, criterion, previousAsks, deckNames: d.carte.map((c) => st.carte[c.scryfall_id] && st.carte[c.scryfall_id].name).filter(Boolean) });
        },
        modelloGiudice,
      };

      let finale = null;
      for (let n = 1; n <= MAX_GIRI; n++) {
        const giro = { pensiero: '', nota: '', voci: [] };
        giri.push(giro);
        const ultimo = n === MAX_GIRI;
        const r = await ai({
          action: ACTIONS.DECKS_CHAT,
          payload: { messages },
          origin: 'filo://decks',
          tools: S.DEFINIZIONI,
          toolChoice: ultimo ? 'none' : 'auto',
          onReasoning: (t) => { giro.pensiero += t; push('filo:reasoning', { text: t }); },
          onText: (p) => push('filo:answer', p),
          onToolCall: (c) => push('filo:action', { kind: 'start', type: S.TIPI[c.name] || 'AZIONE_MAZZO', callId: String(c.id || '') }),
          conSeguito: true,
        });
        if (signal.aborted) return fermata();
        const calls = Array.isArray(r.toolCalls) ? r.toolCalls : [];
        if (!calls.length || ultimo) { finale = r; break; }
        messages.push(Tools.assistantMessage({ text: r.text, toolCalls: calls, reasoningDetails: r.reasoningDetails }));
        giro.nota = globalThis.SN_RIFIUTO_MODELLO.nascondi(r.text).trim();
        // In fila: l'esito di uno può decidere gli argomenti del successivo, anche nello stesso giro.
        const esiti = [];
        for (const c of calls) {
          let e;
          try { e = await S.esegui(st, c); } catch (err) {
            if (signal.aborted) return fermata();
            console.warn('[Filo] strumento della chat dei mazzi:', c.name, (err && err.message) || err);
            e = { esito: 'fallita', riga: 'Azione non riuscita', perModello: `Non è riuscita: ${S.friendlyChatError(err)}` };
          }
          if (signal.aborted) return fermata();
          esiti.push(e);
          const tipo = S.TIPI[c.name] || 'AZIONE_MAZZO';
          const parti = Array.isArray(e.riga) ? e.riga : null;
          const voce = { tipo, testo: S.piatta(e.riga), esito: e.esito, ...(parti ? { parti } : {}) };
          giro.voci.push({ ...voce, argomenti: typeof c.arguments === 'string' ? c.arguments : JSON.stringify(c.arguments || {}) });
          push('filo:action', { kind: 'done', type: tipo, callId: String(c.id || ''), ...voce });
          messages.push(Tools.toolMessage(c.id, e.perModello));
        }
        push('filo:action', { kind: 'round', text: giro.nota });
        if (st.clearChat || st.eliminaMazzo) break;
        // Il modello ha detto di aver finito, e tutto è riuscito: niente giro in più per commentare (FINITO).
        if (esiti.some((e) => e.finito) && esiti.every((e) => e.esito === 'ok' && !e.resta)) break;
      }

      // Svuotare la chat è della pagina, con la sua conferma: il testo è di Filo, non del modello, e il mazzo non cambia.
      if (st.clearChat) {
        return { ok: true, reply: 'Svuoto la chat di questo mazzo? Il mazzo resta com\'è.', cardIds: [], cards: {}, query: '', clearChat: true, attivita: attivita() };
      }
      // Un rifiuto (#2187) porta sotto la stessa riga della chat della home: qui si legge il segno, la pagina la disegna.
      const letta = globalThis.SN_RIFIUTO_MODELLO.leggi(finale ? finale.text : '', { parole: text });
      const testo = letta.testo.trim();
      // Una ricerca rifiutata che il modello non ha corretto non resta muta, e la bolla tiene Riprova.
      if (st.ricercaFallita && !st.lista) {
        st.retryable = true;
        if (!testo) st.note.push(`Ho provato a cercare su Scryfall ma la ricerca non è andata a buon fine (la query «${st.ricercaFallita.query}» non è stata accettata). Prova a riformulare la richiesta con parole diverse, o riprova tra poco.`);
      }
      const hadList = st.lastResults.length > 0;
      const scartate = st.lista && st.lista.scartate;
      if (signal.aborted) return fermata();
      // Le modifiche al mazzo chieste nel turno si scrivono insieme alla fine, sul mazzo riletto: un turno fermato o
      // caduto a metà non ne lascia nessuna (#792). Da qui un «Ferma» non toglie più la risposta.
      volo.committing = true;
      const scritto = await scrivi(st, sender);
      let reply = [testo, ...scritto.prima, ...st.note, ...scritto.dopo, scartate && scartate.nota].filter(Boolean).join('\n');
      // Un ordine senza carte nuove è per la lista appena mostrata, che riordina la pagina (#788).
      if (st.ordine && !st.lista && !reply) {
        reply = hadList ? `Ho riordinato la lista per ${S.SORT_WORDS[st.ordine]}.` : 'Non ho una lista di carte da riordinare.';
      }
      // Fermata al tetto di lunghezza (#1097.3): lo dice l'ultima riga, dove la pagina mette «Continua».
      const interrotta = globalThis.SN_CHAT_ERRORS?.rispostaInterrotta?.(finale && finale.finishReason);
      if (interrotta) reply = [reply, interrotta].filter(Boolean).join('\n');

      const L = st.lista;
      const sort = L ? L.sort : st.ordine;
      return {
        ok: true, reply,
        cardIds: L ? L.cardIds : [], cards: { ...st.extra, ...(L ? L.cards : {}) }, query: L ? L.query : '',
        ...scritto.risposta,
        ...(st.pagina.length ? { pagina: st.pagina } : {}),
        ...(st.apribili.length ? { mazzi: st.apribili } : {}),
        ...(st.eliminaMazzo ? { eliminaMazzo: st.eliminaMazzo } : {}),
        ...(L && L.title && L.cardIds.length ? { title: L.title } : {}),
        ...(sort && ((L && L.cardIds.length) || hadList) ? { sort } : {}),
        ...(L && L.uncheckedIds.length ? { uncheckedIds: L.uncheckedIds } : {}),
        ...(scartate && scartate.ids.length ? { discardedIds: scartate.ids, discardedCards: scartate.cards } : {}),
        ...(testo && letta.uscita ? { rifiuto: letta.uscita } : {}),
        ...(st.retryable ? { retryable: true } : {}),
        ...(st.rimedio ? { rimedio: st.rimedio } : {}),
        ...(L && L.importPending ? { importPending: L.importPending } : {}),
        attivita: attivita(),
      };
    } catch (e) {
      if (signal.aborted) return fermata();
      // Mai il codice grezzo in chat (#331): l'errore diventa una frase, il dettaglio resta nei log.
      console.warn('[SN] decks chat fallita:', (e && e.message) || e);
      return { ok: false, error: S.friendlyChatError(e) || 'chat fallita', ...S.rimedioDi(e), attivita: attivita() };
    } finally {
      smettiDiGuardare();
      if (reqId && inVolo.get(reqId) === volo) inVolo.delete(reqId);
      // La risposta e gli eventi viaggiano su code diverse: la pagina chiude la diretta su questo segno (#1321).
      push('filo:action', { kind: 'fine' });
    }
  }

  return { turno, ferma, MAX_GIRI };
};
