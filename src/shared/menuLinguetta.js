// Le voci del tasto destro sulla linguetta di una scheda (#2086, #2087): logica pura, la shell la chiama a ogni
// apertura del menu. I nomi dei permessi li dà SN_NOMI_PERMESSI. Ordine e condizioni: tests/unit/menuLinguetta.test.mjs.

(function (global) {
  'use strict';

  const N = global.SN_NOMI_PERMESSI || (typeof require === 'function' ? require('./nomiPermessi.js') : null);
  const { PARTI, esito } = N;

  // «Microfono: consentito». Una parte che Filo non conosce non ha riga: non saprebbe dirne il nome. La scelta di un
  // riquadro di un altro sito nella pagina (`riquadro`, `sito`) lo nomina, e la sua azione porta l'origine dopo uno spazio.
  function rigaPermesso(scelta) {
    const p = scelta && PARTI[N.base(scelta.parte)];
    if (!p) return null;
    const riquadro = typeof scelta.riquadro === 'string' && scelta.riquadro && !/\s/.test(scelta.riquadro) ? scelta.riquadro : '';
    return {
      label: `${riquadro && scelta.sito ? `${scelta.sito} · ` : ''}${N.etichetta(scelta)}`,
      icon: p.icona,
      hint: 'Togli',
      action: `tab-permesso-togli:${scelta.parte}${riquadro ? ` ${riquadro}` : ''}`,
    };
  }

  const ORDINE_PARTI = Object.keys(PARTI);

  // Blocca/Sblocca, Duplica, Muta | paese | cookie, Resta connesso, permessi, eccezioni del sito | Chiudi (decisione
  // dell'owner, #2087; le eccezioni #1276, `eccezioni`: lo stato del sito della scheda che dice il main).
  // `proxy`: lo stato del fornitore di rete; `permessi`: le scelte ricordate per il sito della scheda. Ogni azione
  // nomina il suo verbo dell'elenco unico (#2555.2): da lì icona e tasto, come nel resto del tasto destro; `icon` solo
  // per uno stato (Sblocca, l'audio già muto).
  const SCHEDA = 'la scheda';
  const SITO = 'il sito';
  // `chat`: l'app di messaggi della scheda come la vede il main (#2984), o null; c'è, la voce Osserva ha le sue scelte.
  // `famiglia`: il gruppo di colore di una pagina di Filo o di un file (aspettoSchede.js), che si cambia in Preferenze.
  function voci(t, { proxy = null, permessi = [], eccezioni = null, chat = null, famiglia = '' } = {}) {
    const tab = t || {};
    const gruppi = [];
    const conChat = chat ? { subAction: 'tab-osserva-chat' } : {};
    // Il lettore audio (#3492) si comanda da ogni pagina, senza tornare alla sua.
    if (tab.ascolto) {
      gruppi.push([
        tab.ascolto.suona ? { label: 'Pausa', verbo: 'pause', oggetto: 'l\'audio', action: 'tab-ascolto-alterna' }
          : { label: 'Riprendi', icon: 'play', action: 'tab-ascolto-alterna' },
        { label: '3 secondi indietro', icon: 'undo', action: 'tab-ascolto-indietro3' },
        ...(tab.ascolto.prossimo ? [{ label: 'Avanti', icon: 'forward', action: 'tab-ascolto-avanti' }] : []),
      ]);
    }
    gruppi.push([
      tab.bloccata
        ? { label: 'Sblocca', verbo: 'lock', icon: 'lockOpen', oggetto: SCHEDA, action: 'tab-sblocca' }
        : { label: 'Blocca', verbo: 'lock', oggetto: SCHEDA, action: 'tab-blocca' },
      { label: 'Duplica', verbo: 'duplicate', oggetto: SCHEDA, action: 'tab-duplicate' },
      tab.muted
        ? { label: 'Riattiva audio', verbo: 'mute', icon: 'volumeMute', oggetto: SCHEDA, action: 'tab-mute' }
        : { label: 'Muta', verbo: 'mute', oggetto: SCHEDA, action: 'tab-mute' },
      // #2876 — Filo fa da solo quello che arriva nella scheda; solo sulle pagine web fuori dall'incognito.
      ...(tab.osservata
        ? [{ label: 'Smetti di osservare', verbo: 'observe', icon: 'eyeOff', oggetto: SCHEDA, action: 'tab-osserva', ...conChat }]
        : tab.osservabile ? [{ label: 'Osserva questa scheda', verbo: 'observe', oggetto: SCHEDA, action: 'tab-osserva', ...conChat }] : []),
      ...(famiglia ? [{ label: 'Cambia colore', icon: 'brush', action: `tab-colore:${famiglia}` }] : []),
    ]);
    // Un file del computer, nel lettore o in una scheda sua (#3493); la pagina e il disegno si leggono anche come codice.
    const url = String(tab.url || '');
    const nelLettore = /^filo:\/\/(?:editor\/codice|documento\/documento|foglio\/foglio|foto\/foto|contenuto\/contenuto)\.html\?(?:.*&)?(?:f|id)=/i.test(url);
    if (nelLettore || /^file:/i.test(url)) {
      gruppi.push([
        ...(/^file:[^?#]*\.(?:html?|xhtml|svg)(?:[?#]|$)/i.test(url) ? [{ label: 'Vedi il codice', verbo: 'show', action: 'tab-file-codice' }] : []),
        { label: 'Mostra nella cartella', verbo: 'folder', action: 'tab-file-cartella' },
        { label: 'Copia il percorso', verbo: 'copy', oggetto: 'il percorso', action: 'tab-file-percorso' },
      ]);
    }
    // Le voci del paese solo con un fornitore configurato: una voce che non può funzionare non compare.
    const paese = [];
    if (proxy && proxy.configured && !nelLettore) {
      if (tab.proxy) {
        paese.push({ label: 'Cambia paese', verbo: 'country', action: 'tab-proxy-pick' });
        paese.push({ label: 'Torna in Italia', verbo: 'back', action: 'tab-proxy-clear' });
      } else {
        paese.push({ label: 'Apri da un altro paese', verbo: 'country', action: 'tab-proxy-default', subAction: 'tab-proxy-pick' });
      }
    }
    gruppi.push(paese);
    // #754 — cosa ha fatto Filo col banner dei cookie di questo sito, e la strada per rivederlo.
    const sito = [];
    const ck = tab.cookies;
    if (ck && ck.shown) {
      sito.push({ label: 'Rifiuta i cookie in automatico qui', verbo: 'cookie', action: 'tab-cookies-auto' });
    } else if (ck && (ck.rejected || ck.hidden)) {
      if (ck.rejected) sito.push({ label: 'Cookie non necessari rifiutati', icon: 'cookie', disabled: true, info: true });
      if (ck.hidden) sito.push({ label: 'Banner dei cookie nascosto', icon: 'cookie', disabled: true, info: true });
      sito.push({ label: 'Mostra il banner dei cookie', verbo: 'show', action: 'tab-cookies-show' });
    }
    // #759 — con la privacy massima l'accesso al sito si perde alla chiusura, se Filo non lo tiene.
    if (tab.connesso) {
      sito.push(tab.connesso.fidato
        ? { label: 'Non tenere l\'accesso', verbo: 'stayLogged', oggetto: SITO, action: 'tab-connesso-no' }
        : { label: 'Tieni l\'accesso qui', verbo: 'stayLogged', action: 'tab-connesso-si' });
    }
    // #756.1 — con la privacy massima Filo dimentica il sito un po' dopo che lo lasci: qui subito.
    if (tab.dimentica) sito.push({ label: 'Dimentica questo sito adesso', verbo: 'delete', oggetto: SITO, action: 'tab-dimentica-sito' });
    if (eccezioni && eccezioni.web) {
      sito.push(eccezioni.pubblicita
        ? { label: 'Blocca la pubblicità qui', verbo: 'ads', oggetto: SITO, action: 'tab-pubblicita-no' }
        : { label: 'Consenti la pubblicità qui', verbo: 'ads', oggetto: SITO, action: 'tab-pubblicita-si' });
      if (eccezioni.bloccabile && !eccezioni.bloccato) sito.push({ label: 'Blocca questo sito', verbo: 'blockSite', oggetto: SITO, action: 'tab-blocca-sito' });
    }
    const scelte = (Array.isArray(permessi) ? permessi : [])
      .filter((s) => s && typeof s.parte === 'string')
      .sort((a, b) => ORDINE_PARTI.indexOf(N.base(a.parte)) - ORDINE_PARTI.indexOf(N.base(b.parte)));
    for (const s of scelte) {
      const r = rigaPermesso(s);
      if (r) sito.push(r);
    }
    gruppi.push(sito);
    gruppi.push([tab.bloccata
      ? { label: 'Sblocca e chiudi', verbo: 'close', oggetto: SCHEDA, action: 'tab-close-sblocca' }
      : { label: 'Chiudi', verbo: 'close', oggetto: SCHEDA, action: 'tab-close' }]);
    const out = [];
    for (const g of gruppi) {
      if (!g.length) continue;
      if (out.length) out.push({ type: 'separator' });
      out.push(...g);
    }
    return out;
  }

  // #2984 — il secondo livello di Osserva in un'app di messaggi: quali chat. `info` dal main: { aperta, chat: [nomi],
  // scelta: { tutte, chat } | null (non osservata), descrizione }. Le chat si aggiungono e tolgono una per volta.
  const NOME_VOCE = 60;
  const corto = (n) => { const s = String(n || '').replace(/\s+/g, ' ').trim(); return s.length > NOME_VOCE ? `${s.slice(0, NOME_VOCE - 1)}…` : s; };
  function vociChat(info) {
    if (!global.SN_OSSERVA_CHAT && typeof require === 'function') require('./osservaChat.js');
    const stessa = (a, b) => global.SN_OSSERVA_CHAT.norma(a) === global.SN_OSSERVA_CHAT.norma(b);
    if (!info) return [];
    const s = info.scelta;
    const out = [];
    if (s && info.descrizione) out.push({ label: `Osservo ${info.descrizione}`, info: true, disabled: true });
    const soloAperta = !!s && !s.tutte && s.chat.length === 1 && stessa(s.chat[0], info.aperta);
    if (info.aperta && !soloAperta) out.push({ label: 'Solo questa chat', action: 'tab-osserva-chat:aperta' });
    if (!s || !s.tutte) out.push({ label: 'Tutte le chat', action: 'tab-osserva-chat:tutte' });
    if (s && s.tutte) return out;
    for (const nome of Array.isArray(info.chat) ? info.chat : []) {
      if (!nome || (!s && stessa(nome, info.aperta))) continue;
      const dentro = !!s && s.chat.some((c) => stessa(c, nome));
      out.push(dentro
        ? { label: `Togli «${corto(nome)}»`, action: `tab-osserva-chat:-${nome}` }
        : { label: `${s ? 'Aggiungi' : 'Osserva'} «${corto(nome)}»`, action: `tab-osserva-chat:+${nome}` });
    }
    return out;
  }

  global.SN_MENU_LINGUETTA = Object.freeze({ PARTI, esito, rigaPermesso, voci, vociChat });
})(typeof globalThis !== 'undefined' ? globalThis : this);
