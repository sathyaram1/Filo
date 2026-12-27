// Timer, sveglie ed eventi del calendario nel registro delle azioni (actionLevels.js).

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');
  const { cit, elenco, targetList, targetCount } = global.SN_LIVELLI_COMUNI;

  // La sola voce presa, scritta dal main («Timer “Pasta”»): dice chi anche quando l'utente non l'ha nominato.
  const unaVoce = (list) => (list.length === 1 && typeof list[0] === 'string' && list[0]
    ? list[0].charAt(0).toLowerCase() + list[0].slice(1) : '');
  function wantsAll(action) {
    const v = action && (action.tutte ?? action.tutti ?? action.all);
    if (v === true) return true;
    return /^(true|1|si|sì|yes|tutte|tutti)$/i.test(String(v ?? ''));
  }
  function timerRefLabel(action) {
    const kind = String((action && (action.tipo ?? action.kind)) || '').toLowerCase();
    const cosa = /timer/.test(kind) ? 'i timer' : (/svegli|alarm/.test(kind) ? 'le sveglie' : 'sveglie e timer');
    const etichetta = String((action && (action.etichetta ?? action.label ?? action.nome)) || '').trim();
    if (wantsAll(action) && !etichetta) return `TUTTI ${cosa}`;
    if (etichetta) return cit(etichetta);
    return cosa;
  }
  function repeatLabel(action) {
    const M = global.SN_FILO_MEMORY;
    const raw = action && (action.ripeti ?? action.repeat ?? action.giorni);
    if (!raw || !M || !M.formatRepeat) return '';
    return M.formatRepeat(raw);
  }

  const REGISTRY = {
    TIMER: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const nome = a.label || a.etichetta;
        return nome ? ['Avviare il timer ', cit(nome)] : 'Avviare un timer';
      },
    },
    SVEGLIA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const ora = String(a.time || a.orario || '').trim();
        // Un orario di sole cifre resta nella frase: il resto è testo del modello e va nel riquadro.
        if (!ora || /^\d{1,2}(?:[:.]\d{2})?$/.test(ora)) return `Impostare una sveglia ${ora}`.trim();
        return ['Impostare una sveglia ', cit(ora, true)];
      },
    },
    // Cancellare e spostare sveglie e timer dalla chat. Il criterio del costo
    // è QUANTE cose sparirebbero, non come la richiesta è formulata: togliere la
    // sveglia che l'utente ha appena nominato è reversibile a costo zero (la
    // richiede di nuovo) → costo 1, si fa e basta. Cancellarne PIÙ D'UNA con
    // un colpo solo no: "leva tutte le sveglie, sono in ferie" porta via anche
    // quella dell'antibiotico, e chi l'ha detto se ne accorge il giorno dopo →
    // costo 2, e quando si chiede il popup elenca cosa sta per sparire. Il conto (`_targets`) lo
    // fa il main, che ha la lista vera; mai l'LLM. Senza il conto ripieghiamo
    // sulla forma della richiesta ("tutte" → 2), che è il caso prudente.
    CANCELLA_SVEGLIA: {
      costo: (a) => (targetCount(a) > 1 || (targetCount(a) == null && wantsAll(a)) ? 2 : 1),
      campo: null,
      describe: (a) => {
        const list = targetList(a);
        if (list.length) {
          return [`Filo sta per togliere ${list.length === 1 ? 'questa voce' : `queste ${list.length} voci`}:\n`,
            elenco(list), list.length === 1 ? '\n\nUna volta tolta non suonerà più.' : '\n\nUna volta tolte non suoneranno più.'];
        }
        return ['Togliere ', timerRefLabel(a)];
      },
    },
    MODIFICA_SVEGLIA: {
      // Spostare un orario è reversibile (basta rispostarlo) → costo 1.
      // Stesso freno della cancellazione quando il riferimento ne prende più
      // d'una: cambiare in blocco l'orario di cose che l'utente non ha in mente
      // è indistinguibile da un errore di comprensione.
      costo: (a) => (targetCount(a) > 1 ? 2 : 1),
      campo: null,
      describe: (a) => {
        const list = targetList(a);
        // #2097 — Posponi e Ripeti: un numero e un sì, mai testo del modello.
        const come = global.SN_ESITO.ripartenza(a);
        if (come) {
          const ripartire = come.ripeti ? ' con la stessa durata' : come.minuti === 1 ? ' di un minuto' : ` di ${come.minuti} minuti`;
          const verbo = come.ripeti ? 'far ripartire' : 'posporre';
          return list.length > 1
            ? [`Filo sta per ${verbo}${ripartire} queste ${list.length} voci:\n`, elenco(list)]
            : [verbo.charAt(0).toUpperCase() + verbo.slice(1), ' ', unaVoce(list) || timerRefLabel(a), ripartire];
        }
        const when = String(a.orario ?? a.time ?? a.at ?? '').trim();
        const rip = repeatLabel(a);
        const dove = when ? ` alle ${when}` : '';
        const quando = rip ? ` (${rip})` : '';
        if (list.length > 1) {
          // Un orario che non è solo cifre è testo del modello: nel popup va nel riquadro.
          const cifre = !when || /^\d{1,2}(?:[:.]\d{2})?$/.test(when);
          return [`Filo sta per spostare${cifre ? dove : ''}${quando} queste ${list.length} voci:\n`, elenco(list),
            ...(cifre ? [] : ['\n\nNuovo orario:\n', cit(when, true)])];
        }
        const cifre = !when || /^\d{1,2}(?:[:.]\d{2})?$/.test(when);
        return ['Spostare ', timerRefLabel(a), `${cifre ? dove : ''}${quando}`, ...(cifre ? [] : ['\n\nNuovo orario:\n', cit(when, true)])];
      },
    },
    // #3452 — un compito resta e lavora da solo: scriverlo costa quanto una lezione in memoria, e dopo una pagina letta si
    // chiede col testo esatto. Eliminare il cerca bonus cancella anche i dati dell'utente, che non tornano.
    COMPITO_RICORRENTE: {
      costo: (a) => {
        const op = String((a && a.operazione) || '');
        // Con `_errore` non succederà niente: chiedere un sì per poi rispondere con un errore è un giro a vuoto per l'utente.
        if (op === 'elenca' || (a && a._errore)) return 0;
        // Senza preparazione non si sa quale: il caso prudente. `null` è «nessuno con quel nome», e lo dice l'esito.
        if (op === 'elimina' && (a._bersaglio === undefined || (a._bersaglio && a._bersaglio.tipo === 'bonus'))) return 3;
        return op === 'crea' || op === 'modifica' ? 2 : 1;
      },
      campo: null,
      fonte: (a, out) => (Array.isArray(out.compiti) && out.compiti.some((c) => c && Array.isArray(c.novita) && c.novita.length)
        ? { classe: 5, campo: 'web', chiave: 'web:ricerca', motivo: 'ho riletto cosa hanno trovato sul web i tuoi compiti ricorrenti' } : null),
      describe: (a) => {
        const op = String((a && a.operazione) || '');
        const nome = cit((a && a._bersaglio && a._bersaglio.titolo) || (a && (a.etichetta || a.titolo)) || 'senza nome');
        if (op === 'elenca') return 'Leggere i compiti ricorrenti';
        if (op === 'elimina' && a._bersaglio && a._bersaglio.tipo === 'bonus') return ['Spegnere ', nome, ' e cancellare per sempre i dati che hai dato per cercarli e i bonus trovati'];
        const p = a && a._proposto;
        const cosa = { crea: 'Creare il compito ricorrente ', modifica: 'Cambiare il compito ricorrente ', sospendi: 'Sospendere ', riprendi: 'Riprendere ', elimina: 'Eliminare ', rimetti: 'Rimettere ', lancia: 'Lanciare adesso ' }[op];
        if (!cosa) return 'Un compito ricorrente';
        if (!p) return [cosa, nome];
        const C = global.SN_COMPITI_RICORRENTI;
        const ogni = C ? C.CADENZE[p.cadenza].nome : p.cadenza;
        return [`${cosa.trim()}, ${ogni}${a._costo && a._costo !== '—' ? ` (${a._costo})` : ''}: `, op === 'crea' ? cit(p.titolo) : nome, '\n\nCosa farà:\n', cit(p.testo)];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const fatto = { crea: 'Creato il compito ricorrente', modifica: 'Cambiato il compito ricorrente', sospendi: 'Sospeso', riprendi: 'Ripreso', elimina: 'Eliminato', rimetti: 'Rimesso', lancia: 'Lanciato' }[o.operazione];
        return fatto ? `${fatto} «${o.titolo}»` : 'Letti i compiti ricorrenti';
      },
    },
    EVENTO_CALENDARIO: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = a.title || a.titolo;
        return t ? ["Creare l'evento ", cit(t)] : 'Creare un evento';
      },
      // La finisce l'UTENTE con un click in chat: senza questa riga, al turno
      // dopo il modello non sa che è successo e tira a indovinare.
      // Senza un programma che apre l'invito l'evento resta nel file: il modello legge quello che legge l'utente (#1294).
      describeDone: (a) => (a && a._output && a._output.nonAperto
        ? `Evento salvato in un file, il calendario non si è aperto: "${a.title || a.titolo || ''}"`
        : `Evento aggiunto al calendario: "${a.title || a.titolo || ''}"`),
    },
  };

  global.SN_LIVELLI_TEMPO = { REGISTRY };
})(typeof globalThis !== 'undefined' ? globalThis : self);
