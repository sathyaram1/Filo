// Il filo dell'attesa nella chat dei Mazzi (#1372): lo stesso blocco della home (SN_DASH_ATTIVITA.create, che disegna con
// filo-attesa.js), guidato dagli eventi del turno e ridisegnato riaprendo la chat dalla `attivita` della bolla.
// Niente DOM al caricamento. Regole: patterns/il-filo-dell-attesa.md; prove: tests/decks-chat-strumenti.spec.mjs.
(function (global) {
  'use strict';

  // La riga del nodo mentre l'azione lavora: il nome arriva prima degli argomenti.
  const IN_CORSO = {
    CERCA_CARTE: 'Cerco le carte su Scryfall…',
    CARTE_DEI_MAZZI: 'Guardo gli altri mazzi…',
    IMPOSTA_COMMANDER: 'Cerco il commander…',
    IMPORTA_LISTA: 'Riconosco le carte della lista…',
    AGGIUNGI_CARTE: 'Aggiungo le carte al mazzo…',
    IMPOSTA_BUDGET: 'Cambio il budget…',
    CALCOLA_PROBABILITA: 'Simulo le mani…',
    TAGGA_CARTE: 'Taggo le carte…',
    VALUTA_CARTE: 'Valuto le carte…',
    ORDINA_LISTA: 'Riordino la lista…',
    SVUOTA_CHAT: 'Preparo la conferma…',
    CARTE_MOSTRATE: 'Rileggo una lista di prima…',
    APRI_RICERCA: 'Apro la ricerca su Scryfall…',
    TOGLI_CARTE: 'Tolgo le carte…',
    SPOSTA_CARTE: 'Sposto le carte…',
    CAMBIA_TAG: 'Cambio i tag…',
    ALTRO_MAZZO: 'Porto le carte nell\'altro mazzo…',
    TOGLI_COMMANDER: 'Tolgo il commander…',
    CAMBIA_VISTA: 'Cambio la vista…',
    RINOMINA_MAZZO: 'Rinomino il mazzo…',
    ESPORTA_MAZZO: 'Preparo la lista…',
    ANNULLA_MODIFICA: 'Rimetto com\'era…',
    DUPLICA_MAZZO: 'Duplico il mazzo…',
    ELIMINA_MAZZO: 'Preparo la conferma…',
    APRI_CARTA: 'Cerco la carta…',
    APRI_MAZZO: 'Apro il mazzo…',
  };
  // Il riassunto del gomitolo («Ha cercato carte e aggiunto carte al mazzo»): i verbi di questi strumenti.
  const VERBI = {
    CERCA_CARTE: (n) => (n > 1 ? `cercato carte ${n} volte` : 'cercato carte'),
    CARTE_DEI_MAZZI: () => 'scelto carte dagli altri mazzi',
    IMPOSTA_COMMANDER: () => 'impostato il commander',
    IMPORTA_LISTA: (n) => (n > 1 ? `riconosciuto ${n} liste` : 'riconosciuto una lista'),
    AGGIUNGI_CARTE: () => 'aggiunto carte al mazzo',
    IMPOSTA_BUDGET: () => 'cambiato il budget',
    CALCOLA_PROBABILITA: (n) => (n > 1 ? `calcolato ${n} probabilità` : 'calcolato una probabilità'),
    TAGGA_CARTE: () => 'taggato le carte',
    VALUTA_CARTE: () => 'valutato le carte',
    ORDINA_LISTA: () => 'riordinato la lista',
    SVUOTA_CHAT: () => 'chiesto di svuotare la chat',
    CARTE_MOSTRATE: () => 'riletto una lista',
    APRI_RICERCA: () => 'aperto la ricerca su Scryfall',
    TOGLI_CARTE: () => 'tolto carte dal mazzo',
    SPOSTA_CARTE: () => 'spostato carte di gruppo',
    CAMBIA_TAG: () => 'cambiato i tag',
    ALTRO_MAZZO: () => 'portato carte in un altro mazzo',
    TOGLI_COMMANDER: () => 'tolto il commander',
    CAMBIA_VISTA: () => 'cambiato la vista',
    RINOMINA_MAZZO: () => 'rinominato il mazzo',
    ESPORTA_MAZZO: () => 'esportato il mazzo',
    ANNULLA_MODIFICA: () => 'annullato una modifica',
    DUPLICA_MAZZO: () => 'duplicato il mazzo',
    ELIMINA_MAZZO: () => 'chiesto di eliminare il mazzo',
    APRI_CARTA: (n) => (n > 1 ? `mostrato ${n} carte` : 'mostrato una carta'),
    APRI_MAZZO: () => 'aperto un mazzo',
  };
  const blocco = (box) => global.SN_DASH_ATTIVITA.create(box, { verbi: VERBI });
  const inCorso = (tipo) => IN_CORSO[String(tipo || '').toUpperCase()] || 'Lavoro sul mazzo…';
  const num = (x) => Number(x).toLocaleString('it-IT', { useGrouping: true });

  // La ricerca dice quante carte ha visto e quante ne ha controllate, sul totale (#382).
  function avanzamento(d) {
    const tot = Number(d.totali);
    if (!(tot > 0)) return inCorso(d.type);
    const fatti = Math.min(Number(d.fatti) || 0, tot);
    const base = d.fase === 'controllo' ? `Controllo una per una le ${num(tot)} carte trovate…` : 'Cerco le carte su Scryfall…';
    return `${base} ${num(fatti)} di ${num(tot)}`;
  }

  function nuovoContenitore() {
    const box = document.createElement('div');
    box.className = 'dk-attesa-box';
    return box;
  }

  // Il blocco di un turno che parte adesso. `box` va nella bolla che aspetta; gli eventi arrivano col reqId del turno.
  function vivo() {
    const box = nuovoContenitore();
    const act = blocco(box);
    let finita = () => {};
    const fine = new Promise((ok) => { finita = ok; });
    let rispondendo = false;
    // Il primo pezzo della risposta: il filo si avvolge. Se dopo arriva un'azione, quel testo era una nota.
    const risponde = () => { if (!rispondendo) { rispondendo = true; act.answerStarted(); } };
    return {
      box,
      ragiona(t) { if (t) act.pushReasoning(t); },
      risponde,
      evento(d) {
        if (!d) return;
        if (d.kind === 'fine') finita();
        else if (d.kind === 'start') act.working(inCorso(d.type), String(d.callId || ''));
        else if (d.kind === 'progress') act.working(avanzamento(d));
        else if (d.kind === 'done') act.addRow(d.type, d.type, d.testo || '', d.esito === 'fallita', null, null, '', Array.isArray(d.parti) ? d.parti : null);
        else if (d.kind === 'round') {
          rispondendo = false;
          if (d.text) act.aggiungiNota(d.text);
          act.fineGiro();
        }
      },
      // La risposta del main e gli eventi viaggiano su code diverse: si chiude sul segno di fine, o poco dopo (#1321).
      aspettaFine(ms = 1500) { return Promise.race([fine, new Promise((ok) => setTimeout(ok, ms))]); },
      taglia() { act.taglia(); },
      chiudi({ failed = false } = {}) {
        if (act.fermato) return;
        if (!failed) risponde();
        act.finish({ failed });
      },
    };
  }

  // Una bolla riaperta: il suo lavoro si ridisegna già avvolto, senza animazioni (i tempi del filo a zero finché dura).
  // `box` deve stare già nella pagina: i tempi si leggono dallo stile calcolato. Le bolle salvate prima del filo hanno
  // solo il ragionamento in un pezzo.
  function ridisegna(box, m) {
    const att = m && m.attivita && Array.isArray(m.attivita.giri) ? m.attivita
      : (m && m.reasoning ? { giri: [{ pensiero: m.reasoning }] } : null);
    if (!att || !att.giri.length) return false;
    box.classList.add('dk-attesa-ripresa');
    const act = blocco(box);
    let k = 0;
    for (const g of att.giri) {
      if (g.pensiero) act.pushReasoning(g.pensiero);
      const voci = Array.isArray(g.voci) ? g.voci : [];
      if (voci.length) {
        for (const v of voci) act.working(inCorso(v.tipo), `r${k++}`);
        for (const v of voci) act.addRow(v.tipo, v.tipo, v.testo || '', v.esito === 'fallita', null, null, '', Array.isArray(v.parti) ? v.parti : null);
        act.fineGiro();
      }
      if (g.nota) act.aggiungiNota(g.nota);
    }
    if (m.stopped || m.interrupted) act.taglia();
    else if (!m.error) act.answerStarted();
    act.finish({ failed: !!m.error, durataMs: Number.isFinite(att.ms) ? att.ms : null });
    box.classList.remove('dk-attesa-ripresa');
    return true;
  }

  // Il blocco vive fuori dall'HTML delle bolle, che si rifà a ogni ridisegno: le bolle hanno solo il posto
  // (`.dk-attesa`) e `monta` ci rimette il blocco giusto. `bollaDi(el)`: la bolla della chat a cui appartiene il posto.
  // Le bolle riaperte ridisegnano il loro blocco quando arrivano vicino alla vista: una chat salvata ne ha migliaia.
  function montatore({ log, bollaDi }) {
    const blocchi = new WeakMap(); // bolla → contenitore del suo blocco
    let osserva = null;
    function riprendi(ph) {
      const m = ph.isConnected ? bollaDi(ph) : null;
      if (!m || blocchi.has(m)) return;
      const box = nuovoContenitore();
      ph.replaceChildren(box);
      // Una risposta che un'altra scheda sta aspettando: qui il filo penzola, finché la chat salvata non la porta.
      if (m.pending) { blocco(box); blocchi.set(m, box); return; }
      if (ridisegna(box, m)) blocchi.set(m, box);
      else box.remove();
    }
    return {
      // Lo ha la risposta in arrivo e ogni risposta che ha un lavoro da raccontare.
      posto: (m) => (m.pending || blocchi.has(m) || m.attivita || m.reasoning ? '<div class="dk-attesa"></div>' : ''),
      tieni: (m, box) => blocchi.set(m, box),
      monta() {
        const el = log();
        for (const ph of el.querySelectorAll('.dk-attesa')) {
          const m = bollaDi(ph);
          if (!m) continue;
          const box = blocchi.get(m);
          if (box) { if (box.parentNode !== ph) ph.replaceChildren(box); continue; }
          if (!osserva) {
            osserva = new IntersectionObserver((entries) => {
              for (const en of entries) {
                if (!en.isIntersecting) continue;
                osserva.unobserve(en.target);
                riprendi(en.target);
              }
            }, { root: el, rootMargin: '400px 0px' });
          }
          osserva.observe(ph);
        }
      },
    };
  }

  global.SN_DK_ATTESA = { vivo, ridisegna, montatore, inCorso, avanzamento };
})(typeof globalThis !== 'undefined' ? globalThis : window);
