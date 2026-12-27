// Le azioni sulle schede nel registro delle azioni (actionLevels.js): chiudere e riaprire, «Aperti per dopo», bloccare e
// osservare, l'archivio, le pagine visitate e la cache.

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');
  if (!global.SN_LIVELLI_FONTI && typeof require === 'function') require('./actionLevelsFonti.js');
  const {
    cit, elenco, RISCHIO_INVENTATO, costoIndirizzo, indirizzoCheEsce, proxyDomain, targetList, targetCount, indirizzoDi,
  } = global.SN_LIVELLI_COMUNI;
  const { fonteSchedeChiuse } = global.SN_LIVELLI_FONTI;

  function periodoDetto(action) {
    const vuoto = (v) => v == null || v === '';
    if (action && (!vuoto(action.da) || !vuoto(action.a)) && action._periodo) {
      const quando = (iso) => new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
      const { da, a } = action._periodo;
      return da ? `dal ${quando(da)} al ${quando(a)}` : `fino al ${quando(a)}`;
    }
    const ore = Number(action && action.ore);
    if (Number.isFinite(ore) && ore > 0) return ore === 1 ? 'dell’ultima ora' : `delle ultime ${ore} ore`;
    const giorni = Number(action && action.giorni);
    if (Number.isFinite(giorni) && giorni > 0) return giorni === 1 ? 'dell’ultimo giorno' : `degli ultimi ${giorni} giorni`;
    const p = String((action && (action.periodo || action._nomePeriodo)) || '').toLowerCase();
    if (p === 'oggi') return 'di oggi';
    if (p === 'ieri') return 'di ieri';
    if (p === 'tutto') return 'di sempre';
    return 'dell’ultima ora';
  }
  // La regola del conto sta in src/shared/righeAttivita.js.
  function contoCancellazione(pagine, schede, opts) {
    if (!global.SN_RIGHE_ATTIVITA && typeof require === 'function') require('./righeAttivita.js');
    return global.SN_RIGHE_ATTIVITA.contoCancellazione(pagine, schede, opts);
  }
  function sitoDetto(action) {
    const s = String((action && (action._sito || action.sito)) || '').trim();
    return s ? ` su ${s}` : '';
  }

  const REGISTRY = {
    // #845 — la lista «Aperti per dopo»: l'ha fatta l'utente, ma titoli e indirizzi li hanno scritti i siti che ha
    // scelto di tenere (classe 3, come i siti segnati da lui). Sola lettura, niente esce → costo 0.
    CERCA_SALVATE: {
      costo: 0,
      campo: null,
      fonte: (a, out) => (Array.isArray(out.pagine) && out.pagine.length
        ? { classe: 3, campo: 'web', chiave: 'salvate:titoli', motivo: 'ho letto i titoli delle pagine che hai salvato per dopo, scritti dai siti' }
        : null),
      describe: (a) => {
        const q = String((a && (a.cerca ?? a.query ?? a.testo)) || '').replace(/\s+/g, ' ').trim();
        const quali = a && a.tolte === true ? 'le pagine tolte di recente da «Aperti per dopo»' : 'le pagine salvate per dopo';
        return q ? [`Cercare fra ${quali} `, cit(q.slice(0, 60))] : `Guardare ${quali}`;
      },
    },
    // Come il clic sulla lista: apre la pagina e la toglie, che si rimette salvandola di nuovo → costo 1.
    // L'indirizzo è quello in elenco, mai uno scritto dal modello.
    APRI_SALVATA: {
      costo: 1,
      campo: 'web',
      // Il titolo che torna l'ha scritto il sito, come in CERCA_SALVATE.
      fonte: (a, out) => (out.aperta
        ? { classe: 3, campo: 'web', chiave: 'salvate:titoli', motivo: 'ho letto il titolo di una pagina che hai salvato per dopo, scritto dal sito' }
        : null),
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        const quale = t ? cit(t) : 'una pagina salvata per dopo';
        return ['Aprire ', quale, a && a.tieni === true ? ', lasciandola in «Aperti per dopo»' : ' e toglierla da «Aperti per dopo»'];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const titolo = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!o.aperta) return 'Pagina salvata non aperta';
        return `Aperta «${titolo || 'la pagina salvata'}»${o.tolta ? ' e tolta da «Aperti per dopo»' : ', ancora in «Aperti per dopo»'}`;
      },
    },
    // #845.1 — come «Rimuovi» nella lista: va fra le tolte di recente, da dove si rimette (anche con l'Annulla della
    // chat) → costo 1. La voce è quella in elenco per id, mai una scritta dal modello.
    TOGLI_SALVATA: {
      costo: 1,
      campo: null,
      fonte: (a, out) => (out.tolta || out.rimessa
        ? { classe: 3, campo: 'web', chiave: 'salvate:titoli', motivo: 'ho letto il titolo di una pagina che hai salvato per dopo, scritto dal sito' }
        : null),
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        const quale = t ? cit(t) : 'una pagina salvata per dopo';
        return a && a.rimetti === true ? ['Rimettere ', quale, ' in «Aperti per dopo»'] : ['Togliere ', quale, ' da «Aperti per dopo»'];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const titolo = String(o.titolo || (a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'la pagina';
        if (o.rimessa) return `Rimessa «${titolo}» in «Aperti per dopo»`;
        if (o.tolta) return `Tolta «${titolo}» da «Aperti per dopo»`;
        return a && a.rimetti === true ? 'Pagina non rimessa' : 'Pagina non tolta';
      },
    },
    // #884 — le schede chiuse: titoli e riassunti scritti dai siti (o da un modello che li ha letti).
    SCHEDE_CHIUSE: {
      costo: 0,
      campo: null,
      fonte: (a, out) => fonteSchedeChiuse(Array.isArray(out.schede) ? out.schede.filter(Boolean) : []),
      describe: (a) => {
        const q = String((a && (a.cerca ?? a.query)) || '').replace(/\s+/g, ' ').trim();
        return q ? ['Cercare fra le schede chiuse ', cit(q.slice(0, 60))] : 'Guardare le schede chiuse';
      },
    },
    // Riaprire si disfa chiudendo: costo 1. L'indirizzo è quello dell'archivio, mai uno scritto dal modello.
    RIAPRI_SCHEDA: {
      costo: 1,
      campo: 'web',
      fonte: (a, out) => fonteSchedeChiuse(out.titolo || out.riassunto ? [out] : []),
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return ['Riaprire ', t ? cit(t) : 'una scheda chiusa'];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const t = String((a && a._titolo) || o.titolo || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (o.nonRaggiungibile) return `«${t || 'La pagina'}» non risponde più: c'è il suo riassunto`;
        return o.riaperta ? `Riaperta «${t || 'la scheda'}»` : 'Scheda non riaperta';
      },
    },
    // La prima riga di describe è quella che il diario mostra mentre si aspetta il clic.
    PULISCI_TAB: {
      costo: 2,
      campo: null,
      describe: () => 'Riordinare le schede e archiviare quelle non più utili.\n'
        + 'Le schede archiviate restano nel filo della home, e le ritrovi cercandole lì.',
      describeDone: (a) => {
        const n = Number(a && a._output && a._output.archived) || 0;
        return n ? `Schede riordinate: archiviate ${n} non più utili` : 'Schede riordinate: nessuna da archiviare';
      },
    },
    // Le schede (`_targets`, `_targetIds`) le sceglie il main, mai l'LLM (#413). Una si riapre dal filo della home:
    // costo 1; più d'una insieme è il freno di CANCELLA_SVEGLIA, così dopo una pagina letta «chiudile tutte» chiede.
    // Una bloccata (`_bloccate`, contate dal main) costa 2 anche da sola: l'utente aveva chiesto di tenerla (#2086).
    CHIUDI_SCHEDE: {
      costo: (a) => (targetCount(a) === 1 && !(Number(a && a._bloccate) > 0) ? 1 : 2),
      campo: null,
      describe: (a) => {
        const list = targetList(a);
        const b = Number(a && a._bloccate) || 0;
        const bloccate = !b ? '' : list.length === 1 ? '\n\nL\'avevi bloccata.' : `\n\n${b === 1 ? 'Una l\'avevi bloccata' : `${b} le avevi bloccate`}.`;
        const dove = (a && a._inIncognito ? '\n\nIn incognito non restano nel filo della home.'
          : '\n\nLe pagine chiuse restano nel filo della home, da dove le riapri.') + bloccate;
        if (!list.length) {
          const sito = String((a && (a.sito ?? a.dominio)) || '').trim();
          if (sito) return ['Chiudere le schede di ', cit(sito, true), dove];
          return [`${a && (a.tutte === true || a.tranne) ? 'Chiudere tutte le schede tranne questa' : 'Chiudere delle schede'}${dove}`];
        }
        const MOSTRATE = 15;
        const oltre = list.length > MOSTRATE ? `\n…e altre ${list.length - MOSTRATE}` : '';
        return [`Chiudere ${list.length === 1 ? 'questa scheda' : `queste ${list.length} schede`}:\n`,
          elenco(list.slice(0, MOSTRATE)), `${oltre}${dove}`];
      },
      describeDone: (a) => {
        const out = a && a._output;
        const n = out && Number.isFinite(Number(out.chiuse)) ? Number(out.chiuse) : targetList(a).length;
        // Dopo un OK il modello legge questa riga: le bloccate chiuse e le rimaste aperte (#2086) devono esserci.
        const R = global.SN_RESTANO_APERTE || (typeof require === 'function' ? require('./restanoAperte.js') : null);
        const resto = R && out ? R.frase(out) : '';
        if (!n) return `Nessuna scheda chiusa${resto ? `: ${resto}` : ''}`;
        const sblocco = R ? R.bloccateChiuse({ chiuse: n, bloccate: out && out.bloccate }) : '';
        const bloccate = sblocco ? ` (${sblocco})` : '';
        const dove = a && a._inIncognito ? '' : (n === 1 ? ': resta nel filo della home' : ': restano nel filo della home');
        return `${n === 1 ? 'Chiusa una scheda' : `Chiuse ${n} schede`}${bloccate}${dove}${resto ? `; ${resto}` : ''}`;
      },
    },
    // Cancellare per sempre è costo 4 (#1312).
    CANCELLA_ARCHIVIO: {
      costo: 4,
      campo: null,
      dove: 'Le schede archiviate l\'utente le toglie a mano dalla home: le trova col tasto «Cerca nel filo» fra le app a destra, e col tasto destro su ognuna «Togli dal filo».',
      describe: (a) => (a && a.tutto === true
        ? ["Svuotare l'archivio: tutte le schede chiuse.\nVengono eliminate DEFINITIVAMENTE: non si possono recuperare."]
        : ["Eliminare dall'archivio le schede su ", cit(a.query || a.testo || ''),
          '.\nVengono eliminate DEFINITIVAMENTE: non si possono recuperare.']),
      describeDone: (a) => {
        const n = Number(a && a._output && a._output.eliminate) || 0;
        const quante = `${n} ${n === 1 ? 'scheda' : 'schede'}`;
        return a && a.tutto === true ? `Archivio svuotato: eliminate DEFINITIVAMENTE ${quante}`
          : `Eliminate DEFINITIVAMENTE dall'archivio ${quante} su “${a.query || a.testo || ''}”`;
      },
    },
    // #866 — come in ogni browser: il popup dice quante pagine e di quale periodo, il conto lo fa il main (`_n`).
    // Non tornano più: cancellare per sempre, costo 4.
    CANCELLA_PAGINE: {
      costo: 4,
      campo: null,
      dove: 'Le pagine visitate l\'utente le cancella a mano nella pagina Sicurezza (filo://security/security.html), sezione «Pagine visitate»: l\'ultima ora, oggi o tutte; una o un gruppo alla volta dalla home, col tasto destro su una pagina nel filo, «Togli dal filo».',
      // #866.1 (D-12): toglie anche le schede chiuse del periodo, come un browser; chat e appunti restano.
      describe: (a) => {
        const quali = contoCancellazione(a && a._n, a && a._schede);
        const sito = String((a && (a._sito || a.sito)) || '').trim();
        const coda = 'Filo non le ricorderà più. Le chat restano.';
        return sito ? [`Cancellare ${quali} ${periodoDetto(a)} di questo sito:\n`, cit(sito, true), `\n${coda}`]
          : [`Cancellare ${quali} ${periodoDetto(a)}.\n${coda}`];
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const fatto = contoCancellazione(o.cancellate, o.schede, { fatto: true });
        return fatto ? `Cancellate ${fatto}${sitoDetto(a)} ${periodoDetto(a)}` : `Nessuna pagina visitata${sitoDetto(a)} ${periodoDetto(a)}`;
      },
    },
    // #825.1 — la cache si riempie di nuovo da sola: dura (i siti la prima volta sono più lenti) ma si rimedia.
    SVUOTA_CACHE: {
      costo: 2,
      campo: null,
      dove: 'L\'utente svuota la cache nella pagina Sicurezza (filo://security/security.html), sezione «Pagine visitate», tasto «Svuota la cache».',
      describe: () => 'Svuotare la cache di navigazione: le copie delle pagine che Filo tiene per aprirle più in fretta.\nCookie, accessi e cronologia restano; la prima volta i siti si aprono un po\' più lenti.',
      describeDone: () => 'Cache di navigazione svuotata',
    },
    // «Tieni sempre aperto X» (#823): la pulizia delle schede non lo archivia più. Si vede e si toglie in
    // Preferenze → Memoria. `_voce`/`_voci` le risolve il main prima del gate, mai l'LLM.
    TIENI_APERTA: {
      costo: 1,
      campo: 'web',
      describe: (a) => {
        const v = (a && (a._voce || a._detto)) || proxyDomain(a || {});
        return ['Tenere sempre aperto ', v ? cit(v, true) : 'questo sito'];
      },
      describeDone: (a) => `Da ora la pulizia delle schede non archivia ${(a && a._voce) || 'questo sito'}`,
    },
    NON_TENERE_APERTA: {
      costo: 1,
      campo: 'web',
      describe: (a) => {
        const voci = Array.isArray(a && a._voci) ? a._voci : [];
        const v = voci.length ? null : ((a && a._detto) || proxyDomain(a || {}));
        return ['Non tenere più sempre aperto ', voci.length > 1 ? elenco(voci) : voci.length ? cit(voci[0], true) : v ? cit(v, true) : 'questo sito'];
      },
      describeDone: (a) => `La pulizia delle schede può di nuovo archiviare ${(Array.isArray(a && a._voci) && a._voci.join(', ')) || 'questo sito'}`,
    },
    // #1397 — riparte la scheda che suonava, o si riapre il suo indirizzo: si disfa mettendo in pausa o chiudendo.
    RIPRENDI_AUDIO: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return t ? ['Far ripartire ', cit(t)] : 'Far ripartire la musica di prima';
      },
    },
    // Si disfa con RIPRENDI_AUDIO.
    PAUSA_AUDIO: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return t ? ['Mettere in pausa ', cit(t)] : 'Mettere in pausa quello che suona';
      },
    },
    MOSTRA_SCHEDA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (t) return ['Portarti su ', cit(t)];
        if (a && a.verso === 'dopo') return 'Portarti sulla scheda dopo';
        if (a && a.verso === 'recente') return 'Riportarti sulla scheda usata prima';
        return a && a.verso === 'prima' ? 'Portarti sulla scheda prima' : 'Portarti su una scheda aperta';
      },
    },
    // #2086 — come la voce del menu della linguetta; si disfano l'una con l'altra. Costo 1.
    BLOCCA_SCHEDA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return t ? ['Bloccare ', cit(t), ': le pulizie non la chiudono'] : 'Bloccare questa scheda: le pulizie non la chiudono';
      },
    },
    SBLOCCA_SCHEDA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return t ? ['Sbloccare ', cit(t)] : 'Sbloccare questa scheda';
      },
    },
    // #2876 — come la voce del menu della linguetta. Accendere chiede il sì: da lì Filo fa da solo quello che scrivono
    // altri. Spegnere toglie autonomia, costo 1. Un turno nato dalla scheda osservata non fa né l'uno né l'altro.
    OSSERVA_SCHEDA: {
      costo: (a) => (a && a.spegni === true ? 1 : 2),
      campo: null,
      describe: (a) => {
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (a && a.spegni === true) return t ? ['Smettere di osservare ', cit(t)] : 'Smettere di osservare la scheda';
        // #2984 — in un'app di messaggi il sì dice quali chat: con tutte, chiunque scriva all'utente.
        const tutte = a && (a.tutte === true || /^(true|1|si|sì|yes)$/i.test(String(a.tutte ?? '')));
        const chat = !tutte && a ? (Array.isArray(a.chat) ? a.chat : typeof a.chat === 'string' ? [a.chat] : [])
          .map((c) => String(c ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean).slice(0, 8) : [];
        const quali = tutte ? [', tutte le chat: chi ti scrive lì può chiedermi cose, e']
          : chat.length ? [chat.length === 1 ? ', la chat ' : ', le chat ', ...chat.flatMap((c, i) => [i ? (i === chat.length - 1 ? ' e ' : ', ') : '', cit(c)]), ':'] : [':'];
        return t ? ['Osservare ', cit(t), ...quali, ' quello che ci arriva scritto lo faccio da solo']
          : ['Osservare questa scheda', ...quali, ' quello che ci arriva scritto lo faccio da solo'];
      },
    },
    // Come Alt+S: la pagina resta in «Aperti per dopo», da dove si riapre con un clic. Costo 1. Con `url` è
    // «Salva link per dopo» del menu del link (#845.1): l'indirizzo passa prima dalla porta delle uscite, e pesa come
    // aprirlo (#1282.1): il sito si sente chiedere l'icona subito, e dalla lista si apre con un clic.
    SALVA_PER_DOPO: {
      costo: (a) => costoIndirizzo(a, 1),
      campo: (a) => (indirizzoDi(a) ? 'web' : null),
      uscita: indirizzoCheEsce,
      describe: (a) => {
        const link = indirizzoDi(a);
        if (link && a._nonCompare) {
          const primo = a._exfilReason ? `Salvare per dopo un link che ${a._exfilReason}, scritto a memoria da Filo` : 'Salvare per dopo un indirizzo scritto a memoria da Filo';
          return [`${primo}:\n`, cit(link, true), `\n\n${RISCHIO_INVENTATO}`];
        }
        if (link && a._exfil) {
          const why = a._exfilReason ? ` che ${a._exfilReason}` : '';
          return [`Salvare per dopo un link${why}:\n`, cit(link, true),
            '\n\nPotrebbe inviare tuoi dati a un sito esterno: il sito riceve subito una richiesta, e dalla lista il link si apre con un clic. Salva solo se l\'hai chiesto tu.'];
        }
        if (link) return ['Salvare per dopo il link ', cit(link, true)];
        const t = String((a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return t ? ['Salvare per dopo ', cit(t), ' e chiuderne la scheda'] : 'Salvare per dopo la pagina e chiuderne la scheda';
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        const t = String(o.titolo || (a && a._titolo) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        return o.salvata ? `Salvata per dopo «${t || 'la pagina'}»` : 'Pagina non salvata';
      },
    },
  };

  global.SN_LIVELLI_SCHEDE = { REGISTRY };
})(typeof globalThis !== 'undefined' ? globalThis : self);
