// I soldi dei modelli del server, in config/automation: il tetto al giorno e la lunghezza per i mittenti non fidati (#1515),
// e il budget della settimana (#3435). Logica pura, dopo campoNumero.js: Gestione, main e server usano gli stessi intervalli.
// Il server la incorpora al deploy (bake-shared): un cambio qui va su main solo con un lavoro server. Prove: tests/unit/spesaGiudici.test.mjs.

(function (global) {
  'use strict';

  // I campi di config/automation e il documento del contatore (identities/, scritto solo dal server). L'id senza
  // due punti: nell'indirizzo REST di Firestore i due punti aprono un metodo.
  const CAMPI = Object.freeze({ tetto: 'judgeBudgetUsd', caratteri: 'judgeMaxChars', settimana: 'modelsWeeklyBudgetUsd' });
  const DOC_SPESA = 'identities/spesa-giudici';
  // I motivi con cui il server lascia un non fidato all'owner senza giudici: Gestione li spiega tutti (sentinella in
  // tests/unit/spesaGiudici.test.mjs).
  const MOTIVI = Object.freeze({ tetto: 'budget_giudici', lunghezza: 'lunghezza_giudici' });

  // La prima stima del giorno di un giudizio: poi vale il più caro visto oggi per un non fidato.
  const STIMA_INIZIALE_USD = 0.10;

  // Oltre 130.000 caratteri il numero non dice niente: il server non accetta più di 10.000 di testo e 120.000 di
  // documenti. Sotto i 1.000 nessun feedback con un allegato arriverebbe più ai giudici.
  const REGOLE = Object.freeze({
    tetto: Object.freeze({ min: 0, max: 1000, fabbrica: 2, etichetta: 'Tetto di spesa dei giudici' }),
    caratteri: Object.freeze({ min: 1000, max: 130000, fabbrica: 40000, etichetta: 'Lunghezza giudicata' }),
    settimana: Object.freeze({ min: 1, max: 1000, fabbrica: 20, etichetta: 'Budget dei modelli del server' }),
  });
  // Il nome di ogni campo nei messaggi dell'app.
  const CHIAVI = Object.freeze({ tetto: 'tettoUsd', caratteri: 'maxCaratteri', settimana: 'settimanaUsd' });

  const numero = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const centesimi = (n) => Math.round(n * 100) / 100;
  // Le regole per SN_CAMPO_NUMERO, che legge il numero scritto e compone la frase di rifiuto.
  const REGOLE_CAMPO = Object.freeze({
    tetto: Object.freeze({ min: REGOLE.tetto.min, max: REGOLE.tetto.max, intero: false, etichetta: REGOLE.tetto.etichetta }),
    caratteri: Object.freeze({ min: REGOLE.caratteri.min, max: REGOLE.caratteri.max, intero: true, etichetta: REGOLE.caratteri.etichetta }),
    settimana: Object.freeze({ min: REGOLE.settimana.min, max: REGOLE.settimana.max, intero: false, etichetta: REGOLE.settimana.etichetta }),
  });

  /** Le impostazioni come le legge il server: un campo assente o storto vale il numero di fabbrica. */
  function leggiImpostazioni(doc) {
    const d = doc && typeof doc === 'object' ? doc : {};
    const t = numero(d[CAMPI.tetto]);
    const c = numero(d[CAMPI.caratteri]);
    const s = numero(d[CAMPI.settimana]);
    const dentro = (n, r) => n !== null && n >= r.min && n <= r.max;
    return {
      tettoUsd: dentro(t, REGOLE.tetto) ? centesimi(t) : REGOLE.tetto.fabbrica,
      maxCaratteri: dentro(c, REGOLE.caratteri) ? Math.round(c) : REGOLE.caratteri.fabbrica,
      settimanaUsd: dentro(s, REGOLE.settimana) ? centesimi(s) : REGOLE.settimana.fabbrica,
    };
  }

  function cifra(n, decimali) {
    if (!global.SN_NUMERI && typeof require === 'function') { try { require('./numeri.js'); } catch (_) {} }
    return global.SN_NUMERI.cifra(n, decimali);
  }

  /**
   * I soli campi ricevuti (i nomi di CHIAVI), controllati. `null` o vuoto torna al numero di fabbrica; un
   * valore storto NON si aggiusta in silenzio: si rifiuta dicendo l'intervallo.
   * @returns {{ok:true, valori:Object}|{ok:false, testo:string}} `valori` per nome di campo del documento.
   */
  function valida(patch) {
    const p = patch && typeof patch === 'object' ? patch : {};
    const valori = {};
    for (const [tipo, chiave] of Object.entries(CHIAVI)) {
      if (!(chiave in p) || p[chiave] === undefined) continue;
      const v = p[chiave];
      const campo = CAMPI[tipo];
      if (v === null || (typeof v === 'string' && !v.trim())) { valori[campo] = REGOLE[tipo].fabbrica; continue; }
      const esito = global.SN_CAMPO_NUMERO.controlla(v, REGOLE_CAMPO[tipo]);
      if (!esito.ok) return { ok: false, testo: esito.testo };
      valori[campo] = REGOLE_CAMPO[tipo].intero ? esito.valore : centesimi(esito.valore);
    }
    return { ok: true, valori };
  }

  /** Il giorno del contatore: quello di Greenwich, uguale per il server e per ogni computer che lo legge. */
  function giorno(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }

  /** L'istante in cui il contatore riparte, dopo `ms`. */
  function prossimoGiornoMs(ms) {
    const d = new Date(ms);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  }

  /**
   * La spesa di oggi dal documento del contatore. `null` = non letto (si mostra un trattino, non uno zero); un
   * documento assente o di un altro giorno = niente speso oggi. `stimaUsd` è il costo di un giudizio che il server
   * prenota, mai sotto quello iniziale.
   * @returns {{spesoUsd:number, prenotatoUsd:number, stimaUsd:number}|null}
   */
  function spesaDiOggi(doc, oraMs) {
    if (doc === null || doc === undefined) return null;
    const d = typeof doc === 'object' ? doc : {};
    if (d.giorno !== giorno(oraMs)) return { spesoUsd: 0, prenotatoUsd: 0, stimaUsd: STIMA_INIZIALE_USD };
    const pos = (v) => { const n = numero(v); return n !== null && n > 0 ? n : 0; };
    return { spesoUsd: pos(d.spesoUsd), prenotatoUsd: pos(d.prenotatoUsd), stimaUsd: Math.max(STIMA_INIZIALE_USD, pos(d.stimaUsd)) };
  }

  /**
   * Un altro giudizio non ci sta: spesa, prenotato e la sua stima passano il tetto (al milionesimo). La chiedono il
   * server prima di prenotare e Gestione per la riga: una risposta sola. PURA.
   */
  function tettoRaggiunto(spesa, tettoUsd) {
    return Math.round((spesa.spesoUsd + spesa.prenotatoUsd + spesa.stimaUsd) * 1e6) / 1e6 > tettoUsd;
  }

  /** Dollari come li legge l'owner: «1,95 $». */
  function usd(n) {
    const v = numero(n);
    return v === null ? '—' : `${cifra(v, 2)} $`;
  }

  /**
   * La riga di Gestione sulla spesa di oggi.
   * @returns {{testo:string, quota:number|null, pieno:boolean, dettaglio:string}}
   */
  function rigaSpesa(spesa, tettoUsd, oraMs) {
    const tetto = numero(tettoUsd);
    if (!spesa || tetto === null) {
      return { testo: `Oggi: — su ${usd(tetto)}`, quota: null, pieno: false, dettaglio: 'La spesa di oggi non si è potuta leggere.' };
    }
    const impegnato = spesa.spesoUsd + spesa.prenotatoUsd;
    const pieno = tettoRaggiunto(spesa, tetto);
    const riparte = new Date(prossimoGiornoMs(oraMs)).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const prenotato = spesa.prenotatoUsd > 0 ? `, più ${usd(spesa.prenotatoUsd)} prenotati per i giudizi in corso` : '';
    // Un tetto sotto il primo giudizio del giorno resta fermo anche quando il contatore riparte: niente ora da promettere.
    const sempre = STIMA_INIZIALE_USD > tetto;
    const dettaglio = !pieno ? `Il contatore riparte da zero alle ${riparte}.`
      : sempre ? 'Con questo tetto non parte nessun giudizio: i nuovi feedback dei non fidati aspettano te.'
        : `Tetto raggiunto. I nuovi feedback dei non fidati aspettano te fino alle ${riparte}.`;
    return {
      testo: `Oggi: ${usd(spesa.spesoUsd)} su ${usd(tetto)}${prenotato}`,
      quota: tetto > 0 ? Math.min(1, impegnato / tetto) : 1,
      pieno,
      dettaglio,
    };
  }

  /**
   * La riga di Gestione sul budget della settimana (#3435). `conto` è quello del server (settimana: { spesa, minimo,
   * giudicati, medio, aMonte }, proiezione), null se non si è letto: ogni numero che manca è un trattino.
   * @returns {{speso:string, previsto:string, sopra:boolean, dettaglio:string}}
   */
  function rigaBudget(conto, budgetUsd) {
    const c = conto && typeof conto === 'object' ? conto : {};
    const s = c.settimana && typeof c.settimana === 'object' ? c.settimana : {};
    const budget = numero(budgetUsd);
    const spesa = numero(s.spesa);
    const proiezione = numero(c.proiezione);
    const medio = numero(s.medio) || numero(c.prima && c.prima.medio);
    const oltre = (n) => n !== null && budget !== null && n > budget;
    return {
      speso: `Speso questa settimana: ${s.minimo && spesa !== null ? 'almeno ' : ''}${usd(spesa)}`,
      previsto: `previsto a domenica: ${usd(proiezione)}`,
      sopra: oltre(spesa) || oltre(proiezione),
      dettaglio: [
        'La settimana va da lunedì a domenica, ora di Greenwich.',
        medio && budget !== null ? `In ${usd(budget)} stanno circa ${cifra(Math.floor(budget / medio), 0)} segnalazioni coi modelli di adesso.` : '',
        `La spesa di Opus passa dalla tua chiave Anthropic e resta fuori, tranne la commissione${numero(s.aMonte) ? `: questa settimana ${usd(s.aMonte)}` : ''}.`,
        'Qui si fermano i cambi di modello troppo cari; la spesa la ferma il tetto della chiave su OpenRouter, che imposti là alla stessa cifra.',
      ].filter(Boolean).join(' '),
    };
  }

  /**
   * La spesa della settimana che conta nel budget, posto per posto e dalla più alta. `righe`: quelle del server, dove
   * `chiave` è quanto ha pagato la chiave del budget e `suaChiave` segna chi ne usa un'altra. Null se non si sono lette.
   */
  function perPosto(righe) {
    if (!Array.isArray(righe)) return null;
    const conta = (r) => numero(r.settimana && r.settimana.chiave);
    return righe.filter((r) => r && !r.suaChiave && r.settimana && r.settimana.chiamate > 0)
      .sort((a, b) => (conta(b) || 0) - (conta(a) || 0)).map((r) => `${r.nome}: ${usd(conta(r))}`);
  }

  global.SN_SPESA_GIUDICI = Object.freeze({
    CAMPI, CHIAVI, DOC_SPESA, MOTIVI, STIMA_INIZIALE_USD, REGOLE, REGOLE_CAMPO,
    leggiImpostazioni, valida, giorno, prossimoGiornoMs, spesaDiOggi, tettoRaggiunto, usd, rigaSpesa, rigaBudget, perPosto,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
