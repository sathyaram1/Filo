// Ciò che più aree del registro delle azioni usano insieme (actionLevels.js): i pezzi di frase nel riquadro, il costo e
// il campo di un indirizzo che esce, chi colpisce un'azione su più voci.

(function (global) {
  'use strict';

  // Un testo che non è di Filo (scritto dal modello, o salvato e ripetuto) va in
  // un pezzo suo: il popup lo chiude in un riquadro, e nessun carattere del testo
  // può chiuderlo prima (#592.7). Sentinella in tests/unit/actionLevels.test.mjs.
  const cit = (testo, nuda) => (nuda ? { citazione: String(testo), nuda: true } : { citazione: String(testo) });
  function breve(testo, max = 80) {
    const t = Array.from(String(testo == null ? '' : testo));
    return t.length > max ? `${t.slice(0, max - 1).join('').trimEnd()}…` : t.join('');
  }
  // Un nome che arriva da fuori e può essere lunghissimo: restano i due capi, perché il prezzo sta spesso in fondo.
  // `intero` si legge all'hover.
  const citBreve = (testo) => {
    const t = Array.from(String(testo));
    return t.length > 200 ? { citazione: `${t.slice(0, 120).join('').trimEnd()} … ${t.slice(-75).join('').trimStart()}`, intero: String(testo) } : cit(testo);
  };
  const elenco = (voci) => ({ elenco: voci.map(String) });
  // L'articolo davanti alla percentuale: la regola sta in src/shared/sistema.js.
  const alPercento = (p) => {
    if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
    return global.SN_SISTEMA.alPercento(p);
  };

  // `_nonCompare`, un indirizzo scritto dal modello (#553), e `_exfil`, uno che porta fuori dati: li scrive il main
  // (porteUscita.js → controllaUscita), mai l'LLM, e possono solo alzare.
  const RISCHIO_INVENTATO = 'Non compare da nessuna parte: non nelle tue parole, non nei risultati, non nelle pagine lette. '
    + 'Un indirizzo inventato può portare fuori tuoi dati anche scritto con parole normali. Conferma solo se l\'hai chiesto tu.';
  function costoIndirizzo(a, base) {
    // `_uscitaComando` (#2293.1): un comando il cui sito non si legge, o che manda al sito altro testo. Lo scrive il main.
    if (a && a._uscitaComando) return 3;
    // Un file del computer col percorso che l'utente non ha scritto (#1905): `_fileNonScritto` lo scrive il main.
    return a && (a._nonCompare || a._exfil || a._fileNonScritto) ? Math.max(base, 2) : base;
  }

  // La regola è quella dei link (src/shared/urlNav.js); senza il modulo ogni indirizzo vale fuori.
  const questoComputer = (host) => !!(global.SN_URL_NAV && global.SN_URL_NAV.questoComputer(host));
  const restaSulComputer = (url) => !!(global.SN_URL_NAV && global.SN_URL_NAV.restaSulComputer(url));
  // Il testo che un link o una lettura portano fuori: niente se l'indirizzo è del computer stesso, come un comando (#2255).
  const indirizzoCheEsce = (a) => { const url = indirizzoDi(a); return restaSulComputer(url) ? '' : url; };

  function proxyDomain(action) {
    return action.dominio ?? action.domain ?? action.sito;
  }

  // ── sveglie e timer: da cosa dipende il costo ────────────────────────────
  // `_targets` è l'elenco (già leggibile) di ciò che l'azione colpirebbe
  // DAVVERO: lo calcola il main leggendo la lista, mai l'LLM. Quando manca
  // (registro consultato fuori dal main) i conti tornano null e si ripiega
  // sulla forma della richiesta.
  function targetList(action) {
    return Array.isArray(action && action._targets) ? action._targets : [];
  }
  function targetCount(action) {
    return Array.isArray(action && action._targets) ? action._targets.length : null;
  }

  // La stessa spiegazione in una riga di testo: la regola sta in SN_ESITO, che disegna anche le righe a pezzi.
  function esito() {
    if (!global.SN_ESITO && typeof require === 'function') { try { require('./esitoAzione.js'); } catch (_) {} }
    return global.SN_ESITO;
  }
  const piatto = (parti) => esito().piatto(parti);

  // L'indirizzo di un'azione che esce in rete, preso da tutti i campi che l'esecuzione accetta: il freno contro
  // l'esfiltrazione, il popup e chi esegue leggono lo stesso campo, o un campo in più diventa una porta (#553).
  const CAMPI_INDIRIZZO = ['url', 'href', 'link', 'indirizzo'];
  function indirizzoDi(action) {
    if (!action || typeof action !== 'object') return '';
    for (const k of CAMPI_INDIRIZZO) {
      const v = action[k];
      if (v != null && String(v).trim()) return String(v).trim();
    }
    return '';
  }

  // Il testo di una ricerca di immagini (#2272): chi la esegue, il freno sulle uscite e quello sui segreti leggono questo.
  // Lo stesso per il testo di un'immagine da creare: chi la crea e chi racconta il passo leggono questo (#2272.2).
  const CAMPI_RICERCA_IMMAGINI = ['query', 'cerca', 'testo', 'q', 'text'];
  const CAMPI_DESCRIZIONE_IMMAGINE = ['descrizione', 'prompt', 'testo', 'query'];
  function primoTesto(action, campi) {
    if (!action || typeof action !== 'object') return '';
    for (const k of campi) {
      const v = action[k];
      if (v != null && String(v).trim()) return String(v).trim();
    }
    return '';
  }
  const ricercaImmaginiDi = (action) => primoTesto(action, CAMPI_RICERCA_IMMAGINI);
  const descrizioneImmagineDi = (action) => primoTesto(action, CAMPI_DESCRIZIONE_IMMAGINE);

  // Perché la cartella di CERCA_FOTO e CAROSELLO, risolta dal main, sta fuori da quella personale; '' se ci sta.
  function cartellaFotoFuori(a) {
    const c = a && typeof a._cartella === 'string' ? a._cartella : '';
    if (!c) return '';
    const C = global.SN_CMD_CLASSIFY;
    return C && C.fuoriPerimetro ? C.fuoriPerimetro(c, a._perimetro) : 'non si sa dove legge';
  }

  // 'metti', 'alternative', 'carosello' o '': un'azione sulle immagini chiesta per lo sfondo della home (#3498).
  function modoSfondo(a) {
    if (!global.SN_SFONDO_HOME && typeof require === 'function') { try { require('./sfondoHome.js'); } catch (_) {} }
    return global.SN_SFONDO_HOME ? global.SN_SFONDO_HOME.modo(a) : (a && a.sfondo ? 'metti' : '');
  }

  // L'id di un'immagine che Filo ha mostrato (i: dal web, g: creata, f: dal computer); un allegato dell'utente è un numero.
  const eIdImmagine = (v) => /^[igf]\d+$/i.test(String(v ?? '').trim());

  // TRADUCI_PAGINA: le regole stanno in src/shared/traduzioneDellaPagina.js, lette anche dall'Aiuto della pagina.
  const traduzione = () => {
    if (!global.SN_TRADUZIONE_PAGINA && typeof require === 'function') require('./traduzioneDellaPagina.js');
    return global.SN_TRADUZIONE_PAGINA;
  };
  function alOriginale(action) {
    return traduzione().alOriginale(action && action.originale);
  }

  // A quante persone va un invio (#2187): la regola sta in destinatari.js, letta anche dal motore delle pagine.
  if (!global.SN_DESTINATARI && typeof require === 'function') require('./destinatari.js');
  const destinatari = () => global.SN_DESTINATARI;

  // Gli esiti in cui la pagina è cambiata davvero: chiudono il turno da soli e contano come uso.
  function traduzioneFatta(stato) {
    const S = traduzione();
    return S.STATI[S.stato(stato)].cambiata;
  }

  global.SN_LIVELLI_COMUNI = {
    cit, breve, citBreve, elenco, alPercento, RISCHIO_INVENTATO, costoIndirizzo, questoComputer, restaSulComputer, indirizzoCheEsce,
    proxyDomain, targetList, targetCount, esito, piatto, indirizzoDi, ricercaImmaginiDi, descrizioneImmagineDi,
    cartellaFotoFuori, modoSfondo, eIdImmagine, alOriginale, traduzioneFatta, destinatari,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
