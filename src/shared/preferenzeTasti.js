// Le voci dei tasti, a parole: le scorciatoie di Spiega, Traduci, Salva per dopo e Aiuto, il doppio tocco di una lettera
// e il doppio Ctrl. Le usa preferences.js; Control+Tab sta con le schede (preferenzeSchede.js).

(function (global) {
  'use strict';

  const { parsePrefBool, cifre, VOCE_AUTOMATICA, DI_SERIE, msDaTesto, pianoChiave } = global.SN_PREFERENZE_COMUNI;

  // Le scorciatoie di Spiega, Traduci, Salva per dopo e Aiuto (#842), come le cambiano le Preferenze: lettura e
  // controlli stanno in SN_TASTI. «Traduci: Ctrl+Maiusc+Y», «Aiuto: di serie», «tutte di serie».
  const NOMI_AZIONE_FILO = {
    'explain-selection': ['spiega', 'spiegazione', 'spiegare', 'approfondisci', 'approfondimento'],
    'translate-selection': ['traduci', 'traduzione', 'tradurre'],
    'save-for-later': ['salva per dopo', 'salvare per dopo', 'salva'],
    'open-help-sidebar': ['aiuto', 'chiedi a filo', 'assistente laterale', 'barra dell aiuto'],
  };
  function azioneFiloDetta(testo) {
    const t = pianoChiave(testo).replace(/[«»"']/g, ' ').replace(/\s+/g, ' ').trim();
    const trovate = Object.keys(NOMI_AZIONE_FILO).filter((id) => NOMI_AZIONE_FILO[id].some((n) => (` ${t} `).includes(` ${n} `)));
    return trovate.length === 1 ? trovate[0] : null;
  }
  function tastiDiFilo() {
    if (!global.SN_TASTI && typeof require === 'function') require('./tasti.js');
    return global.SN_TASTI;
  }
  function combinazioniDiFilo() {
    tastiDiFilo();
    if (!global.SN_COMBINAZIONI && typeof require === 'function') require('./combinazioni.js');
    return global.SN_COMBINAZIONI;
  }
  // La combinazione di un'icona del tasto destro (#2556): «Copia: Ctrl+Shift+C», «Condividi: G poi I», «Copia: nessuna».
  function combinazioneDetta(v, attuali) {
    const C = combinazioniDiFilo();
    const testo = String(v == null ? '' : v).trim();
    const sep = testo.search(/[:=→]/);
    if (!C || sep <= 0 || testo.length > 200) return null;
    const id = C.risolvi(testo.slice(0, sep));
    if (!id) {
      return {
        rifiuto: `non trovo «${testo.slice(0, sep).trim().slice(0, 40)}» fra le icone del tasto destro`,
        perModello: `Le azioni sono ${Object.keys(global.SN_DISPOSIZIONE_ICONE.VERBI).map((k) => C.nome(k)).join(', ')}.`,
      };
    }
    const tasti = testo.slice(sep + 1).replace(/^>/, '').trim();
    if (/^(?:nessun[ao]?|niente|vuot[ao]|togli(?:la|erla)?|rimuovi|via|no|off)$/.test(pianoChiave(tasti))) {
      return { partial: { combinazioni: { [id]: '' } }, label: `Combinazione di «${C.nome(id)}» → nessuna` };
    }
    const d = C.daScritta(tasti);
    if (!d) return null;
    const no = d.rifiuto || C.rifiuto(id, d.valore, attuali && attuali.combinazioni);
    if (no) return { rifiuto: C.testoRifiuto(no) };
    return { partial: { combinazioni: { [id]: d.valore } }, label: `Combinazione di «${C.nome(id)}» → ${C.etichetta(d.valore)}` };
  }
  function scorciatoiaFiloDetta(v, attuali) {
    const T = tastiDiFilo();
    const testo = String(v == null ? '' : v).trim();
    if (!T || !testo || testo.length > 200) return null;
    const nomeDi = (id) => T.AZIONI_FILO.find((a) => a.id === id).nome;
    if (DI_SERIE.test(pianoChiave(testo)) || VOCE_AUTOMATICA.test(pianoChiave(testo))) {
      // Quella il cui tasto di serie è ormai di un modulo dell'Editor resta com'è, e si dice perché: anche di quella
      // che resta perché il suo tasto lo tiene la prima.
      const esito = T.applicaScorciatoieFilo(Object.fromEntries(T.AZIONI_FILO.map((a) => [a.id, ''])));
      const no = esito.rifiutate.map(([id, r]) => `«${nomeDi(id)}»: ${T.testoRifiutoFilo(r)}`).join(' ');
      if (!esito.buone.length) return { rifiuto: no };
      return {
        partial: { scorciatoie: esito.valori },
        label: `Scorciatoie di ${esito.buone.map(nomeDi).join(', ').replace(/, ([^,]*)$/, ' e $1')} → di serie${no ? ` (tranne ${no})` : ''}`,
      };
    }
    const sep = testo.search(/[:=→]/);
    if (sep <= 0) return null;
    const id = azioneFiloDetta(testo.slice(0, sep));
    if (!id) {
      // «Scorciatoia di Copia»: la persona non sa che le icone del tasto destro si chiamano combinazioni (#2556).
      if (combinazioniDiFilo().risolvi(testo.slice(0, sep))) return combinazioneDetta(testo, attuali);
      return {
        rifiuto: 'non capisco di quale azione cambiare la scorciatoia',
        perModello: `Le azioni sono ${T.AZIONI_FILO.map((a) => `«${a.nome}»`).join(', ')}: scrivi "<azione>: <combinazione>". Le icone del tasto destro con combinazione_tasto_destro.`,
      };
    }
    const combo = testo.slice(sep + 1).replace(/^>/, '').trim();
    if (DI_SERIE.test(pianoChiave(combo)) || VOCE_AUTOMATICA.test(pianoChiave(combo))) {
      const serie = T.AZIONI_FILO.find((a) => a.id === id).serie;
      const esito = T.applicaScorciatoieFilo({ [id]: '' });
      if (esito.rifiutate.length) return { rifiuto: T.testoRifiutoFilo(esito.rifiutate[0][1]) };
      return { partial: { scorciatoie: esito.valori }, label: `Scorciatoia di «${nomeDi(id)}» → ${T.etichettaFilo(serie)}, quella di serie` };
    }
    const d = T.scorciatoiaDaScritta(combo);
    if (!d) return null;
    if (d.rifiuto) return { rifiuto: T.testoRifiutoFilo(d.rifiuto) };
    const esito = T.applicaScorciatoieFilo({ [id]: d.accel });
    if (esito.rifiutate.length) return { rifiuto: T.testoRifiutoFilo(esito.rifiutate[0][1]) };
    return {
      partial: { scorciatoie: esito.valori },
      label: `Scorciatoia di «${nomeDi(id)}» → ${T.etichettaFilo(d.accel)}`,
    };
  }

  // Le lettere della home le riconosce src/shared/doppioTocco.js, che chiede i nomi dei tasti a carteHome.js.
  function doppioTocco() {
    if (!global.SN_DOPPIO_TOCCO && typeof require === 'function') {
      try { if (!global.SN_CARTE_HOME) require('./carteHome.js'); require('./doppioTocco.js'); } catch (_) {}
    }
    return global.SN_DOPPIO_TOCCO || null;
  }
  function doppioCtrl() {
    if (!global.SN_DOPPIO_CTRL && typeof require === 'function') {
      try { if (!global.SN_CARTE_HOME) require('./carteHome.js'); require('./doppioCtrl.js'); } catch (_) {}
    }
    return global.SN_DOPPIO_CTRL || null;
  }

  const VOCI_DOPPIE = [
    // #2372 — la home: le lettere del doppio tocco, la loro soglia e la pausa della ricerca nella colonna.
    {
      scrive: ['doppioTocco.lettere'],
      costo: 1,
      aiuto: 'una lettera e cosa apre: «y youtube.com» (un indirizzo) o «e editor» (un tasto o una carta della home: cerca, impostazioni, profilo, memorie, editor…); «togli y» la libera. Due «y» come prime battute nel campo della home lo lanciano; di serie nessuna lettera fa niente',
      keys: ['doppio_tocco', 'doppio tocco', 'lettera doppia', 'doppia lettera', 'scorciatoia lettera', 'scorciatoia della home',
        'lettere della home', 'assegna lettera', 'assegna una lettera'],
      build(v, attuali) {
        const D = doppioTocco();
        const r = D && D.daTesto(v, attuali);
        if (!r) return null;
        if (r.rifiuto) return { rifiuto: r.rifiuto };
        return { partial: { doppioTocco: { lettere: r.lettere } }, label: r.label };
      },
    },
    {
      scrive: ['doppioTocco.sogliaMs'],
      costo: 1,
      aiuto: 'millisecondi 100-1000 (entro quanto la seconda lettera vale come doppio tocco)',
      keys: ['soglia_doppio_tocco', 'soglia doppio tocco', 'velocita doppio tocco', 'velocità doppio tocco', 'tempo del doppio tocco'],
      build(v) {
        const n = msDaTesto(v, 10);
        const D = doppioTocco();
        if (n == null || !D) return null;
        if (n.rifiuto) return n;
        const [min, max] = D.SOGLIA_LIMITI;
        if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
        return { partial: { doppioTocco: { sogliaMs: n } }, label: `Doppio tocco entro → ${cifre(n)} ms` };
      },
    },
    // #2377 — il doppio Ctrl: acceso, la soglia fra i due tocchi (accessibilità) e le lettere.
    {
      scrive: ['doppioCtrl.acceso'],
      aiuto: 'true | false (due tocchi di Ctrl, Cmd su Mac, aprono il box delle lettere di Filo; Ctrl, Ctrl e una lettera fanno l\'azione)',
      costo: 1,
      keys: ['doppio_ctrl', 'doppio ctrl', 'doppio control', 'doppio cmd', 'ctrl ctrl', 'box delle lettere', 'lettere di filo', 'doppioctrl.acceso'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { doppioCtrl: { acceso: b } }, label: `Doppio Ctrl → ${b ? 'acceso' : 'spento'}` };
      },
    },
    {
      scrive: ['doppioCtrl.sogliaMs'],
      costo: 1,
      aiuto: 'millisecondi 150-1500 (entro quanto il secondo tocco di Ctrl vale come doppio, e quanto si aspetta prima del box; più alto per chi ha la mano che trema)',
      keys: ['soglia_doppio_ctrl', 'soglia doppio ctrl', 'tempo doppio ctrl', 'velocita doppio ctrl', 'velocità doppio ctrl', 'doppioctrl.sogliams'],
      build(v) {
        const n = msDaTesto(v, 10);
        const D = doppioCtrl();
        if (n == null || !D) return null;
        if (n.rifiuto) return n;
        const [min, max] = D.SOGLIA_LIMITI;
        if (n < min || n > max) return { rifiuto: `${cifre(n)} ms è fuori dai limiti: da ${cifre(min)} a ${cifre(max)} ms` };
        return { partial: { doppioCtrl: { sogliaMs: n } }, label: `Doppio Ctrl entro → ${cifre(n)} ms` };
      },
    },
    {
      scrive: ['doppioCtrl.lettere'],
      costo: 1,
      aiuto: 'una lettera e la sua azione: «e editor», «z riapri», «togli b», «di serie». Azioni: cerca nel filo, impostazioni, cattura schermo, tema, schermo intero, aiuto, muto, pausa, leggi ad alta voce, salva per dopo, riapri scheda chiusa, blocca il computer, cuffie preferite, trascrivi, e le app (editor, download, memorie, aperti per dopo)',
      keys: ['lettere_doppio_ctrl', 'lettere del doppio ctrl', 'lettera doppio ctrl', 'lettera del ctrl', 'doppioctrl.lettere'],
      build(v, attuali) {
        const D = doppioCtrl();
        const r = D && D.daTesto(v, attuali);
        if (!r) return null;
        if (r.rifiuto) return { rifiuto: r.rifiuto };
        return { partial: { doppioCtrl: { lettere: r.lettere } }, label: r.label };
      },
    },
  ];

  const VOCI_SCORCIATOIE = [
    {
      scrive: ['scorciatoie.explain-selection', 'scorciatoie.translate-selection', 'scorciatoie.save-for-later', 'scorciatoie.open-help-sidebar'],
      // Uguale su ogni sistema: la descrizione finisce negli strumenti della chat, che sono gli stessi per tutti.
      aiuto: () => {
        const T = tastiDiFilo();
        const esempio = T ? `"Traduci: ${T.etichettaFilo('Ctrl+Shift+Y', 'win32')}", su Mac "Traduci: ${T.etichettaFilo('Ctrl+Shift+Y', 'darwin')}"` : '"Traduci: Ctrl+Shift+Y"';
        return `"<azione>: <combinazione>", azione fra Spiega, Traduci, Salva per dopo e Aiuto (es. ${esempio}); "<azione>: di serie" la rimette com'era, "tutte di serie" tutte e quattro`;
      },
      keys: ['scorciatoia', 'scorciatoie', 'scorciatoia da tastiera', 'scorciatoie da tastiera', 'tasto di scelta rapida',
        'scorciatoia di spiega', 'scorciatoia di traduci', 'scorciatoia di salva per dopo', 'scorciatoia di aiuto'],
      costo: 1,
      build: scorciatoiaFiloDetta,
    },
    {
      scrive: ['combinazioni.*'],
      costo: 1,
      aiuto: () => {
        const T = tastiDiFilo();
        const esempio = T ? T.etichettaFilo('Ctrl+Shift+U', 'win32') : '';
        return `"<azione>: <tasti>" (i tasti di un'icona del tasto destro, sull'elemento sotto il puntatore: es. "Condividi: ${esempio}" o la sequenza "Condividi: G poi I"); "<azione>: nessuna" la toglie`;
      },
      keys: ['combinazione_tasto_destro', 'combinazione di tasti', 'combinazioni di tasti', 'combinazione', 'combinazioni', 'tasti di un\'icona', 'scorciatoia del tasto destro'],
      build: combinazioneDetta,
    },
  ];

  global.SN_PREFERENZE_TASTI = { VOCI_DOPPIE, VOCI_SCORCIATOIE };
})(typeof globalThis !== 'undefined' ? globalThis : self);
