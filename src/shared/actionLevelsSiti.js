// Le azioni sul web e dentro una pagina nel registro delle azioni (actionLevels.js): aprire, cercare, leggere, cliccare,
// scrivere, l'aspetto della pagina, il paese da cui si apre un sito.

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');
  if (!global.SN_LIVELLI_FONTI && typeof require === 'function') require('./actionLevelsFonti.js');
  const {
    cit, elenco, alPercento, RISCHIO_INVENTATO, costoIndirizzo, indirizzoCheEsce, proxyDomain, indirizzoDi,
    ricercaImmaginiDi, descrizioneImmagineDi, modoSfondo, alOriginale, destinatari,
  } = global.SN_LIVELLI_COMUNI;
  const { fonteAgita, fonteFidata, fonteScaricamento } =global.SN_LIVELLI_FONTI;

  // Lo scontrino ha cinque campi fissi, riempiti dal motore (src/shared/agirePagina.js): un numero ignoto è un trattino.
  function righeScontrino(s) {
    const x = s || {};
    const importo = typeof x.importo === 'number' && Number.isFinite(x.importo)
      ? x.importo.toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
    return [`Importo: ${importo}`, `Valuta: ${x.valuta || '—'}`, `Sito: ${x.sito || '—'}`,
      `Venditore già usato: ${x.venditoreUsato ? 'sì' : 'no'}`, `Articolo: ${x.articolo || '—'}`];
  }
  function descriviClic(a) {
    const b = (a && a._bersaglio) || {};
    const cosa = b.etichetta ? cit(b.etichetta) : null;
    const dove = b.sito ? [' su ', cit(b.sito, true)] : [];
    if (b.genere === 'acquisto') {
      return ['Comprare', ...dove, cosa ? ' premendo ' : '', ...(cosa ? [cosa] : []), '\n\nScontrino:\n', elenco(righeScontrino(a._scontrino)),
        '\n\nSe il sì parte, il sito riceve l\'ordine e il pagamento: non si annulla da Filo.'];
    }
    if (b.genere === 'carrello') return ['Mettere nel carrello', ...dove, ...(cosa ? [': ', cosa] : [])];
    if (b.genere === 'accesso' && b.consenso) {
      return ['Dare il consenso a un\'altra app', ...dove, ...(cosa ? [' premendo ', cosa] : []), '\n\nL\'app riceve gli accessi elencati nella pagina: leggili prima di dire sì.'];
    }
    if (b.genere === 'ignoto') {
      return cosa ? ['Non so cosa fa questo pulsante: ', cosa, ...dove] : ['Non so cosa fa un pulsante senza scritta', ...dove];
    }
    if (b.genere === 'accesso') {
      return ['Accedere', ...dove, ...(cosa ? [' con ', cosa] : []), '\n\nLa password, se serve, la scrivi tu: Filo non scrive credenziali.'];
    }
    if (b.genere === 'invio' && b.verbo) return [b.verbo, ...dove, ...(cosa ? [' premendo ', cosa] : []), ...destinatari().parti(b.destinatari)];
    if (b.genere === 'invio') return ['Inviare', ...dove, ...(cosa ? [' con ', cosa] : []), ...destinatari().parti(b.destinatari), '\n\nIl sito riceve quello che c\'è nel modulo.'];
    return cosa ? ['Cliccare ', cosa, ...dove] : 'Cliccare in una pagina';
  }

  // Le location curate combaciano con ProxyTab.LOCATIONS; ogni altro alpha-2 valido ripiega
  // sul codice maiuscolo: a voce si può chiedere un paese fuori dalla lista.
  const COUNTRY_LABELS = {
    us: 'Stati Uniti', gb: 'Regno Unito', fr: 'Francia', de: 'Germania',
    es: 'Spagna', nl: 'Paesi Bassi', jp: 'Giappone',
  };
  function proxyCountry(action) {
    return action.country ?? action.paese ?? action.codicePaese ?? action.location;
  }
  function countryLabel(c) {
    const code = String(c || '').trim().toLowerCase();
    if (!/^[a-z]{2}$/.test(code)) return '';
    return COUNTRY_LABELS[code] || code.toUpperCase();
  }

  // Il comando del lettore video che scrive un file o condivide, o ''. Senza il modulo vale come se scrivesse.
  function salvaDalVideo(a) {
    if (!global.SN_LETTORE_VIDEO && typeof require === 'function') { try { require('./lettoreVideo.js'); } catch (_) {} }
    const L = global.SN_LETTORE_VIDEO;
    if (!L) return 'comando';
    const c = L.comando(a || {});
    // Un comando scritto male non fa niente: il suo perché torna al modello, senza chiedere un OK per un errore.
    return !c.ok ? '' : L.SCRIVONO.includes(c.comando.cosa) ? c.comando.cosa : '';
  }

  const REGISTRY = {
    NAVIGA: {
      // Aprire un link è di norma innocuo → costo 1. ECCEZIONE
      // anti-esfiltrazione: se l'URL trasporta FUORI dati sensibili che il
      // modello aveva nel contesto (taint-match) o ha la forma di un payload di
      // esfiltrazione da origine non fidata (fallback strutturale), sale a
      // costo 2, e dove la risposta è chiedere il popup mostra l'URL. Il flag `_exfil` lo calcola il
      // main (src/main/services/handlers.js → src/shared/urlExfil.js); mai l'LLM.
      // La ricerca dell'Aiuto (`cerca`) porta fuori testo della pagina: costo 2, deciso qui una volta sola
      // (#530). Il campo può solo alzare il costo, quindi chi lo forgia non ottiene niente.
      costo: (a) => costoIndirizzo(a, a && a.cerca ? 2 : 1),
      campo: 'web',
      uscita: indirizzoCheEsce,
      describe: (a) => {
        const url = indirizzoDi(a) || 'una pagina';
        const N0 = global.SN_URL_NAV;
        const file = a && typeof a._fileDelComputer === 'string' && N0 && N0.fileDiQuestoComputer && N0.fileDiQuestoComputer(url)
          ? a._fileDelComputer : '';
        if (file) {
          return a._fileNonScritto
            ? ['Aprire in una scheda il file del computer ', cit(file, true), '\n\nIl percorso non l\'hai scritto tu: apri solo se l\'hai chiesto tu.']
            : ['Aprire il file ', cit(file, true)];
        }
        if (a && a._nonCompare) {
          const primo = a._exfilReason ? `Aprire un link che ${a._exfilReason}, scritto a memoria da Filo` : 'Aprire un indirizzo scritto a memoria da Filo';
          return [`${primo}:\n`, cit(url, true), `\n\n${RISCHIO_INVENTATO}`];
        }
        if (a && a._exfil) {
          const why = a._exfilReason ? ` che ${a._exfilReason}` : '';
          return [`Aprire un link${why}:\n`, cit(url, true),
            '\n\nPotrebbe inviare tuoi dati a un sito esterno. Apri solo se l\'hai chiesto tu.'];
        }
        // Le parole della ricerca le sceglie chi la chiede: si mostrano solo se l'indirizzo cerca proprio quelle (#1312).
        const N = global.SN_URL_NAV;
        if (a && typeof a.cerca === 'string' && a.cerca.trim() && N && N.eRicercaDi && N.eRicercaDi(url, a.cerca)) {
          return ['Cercare sul web:\n', cit(a.cerca.trim())];
        }
        return indirizzoDi(a) ? ['Aprire ', cit(url, true)] : 'Aprire una pagina';
      },
    },
    CERCA_WEB: {
      // Cercare è leggere, e il risultato resta in chat → costo 0. ECCEZIONE anti-esfiltrazione: se
      // la query trasporta FUORI un segreto (memoria, o ciò che il modello ha
      // letto nel turno) sale a costo 2, e il popup mostra la query. Il
      // flag `_exfil` lo calcola il main (→ urlExfil.js); mai l'LLM.
      costo: (a) => (a && a._exfil ? 2 : 0),
      campo: 'web',
      uscita: (a) => String((a && (a.query ?? a.q ?? a.testo ?? a.text)) || ''),
      fonte: (a, out) => (Array.isArray(out.results) && out.results.length
        ? { classe: 5, campo: 'web', chiave: 'web:ricerca', motivo: 'ho fatto una ricerca sul web' } : null),
      describe: (a) => {
        const q = a.query || a.q || a.testo || a.text || '';
        if (a && a._exfil) {
          const why = a._exfilReason ? ` che ${a._exfilReason}` : '';
          return [`Cercare sul web un testo${why}:\n`, cit(q),
            '\n\nPotrebbe inviare tuoi dati a un motore di ricerca. Cerca solo se l\'hai chiesto tu.'];
        }
        return ['Cercare sul web ', cit(q)];
      },
    },
    // #2272 — come CERCA_WEB: la ricerca porta fuori la sua query, e il main alza il costo se ci viaggia un segreto.
    // Con `sfondo` cambia anche lo sfondo della home (#3498): costo 1, come IMPOSTA_ESTETICA.
    IMMAGINI_WEB: {
      costo: (a) => (a && a._exfil ? 2 : modoSfondo(a) ? 1 : 0),
      campo: 'web',
      uscita: (a) => ricercaImmaginiDi(a),
      fonte: (a, out) => (Array.isArray(out.immagini) && out.immagini.length
        ? { classe: 5, campo: 'web', chiave: 'web:immagini', motivo: 'ho cercato immagini sul web' } : null),
      describe: (a) => {
        const q = ricercaImmaginiDi(a);
        if (a && a._exfil) {
          const why = a._exfilReason ? ` che ${a._exfilReason}` : '';
          return [`Cercare immagini sul web con un testo${why}:\n`, cit(q),
            '\n\nPotrebbe inviare tuoi dati a un motore di ricerca. Cerca solo se l\'hai chiesto tu.'];
        }
        return [`Cercare immagini ${modoSfondo(a) ? 'per lo sfondo della home' : 'di'} `, cit(q)];
      },
    },
    // Disegnare costa qualche centesimo e non tocca niente dell'utente: si annulla ignorando l'immagine.
    GENERA_IMMAGINE: {
      costo: 1,
      campo: null,
      describe: (a) => [modoSfondo(a) ? 'Disegnare lo sfondo della home: ' : 'Disegnare un\'immagine: ', cit(descrizioneImmagineDi(a))],
    },
    // #949 — togliere una risposta ricordata non concede niente: il sito torna a chiedere.
    TOGLI_PERMESSO_SITO: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const sito = String((a && (a.sito ?? a.dominio)) || '').trim();
        const p = String((a && a.permesso) || '').trim();
        return [p ? 'Togliere il permesso ' : 'Togliere i permessi ricordati', ...(p ? [cit(p), ' di '] : [' di ']),
          sito ? cit(sito, true) : 'un sito'];
      },
      describeDone: (a) => {
        const tolte = (a && a._output && Array.isArray(a._output.tolte)) ? a._output.tolte : [];
        return tolte.length ? `Tolte le risposte ricordate: ${tolte.join('; ')} (il sito tornerà a chiedere)` : 'Nessuna risposta tolta';
      },
    },
    LEGGI_PAGINA: {
      // Leggere è sola lettura, ma scaricare è una richiesta che esce: costa come aprire lo stesso indirizzo (NAVIGA).
      // La scheda già aperta si legge senza uscire: resta in chat. `_nonCompare` ed `_exfil` li scrive il main, mai l'LLM.
      costo: (a) => costoIndirizzo(a, indirizzoDi(a) ? 1 : 0),
      campo: 'web',
      uscita: indirizzoCheEsce,
      // Chi scrive la pagina è un autore ignoto, anche quando la pagina è una scheda dell'utente, salvo un sito fidato.
      fonte: (a, out) => (out && (out.testo || out.text)
        ? fonteFidata(out) || { classe: 5, campo: 'web', chiave: 'web:pagina', motivo: out.fonte === 'scheda' ? 'ho letto una pagina aperta in una tua scheda' : 'ho letto una pagina web' }
        : null),
      describe: (a) => {
        const url = indirizzoDi(a);
        if (!url && a && a.scheda) return ['Leggere la pagina aperta nella scheda ', cit(a.scheda)];
        if (a && a._nonCompare) {
          const primo = a._exfilReason ? `Leggere una pagina il cui indirizzo ${a._exfilReason}, scritto a memoria da Filo` : 'Leggere un indirizzo scritto a memoria da Filo';
          return [`${primo}:\n`, cit(url, true), `\n\n${RISCHIO_INVENTATO}`];
        }
        if (a && a._exfil) {
          const why = a._exfilReason ? ` (${a._exfilReason})` : '';
          return [`Filo sta per leggere una pagina il cui indirizzo${why}:\n`, cit(url, true),
            '\n\nPotrebbe inviare tuoi dati a un sito esterno. Conferma solo se l\'hai chiesto tu.'];
        }
        return url ? ['Leggere la pagina ', cit(url, true)] : 'Leggere una pagina';
      },
      describeDone: (a) => {
        const url = indirizzoDi(a);
        return url ? `Letta la pagina ${url}` : 'Letta una pagina';
      },
    },
    TRASCRIVI_MEDIA: {
      // Come LEGGI_PAGINA: scarica un indirizzo (o legge la scheda aperta) e il parlato è testo di uno sconosciuto (#519).
      costo: (a) => costoIndirizzo(a, indirizzoDi(a) ? 1 : 0),
      campo: 'web',
      uscita: indirizzoCheEsce,
      fonte: (a, out) => (out && out.trascrizione
        ? { classe: 5, campo: 'web', chiave: 'web:pagina', motivo: 'ho trascritto un audio dal web' }
        : null),
      describe: (a) => {
        const url = indirizzoDi(a);
        if (!url && a && a.scheda) return ['Trascrivere l\'audio della scheda ', cit(a.scheda)];
        if (a && a._nonCompare) return ['Trascrivere un indirizzo scritto a memoria da Filo:\n', cit(url, true), `\n\n${RISCHIO_INVENTATO}`];
        if (a && a._exfil) {
          const why = a._exfilReason ? ` (${a._exfilReason})` : '';
          return [`Filo sta per scaricare un audio il cui indirizzo${why}:\n`, cit(url, true),
            '\n\nPotrebbe inviare tuoi dati a un sito esterno. Conferma solo se l\'hai chiesto tu.'];
        }
        return url ? ['Trascrivere l\'audio di ', cit(url, true)] : 'Trascrivere un audio';
      },
      describeDone: (a) => {
        const url = indirizzoDi(a);
        return url ? `Trascritto l'audio di ${url}` : 'Trascritto un audio';
      },
    },
    RITAGLIA_VIDEO: {
      // #3076 — scarica il video come TRASCRIVI_MEDIA e ne salva dei pezzi nei Download: ogni file resta lì, da aprire
      // o cancellare. Nell'esito non torna testo del sito, solo tempi e i titoli scelti dal modello.
      costo: (a) => costoIndirizzo(a, indirizzoDi(a) ? 1 : 0),
      campo: 'web',
      uscita: indirizzoCheEsce,
      describe: (a) => {
        const url = indirizzoDi(a);
        const n = Array.isArray(a && a.pezzi) ? a.pezzi.length : 0;
        const quante = n === 1 ? 'una clip' : n ? `${n} clip` : 'delle clip';
        if (!url && a && a.scheda) return [`Tagliare ${quante} dal video della scheda `, cit(a.scheda)];
        // Un video del computer (#3076.1): `_fileDelComputer` e `_fileNonScritto` li scrive il main, mai l'LLM.
        if (a && typeof a._fileDelComputer === 'string' && a._fileDelComputer) {
          return a._fileNonScritto
            ? [`Tagliare ${quante} dal video del computer `, cit(a._fileDelComputer, true), '\n\nIl percorso non l\'hai scritto tu: conferma solo se l\'hai chiesto tu.']
            : [`Tagliare ${quante} dal video `, cit(a._fileDelComputer, true)];
        }
        if (a && a._nonCompare) return ['Tagliare un video da un indirizzo scritto a memoria da Filo:\n', cit(url, true), `\n\n${RISCHIO_INVENTATO}`];
        if (a && a._exfil) {
          const why = a._exfilReason ? ` (${a._exfilReason})` : '';
          return [`Filo sta per scaricare un video il cui indirizzo${why}:\n`, cit(url, true),
            '\n\nPotrebbe inviare tuoi dati a un sito esterno. Conferma solo se l\'hai chiesto tu.'];
        }
        return url ? [`Tagliare ${quante} da `, cit(url, true)] : `Tagliare ${quante} da un video`;
      },
      describeDone: (a) => {
        const n = Array.isArray(a && a._output && a._output.clip) ? a._output.clip.length : 0;
        return n === 1 ? 'Salvata una clip nei Download' : n ? `Salvate ${n} clip nei Download` : 'Nessuna clip salvata';
      },
    },
    // #426 — scaricare un indirizzo lo contatta come aprirlo: la porta delle uscite lo giudica come NAVIGA
    // (porteUscita.js), e il file passa dal gestore degli scaricamenti, con la sua domanda sui programmi.
    SCARICA_FILE: {
      costo: (a) => costoIndirizzo(a, 1),
      campo: 'web',
      fonte: fonteScaricamento,
      uscita: indirizzoCheEsce,
      describe: (a) => {
        const url = indirizzoDi(a);
        // Un link della pagina che porta a un altro sito (`_link`, dal main): chi dice sì deve vedere dove (#1829).
        const altrove = a && a._link ? ['\n\nIl file sta su un altro sito:\n', cit(a._link, true)] : [];
        if (a && a._nonCompare) {
          return ['Scaricare un file da un indirizzo scritto a memoria da Filo:\n', cit(url, true), ...altrove, `\n\n${RISCHIO_INVENTATO}`];
        }
        if (a && a._exfil) {
          const why = a._exfilReason ? ` che ${a._exfilReason}` : '';
          return [`Scaricare un file da un link${why}:\n`, cit(url, true), ...altrove,
            '\n\nPotrebbe inviare tuoi dati a un sito esterno. Scarica solo se l\'hai chiesto tu.'];
        }
        // La scritta vera del pulsante, letta nella pagina (`_pulsante`, dal main): quella del modello può esserne un pezzo.
        const pulsante = String((a && (a._pulsante || a.pulsante)) || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (url && pulsante) return ['Premere ', cit(pulsante), ' per scaricare il file della pagina ', cit(url, true), ...altrove];
        return url ? ['Scaricare il file ', cit(url, true)] : 'Scaricare un file';
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        if (!o.avviato && o.premuto) return 'Pulsante premuto, file non ancora partito';
        return o.avviato ? `${o.domanda ? 'Aspetta la tua risposta' : 'Scaricamento partito'}: ${String(o.nome || 'il file').slice(0, 80)}` : 'File non scaricato';
      },
    },
    // #3491 — muovere il lettore aperto non cambia niente dell'utente: costo 0, così parte anche se la domanda porta con
    // sé il nome di un file scritto da altri. Un file nuovo nei Download si annulla con Ctrl+Z, condividere scrive al più
    // gli appunti: costo 1.
    COMANDA_VIDEO: {
      costo: (a) => (salvaDalVideo(a) ? 1 : 0),
      campo: null,
      describe: (a) => ({ fotogramma: 'Salvare un fotogramma del video nei Download', salva_pezzo: 'Salvare un pezzo del video nei Download', salva_copia: 'Salvare una copia del video nei Download', condividi: 'Condividere il video' })[salvaDalVideo(a)] || 'Comandare il video aperto',
    },
    // ── proxy per-tab via linguaggio naturale (#152) ──────────────────────────
    // Tutte costo 1: instradare una scheda da un altro paese (o salvare una
    // regola per dominio) è completamente reversibile — "torna in Italia" /
    // "togli la regola" annullano. La separazione del cookie jar è inerente al
    // proxy e l'utente l'ha chiesta esplicitamente; il flusso AUTOMATICO da
    // geo-block (che invece propone quando ci sono login attivi) vive altrove.
    PROXY_TAB: {
      costo: 1,
      campo: 'web',
      describe: (a) => `Aprire questa scheda da ${countryLabel(proxyCountry(a)) || 'un altro paese'}`,
    },
    RIMUOVI_PROXY: {
      costo: 1,
      campo: 'web',
      describe: () => 'Riportare questa scheda alla connessione diretta (Italia)',
    },
    RIMUOVI_PROXY_TUTTE: {
      costo: 1,
      campo: 'web',
      describe: () => 'Riportare tutte le schede instradate da un altro paese alla connessione diretta',
    },
    REGOLA_PROXY_DOMINIO: {
      costo: 1,
      campo: 'web',
      describe: (a) => {
        const d = proxyDomain(a);
        const da = ` da ${countryLabel(proxyCountry(a)) || 'un altro paese'}`;
        return d ? ['Aprire sempre ', cit(d, true), da] : `Aprire sempre questo sito${da}`;
      },
    },
    RIMUOVI_REGOLA_PROXY: {
      costo: 1,
      campo: 'web',
      describe: (a) => {
        const d = proxyDomain(a);
        return ['Togliere la regola "apri sempre da un altro paese" per ', d ? cit(d, true) : 'questo sito'];
      },
    },
    // ── estetica del CONTENUTO della pagina via chat (#185) ───────────────────
    // Filo cambia l'aspetto del testo della pagina che l'utente sta guardando
    // ("scrivi in grassetto tutti i titoli"). Costo 1: si applica subito, vale
    // SOLO per quella pagina (CSS iniettato live) ed è completamente reversibile
    // (basta ricaricare la pagina, o "togli le modifiche" → RIPRISTINA_STILE_PAGINA).
    // Il CSS prodotto dall'LLM viene SANIFICATO dal main (src/shared/pageRestyle.js)
    // prima dell'iniezione: niente at-rule, url(), graffe o markup.
    STILE_PAGINA: {
      costo: 1,
      campo: 'web',
      describe: (a) => {
        const d = a && (a.descrizione ?? a.description);
        if (d && String(d).trim()) return ["Cambiare l'aspetto della pagina:\n", cit(String(d).trim())];
        return 'Cambiare l\'aspetto del testo della pagina';
      },
    },
    RIPRISTINA_STILE_PAGINA: {
      costo: 1,
      campo: 'web',
      describe: () => 'Togliere le modifiche di stile applicate alla pagina',
    },
    // #756.1 — costo 1: con la privacy massima il sito si dimentica comunque qualche minuto dopo; qui solo subito.
    DIMENTICA_SITO: {
      costo: 1,
      campo: 'web',
      describe: () => 'Dimenticare adesso il sito della scheda (cookie e dati), ricaricando la pagina',
    },
    // ── zoom della pagina via chat (#686) ────────────────────────────────────
    // Costo 1: è la stessa cosa che fanno Ctrl +/- e Ctrl 0, visibile e
    // reversibile in un tasto.
    ZOOM_PAGINA: {
      costo: 1,
      campo: null,
      describe: (a) => {
        const Z = global.SN_ZOOM;
        const perc = Z ? Z.leggiPercentuale(a && (a.percentuale ?? a.percent ?? a.valore)) : null;
        if (perc != null) return `Portare lo zoom della pagina ${alPercento(Math.round(perc))}`;
        const verso = String((a && (a.verso ?? a.direzione ?? a.direction)) || '').trim().toLowerCase();
        if (verso === 'in') return 'Ingrandire la pagina di un passo';
        if (verso === 'out') return 'Rimpicciolire la pagina di un passo';
        if (verso === 'reset') return 'Riportare la pagina alla dimensione reale (100%)';
        return 'Cambiare lo zoom della pagina';
      },
    },
    // #504 — la traduzione della pagina chiesta a parole: la stessa dell'icona, che si disfa con «Mostra originale». Costa
    // i token della traduzione come il clic; dopo una lettura di testo altrui, al livello Conservativo chiede.
    TRADUCI_PAGINA: {
      costo: 1,
      campo: null,
      describe: (a) => (alOriginale(a) ? 'Rimettere la pagina nella sua lingua originale' : 'Tradurre la pagina in italiano'),
    },
    // #575, #1656 — dentro una pagina: leggere e navigare partono liberi a ogni livello; il costo di un clic lo leggono le
    // regole fisse sulla pagina (`_bersaglio`, scritto solo dal main in azioni/pagina.js): i costi stanno in agirePagina.js.
    ELEMENTI_PAGINA: {
      costo: 0,
      campo: 'web',
      fonte: fonteAgita,
      // Guardare comprende scorrere (`verso`) e aspettare che compaia un testo (`cerca`): tutte letture.
      describe: (a) => (a && a.url ? ['Guardare la pagina ', cit(a.url, true)] : 'Guardare una pagina aperta'),
      describeDone: () => 'Guardata la pagina',
    },
    CLICCA: {
      costo: (a) => {
        const b = a && a._bersaglio;
        return b && Number.isInteger(b.costo) && b.costo >= 0 && b.costo <= 3 ? b.costo : 0;
      },
      campo: 'web',
      destinatari: (a) => a && a._bersaglio && a._bersaglio.destinatari,
      fonte: fonteAgita,
      describe: descriviClic,
      describeDone: (a) => {
        const b = (a && a._bersaglio) || {};
        return b.etichetta ? `Cliccato «${String(b.etichetta).slice(0, 60)}»` : 'Cliccato nella pagina';
      },
    },
    SCRIVI_NELLA_PAGINA: {
      // Con dentro dati dell'utente che il modello aveva nel contesto (`_exfil`, dal main) chiede come un link che li porta fuori;
      // una scelta che il sito manda appena cambia, o un interruttore che Filo non riconosce (`_bersaglio`, dalle regole
      // fisse), chiede come il clic.
      costo: (a) => {
        const b = a && a._bersaglio;
        const invio = b && /^(invio|ignoto)$/.test(b.genere) && Number.isInteger(b.costo) && b.costo >= 0 && b.costo <= 3 ? b.costo : 0;
        return Math.max(a && a._exfil ? 2 : 0, invio);
      },
      campo: 'web',
      // Quello che Filo scrive in un campo lo legge il sito: passa dalla porta delle uscite come ogni testo che esce.
      uscita: (a) => String((a && (a.testo ?? a.text)) ?? ''),
      fonte: fonteAgita,
      describe: (a) => {
        const b = (a && a._bersaglio) || {};
        return [b.scelta ? 'Scegliere ' : 'Scrivere ', cit(String((a && a.testo) ?? '')), b.etichetta ? ' nel campo ' : ' in un campo', ...(b.etichetta ? [cit(b.etichetta)] : []),
          ...(b.sito ? [' su ', cit(b.sito, true)] : []),
          ...(b.genere === 'ignoto' ? ['\n\nNon so cosa cambia questa scelta.'] : []),
          ...(b.genere === 'invio' && b.verbo ? [`\n\nÈ una scelta che può ${b.verbo.toLowerCase()} qualcosa.`] : []),
          ...(b.genere === 'invio' && !b.verbo ? ['\n\nIl sito invia il modulo appena la scelta cambia: riceve quello che c\'è dentro.'] : []),
          ...(a && a._exfil ? [`\n\nIl testo ${a._exfilReason ? `${a._exfilReason}: ` : ''}il sito lo legge appena è scritto. Conferma solo se l'hai chiesto tu.`] : [])];
      },
      describeDone: () => 'Scritto nel campo',
    },
    // Un'immagine dell'utente va a Google: costo 2, come la ricerca dell'Aiuto che porta fuori testo della pagina.
    CERCA_IMMAGINE: {
      costo: 2,
      campo: 'web',
      describe: (a) => {
        const n = Number(a && a.immagine);
        if (Number.isInteger(n) && n > 0) return `Cercare con Google Lens l'immagine ${n} di questa chat`;
        return a && a.scheda != null ? 'Cercare con Google Lens l\'immagine più grande della pagina'
          : 'Cercare con Google Lens l\'immagine (l\'ultima mandata in chat, o la più grande della pagina)';
      },
      describeDone: (a) => {
        const o = (a && a._output) || {};
        if (!o.cercata) return 'Immagine non cercata';
        return o.numero ? `Cercata con Google Lens l'immagine ${o.numero} di questa chat` : 'Cercata con Google Lens l\'immagine della pagina';
      },
    },
  };

  global.SN_LIVELLI_SITI = { REGISTRY };
})(typeof globalThis !== 'undefined' ? globalThis : self);
