// Le spiegazioni della selezione, dalla richiesta alla risposta: parte da sola alla selezione, arriva a pezzi e resta
// qui per la pagina. Il riquadro lo disegna actions.js. Prove: tests/unit/spiega.test.mjs, tests/spiega-veloce.spec.mjs.

(function (global) {
  'use strict';

  const { ACTIONS } = global.SN_CONST;
  const { MSG } = global.SN_MSG;
  const Extract = global.SN_EXTRACT;
  const conta = (m) => global.SN_POPUP?.conta?.(m);
  const contaRiquadro = (cosa, campi) => conta({ misura: 'riquadro', cosa, ...campi });

  let deps = { isBlocked: () => false };

  // Oltre, una spiegazione «in anticipo» non vale il costo: si calcola intera al tasto destro.
  const PREFETCH_MAX_CHARS = 2000;
  // Quanto si aspetta prima di chiedere: rilasciato un trascinamento, o al terzo clic, la selezione è finita; dopo un
  // doppio clic può arrivare il terzo; con la tastiera e col dito si ritocca. Misura: tests/unit/spiegaAttesa.test.mjs.
  const ATTESE = { rilascio: 60, doppioClic: 250, altro: 400 };
  // Il cambio di selezione di un rilascio arriva anche dopo di lui, e non deve allungare la sua attesa.
  const CODA_RILASCIO_MS = 100;
  // Una giornata di lettura fitta sulla stessa pagina; oltre esce quella usata meno di recente.
  const TENUTE_MAX = 500;
  // Una scheda resta aperta per giorni, e una conversione segue il cambio del giorno.
  const TENUTE_MS = 6 * 60 * 60 * 1000;

  // La stessa parola in un'altra frase può voler dire altro: la spiegazione è di selezione e frase insieme.
  const pulita = (t) => String(t || '').trim();
  const chiaveDi = (sel) => `${pulita(sel.selection)}\u0000${pulita(sel.sentence)}`;

  // chiave → { chiave, selezione, promise, parziale, … }; la promessa dà { text } | { errore } | { chiedi }.
  const tenute = new Map();
  let ultimoAnticipo = null;
  let pagina = '';
  const paginaDiAdesso = () => { try { return location.href.split('#')[0]; } catch (_) { return ''; } };

  function dimentica() { tenute.clear(); ultimoAnticipo = null; }

  function tenuta(chiave) {
    const qui = paginaDiAdesso();
    if (qui !== pagina) { dimentica(); pagina = qui; }
    const e = tenute.get(chiave);
    if (!e) return null;
    tenute.delete(chiave);
    if (Date.now() - e.nata > TENUTE_MS) return null;
    tenute.set(chiave, e);
    return e;
  }
  function tieni(e) {
    tenute.delete(e.chiave);
    tenute.set(e.chiave, e);
    while (tenute.size > TENUTE_MAX) tenute.delete(tenute.keys().next().value);
  }

  // ── la risposta a pezzi ────────────────────────────────────────────────────
  const inArrivo = new Map(); // id → richiesta
  let contatore = 0;

  function pezzo(msg) {
    const e = inArrivo.get(msg.id);
    if (!e) return;
    // Il fornitore è caduto a metà e ne risponde un altro: il testo ricomincia.
    if (msg.reset === true) e.parziale = '';
    else e.parziale += String(msg.testo || '');
    for (const fn of e.ascolta) { try { fn(e.parziale); } catch (_) {} }
  }
  // Le impostazioni cambiano modello, stile e lingua: le risposte di prima non valgono più.
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === MSG.SPIEGA_PEZZO) pezzo(msg);
      else if (msg?.type === MSG.SETTINGS_UPDATED) dimentica();
    });
  } catch (_) {}

  // Quello che si può già leggere di una risposta a metà: '' finché potrebbe essere la rinuncia, che non si mostra.
  const RINUNCIA = 'NESSUNA SPIEGAZIONE';
  function parzialeDaMostrare(testo) {
    const t = String(testo || '').replace(/^[\s*_`"«.]+/, '').replace(/\s+/g, ' ');
    const inizio = t.slice(0, RINUNCIA.length).toUpperCase();
    return !t || RINUNCIA.startsWith(inizio.trimEnd()) ? '' : String(testo);
  }

  // ── le parole che la pagina ha già spiegate (spiegaPagina.js) ──────────────
  // Il contatore della lettura si carica al primo scorrimento: una pagina guardata e chiusa non lo paga.
  function seguiLettura() {
    try { if (window.top !== window || !/^https?:$/.test(location.protocol)) return; } catch (_) { return; }
    const avvia = (e) => {
      if (!deps.spiegaPagina || !deps.spiegaPagina() || deps.isBlocked() || !deps.isIncognito || deps.isIncognito()) return;
      window.removeEventListener('scroll', avvia, true);
      try { require('./spiegaPagina.js'); global.SN_SPIEGA_PAGINA.avvia(deps, e); } catch (err) { console.error('[Filo CS] spiegaPagina', err); }
    };
    window.addEventListener('scroll', avvia, { capture: true, passive: true });
  }
  function dallaPagina(sel) {
    const testo = (!sel.segreto && global.SN_SPIEGA_PAGINA?.per(sel)) || '';
    if (!testo) return null;
    const e = { chiave: chiaveDi(sel), selezione: pulita(sel.selection), nata: Date.now(), arrivata: true, promise: Promise.resolve({ text: testo }) };
    tieni(e);
    return e;
  }

  // ── la spiegazione in anticipo, alla selezione ─────────────────────────────
  let timer = null;
  let rilascio = { alle: 0, attesa: 0 };
  function programma(e) {
    const ora = Date.now();
    if (e?.type === 'mouseup') rilascio = { alle: ora, attesa: e.detail === 2 ? ATTESE.doppioClic : ATTESE.rilascio };
    clearTimeout(timer);
    timer = setTimeout(anticipa, ora - rilascio.alle < CODA_RILASCIO_MS ? rilascio.attesa : ATTESE.altro);
  }

  // Parte solo dietro un gesto vero che seleziona (#1070): una selezione fatta da uno script spenderebbe i crediti dell'utente.
  function anticipa() {
    if (deps.isBlocked()) return;
    // Spenta dalle Preferenze, o per far durare i crediti (#818): la spiegazione parte al tasto destro.
    if (deps.spiegaAnticipata && !deps.spiegaAnticipata()) return;
    // In incognito la spiegazione parte solo dal tasto destro (#591, #1004).
    if (!deps.isIncognito || deps.isIncognito()) return;
    if (document.hidden) return;
    const Gesto = global.SN_GESTO;
    if (!Gesto || !Gesto.recente(Gesto.SELEZIONA)) return;
    const sel = Extract.getSelectionWithSentence();
    if (!sel || sel.segreto) return;
    if (sel.selection.length > PREFETCH_MAX_CHARS || pulita(sel.selection).length < 3) return;
    // Già chiesta: sta lavorando o ha la risposta. Una fermata o fallita si ritenta, ma non per la stessa selezione.
    const gia = tenuta(chiaveDi(sel));
    if (gia && (gia === ultimoAnticipo || !(gia.fermata || gia.fallita))) return;
    if (dallaPagina(sel)) return;
    // Solo il gesto che ha fatto o toccato questa selezione: un clic su un pulsante non paga il testo che la pagina
    // seleziona altrove (#1070).
    if (!Gesto.prendi('spiega', Gesto.SELEZIONA, Gesto.sullaSelezione)) return;
    ultimoAnticipo = chiedi(sel);
    ultimoAnticipo.anticipata = true;
  }

  // `suRichiesta`: l'ha chiesta l'utente col tasto destro, e il tetto del main sulle automatiche non la ferma.
  // `anticipata`: parte da sola all'apertura del menu, e i livelli di privacy decidono se aspetta il clic (#1589).
  function chiedi(sel, { suRichiesta = false, anticipata = false } = {}) {
    contatore += 1;
    const id = `s${Date.now().toString(36)}-${contatore}`;
    const e = { chiave: chiaveDi(sel), selezione: pulita(sel.selection), nata: Date.now(), parziale: '', ascolta: new Set(), fermata: false };
    inArrivo.set(id, e);
    const arrivata = () => { e.arrivata = true; inArrivo.delete(id); e.ascolta.clear(); };
    e.promise = chrome.runtime.sendMessage({
      type: MSG.AI_REQUEST,
      action: ACTIONS.EXPLAIN,
      payload: { selection: sel.selection, sentence: sel.sentence },
      pezzi: id,
      diceRipiego: true,
      conSeguito: true,
      // Preparata prima che la persona la chieda: l'uso lo conta l'apertura di Spiega, non questa chiamata (#969).
      ...(suRichiesta ? { suRichiesta: true } : { parteDiUnUso: true, anticipo: true }),
      ...(anticipata ? { anticipata: true } : {}),
    }).then(
      (res) => {
        arrivata();
        // Fermata dal tetto o dal livello di privacy della pagina (#1274, #1589): al clic si chiede davvero.
        if (res && (res.code === 'TROPPE_AUTOMATICHE' || res.code === 'CHIEDI_PRIMA')) e.fermata = true;
        if (res && res.code === 'CHIEDI_PRIMA') {
          // Il livello di privacy nella famiglia degli anticipi (#1586): la spiegazione che la pagina non lascia preparare.
          if (!anticipata) {
            e.perPrivacy = true;
            contaRiquadro('anticipo_privacy', { funzione: 'spiega', esito: 'saltato' });
          }
          return { chiedi: res.motivo || 'sempre' };
        }
        // L'errore resta la risposta intera: chi lo mostra ci legge anche dove si rimedia (#663).
        // Fermata dal tetto (#1302): la nota la dice, e già vista non torna al tasto destro dopo.
        if (res?.ok && global.SN_CHAT_ERRORS?.troncata?.(res.finishReason)) e.tagliata = true;
        if (res?.ok && typeof res.text === 'string') return { text: res.text, keyFallback: res.keyFallback || null, finishReason: res.finishReason || null };
        // Fallita, non si riusa: la richiesta dopo riparte (#3444).
        e.fallita = true;
        return { errore: res || {} };
      },
      (err) => { arrivata(); e.fallita = true; return { errore: { message: err?.message } }; },
    );
    tieni(e);
    return e;
  }

  // La spiegazione di questa selezione: quella che c'è già, quella in volo, o una nuova. `suPezzi(testo)` riceve quello
  // che è arrivato fin qui, subito se qualcosa c'è già. Un anticipo fermato non è la risposta: qui si chiede davvero.
  function spiegazione(sel, { anticipata = false, suPezzi = null } = {}) {
    const segui = (e) => {
      if (!suPezzi || e.arrivata) return;
      e.ascolta.add(suPezzi);
      if (e.parziale) suPezzi(e.parziale);
    };
    // Com'era l'anticipo al gesto (#1465): contato alla prima apertura della selezione, una riapertura no.
    const anticipo = (stato) => contaRiquadro('anticipo_al_gesto', { funzione: 'spiega', stato });
    const richiedi = (stato = '') => {
      if (stato) anticipo(stato);
      // Con la spiegazione in anticipo spenta la chiede la persona: è il gesto che quella scelta le costa (#1461).
      if (deps.spiegaAnticipata && !deps.spiegaAnticipata()) conta({ misura: 'chiesto', action: ACTIONS.EXPLAIN });
      const e = chiedi(sel, { suRichiesta: true, anticipata });
      // Chiesta al tasto destro, è già aperta: interrotta, il tasto destro dopo la richiede.
      e.aperta = true;
      segui(e);
      return e.promise;
    };
    let pre = tenuta(chiaveDi(sel));
    if (!pre || pre.fermata || pre.fallita) pre = dallaPagina(sel) || pre;
    if (!pre) {
      const cambiata = ultimoAnticipo && !ultimoAnticipo.aperta && ultimoAnticipo.selezione === pulita(sel.selection);
      return richiedi(cambiata ? 'contesto_cambiato' : 'assente');
    }
    const primaApertura = !!pre.anticipata && !pre.aperta;
    // Fermato da una pagina delicata, l'anticipo non è del tetto: è il gesto che il livello di privacy costa, e
    // «Chiedi» lo conta come quello dell'anticipo spento (#1586).
    const fermata = () => {
      if (!pre.perPrivacy) return 'fermato_tetto';
      contaRiquadro('anticipo_privacy', { funzione: 'spiega', esito: 'chiesto' });
      conta({ misura: 'chiesto', action: ACTIONS.EXPLAIN });
      return '';
    };
    // Una spiegazione interrotta già mostrata si richiede: rimostrata, si leggerebbe la stessa metà (#1302).
    const giaVistaTagliata = pre.tagliata && pre.aperta;
    pre.aperta = true;
    if (pre.fermata || giaVistaTagliata) return richiedi(primaApertura ? fermata() : '');
    const stato = !primaApertura ? '' : pre.arrivata ? 'pronto' : 'in_volo';
    segui(pre);
    return pre.promise.then((res) => {
      if (pre.fermata) return richiedi(primaApertura ? fermata() : '');
      if (stato) anticipo(stato);
      if (pre.fallita) return richiedi();
      // Preparata e aperta: per i crediti non è una chiamata sprecata (#818). Una fermata non è partita.
      const primaVolta = !!pre.anticipata && !pre.usata;
      if (primaVolta) {
        pre.usata = true;
        Promise.resolve(chrome.runtime.sendMessage({ type: MSG.SPIEGAZIONE_ANTICIPATA_USATA })).catch(() => {});
      }
      // Per i contatori un anticipo è aperto una volta sola, e solo se era pronto: riaperto o fallito non conta (#1461).
      return { ...res, giaChiesta: true, anticipata: primaVolta && !!res && !res.errore && !!res.text };
    });
  }

  global.SN_SPIEGA = {
    init: (d) => { deps = { ...deps, ...d }; seguiLettura(); },
    programma, spiegazione, dimentica, parzialeDaMostrare, TENUTE_MAX, ATTESE,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
