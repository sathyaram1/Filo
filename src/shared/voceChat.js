// Il tasto microfono delle chat di Filo: si preme, si parla, e la richiesta parte da sola (o resta da correggere).
// Non trascrive e non invia da sé: l'ascolto è di SN_ASCOLTO, l'invio della chat che lo collega. Solo gesti veri.
// Regole: patterns/voce-dettatura-e-vettori-passano-dal-router-come-le-chat.md; prova: tests/voce-chat.spec.mjs.

(function (global) {
  'use strict';
  // Caricato sia dalla pagina sia dal preload: la seconda volta non deve dimenticare le chat collegate.
  if (global.SN_VOCE_CHAT) return;

  const TASTO = 'Ctrl+Shift+Spazio';
  // Chi in otto secondi non ha detto niente non parlerà. La pausa che chiude e l'attimo per annullare
  // sono dell'utente (settings.dictation, limiti in SN_CONST.dictationTimes).
  const MUTO_MS = 8000;

  const controlli = new Set();
  let invioDaSolo = true;
  let tempi = { silenceSec: 2, cancelSec: 2.5 };
  let ascoltaImpostazioni = false;

  function t(k, ...a) {
    const I = global.SN_I18N;
    return I ? I.t(k, ...a) : k;
  }
  function etichettaTasto() {
    const T = global.SN_TASTI;
    return T ? T.etichetta(TASTO) : TASTO;
  }
  function conTasto(nome, tasto) {
    const T = global.SN_TASTI;
    return T ? T.frase(nome, tasto) : `${nome} (${tasto})`;
  }

  function leggiInvio(settings) {
    if (settings && typeof settings === 'object') {
      invioDaSolo = !(settings.dictation && settings.dictation.autoSend === false);
      const C = global.SN_CONST;
      if (C && C.dictationTimes) tempi = C.dictationTimes(settings.dictation);
    }
    return invioDaSolo;
  }
  async function impostazioneFresca() {
    try {
      const r = await chrome.runtime.sendMessage({ type: global.SN_MSG.MSG.GET_SETTINGS });
      return leggiInvio(r && r.settings);
    } catch (_) { return invioDaSolo; }
  }
  function seguiImpostazioni() {
    if (ascoltaImpostazioni) return;
    ascoltaImpostazioni = true;
    try {
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg && msg.type === global.SN_MSG.MSG.SETTINGS_UPDATED) leggiInvio(msg.settings);
      });
    } catch (_) {}
    impostazioneFresca();
  }
  async function salvaInvio(si) {
    invioDaSolo = si;
    try {
      await chrome.runtime.sendMessage({ type: global.SN_MSG.MSG.UPDATE_SETTINGS, settings: { dictation: { autoSend: si } } });
    } catch (_) {}
  }

  function svg(inner) {
    return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" `
      + `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }
  const X = '<path d="M7 7l10 10"/><path d="M17 7L7 17"/>';

  function perCampo(el) {
    for (const c of controlli) {
      if (!c.campo.isConnected) { controlli.delete(c); continue; }
      if (c.campo === el) return c;
    }
    return null;
  }

  function caretInFondo(campo) {
    try {
      campo.focus();
      const n = campo.value.length;
      campo.setSelectionRange(n, n);
    } catch (_) {}
  }

  // `campo`: la casella; `invia()`: quello che fa la chat col tasto d'invio; `contenitore`/`prima`: dove va il tasto;
  // `occupato()`: la chat sta ancora rispondendo (l'invio aspetta); `ambito`: dove vale la scorciatoia (di serie la casella);
  // `suStato(stato)`: chi mostra il microfono anche altrove (l'icona Aiuto della barra laterale).
  function collega({ campo, invia, contenitore, prima = null, occupato = null, ambito = null, suStato = null } = {}) {
    if (!campo || !contenitore || typeof invia !== 'function') return null;
    const gia = perCampo(campo);
    if (gia) return gia.api;
    seguiImpostazioni();

    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sn-voce-btn';
    b.innerHTML = `<span class="sn-voce-mic">${global.SN_ICONS.mic(18)}</span><span class="sn-voce-x">${svg(X)}</span>`
      + '<svg class="sn-voce-anello" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" pathLength="100"/></svg>';
    contenitore.insertBefore(b, prima && prima.parentNode === contenitore ? prima : null);
    // Un sito che ospita la chat non accende il microfono di Filo con un clic fabbricato.
    try { global.SN_FILO_UI && global.SN_FILO_UI.soloGestiVeri(b); } catch (_) {}

    // Per i contatori (#1467), che contano una dettatura quando si sa che fine ha fatto il testo, cioè quando parte:
    // `perche` 'cambiata' se la persona l'ha toccato mentre si parlava; `inviata` se l'ha mandato mentre si parlava;
    // `inAttesa` la sessione che aspetta l'attimo per annullare; `dettate` quelle rimaste nella casella da mandare.
    const c = {
      campo, bottone: b, stato: 'pronto', giro: 0, sessione: null, toccato: false, preso: false, lasciato: '',
      daSolo: true, timer: 0, atteso: '', dal: 0, attesaMs: 0, perche: '', inviata: false, inAttesa: null, dettate: [],
    };
    const contaFine = (esito, invio) => { try { global.SN_ASCOLTO.contaSessione(esito, invio); } catch (_) {} };
    // Se la chat se ne va adesso: il testo lasciato nella casella è «tenuta», quello che si stava dicendo o che aspettava
    // l'invio da solo è «annullata», come in `scollega`.
    const segnaLasciata = (esito, invio = 'tenuta') => { try { global.SN_ASCOLTO.segnaSessione(esito, invio); } catch (_) {} };
    function esitoDellAttesa(invio) {
      const e = c.inAttesa;
      c.inAttesa = null;
      if (e) contaFine(e, invio);
    }
    // Il testo dettato resta nella casella: si conta quando parte (corretto o no), si cancella, o la chat se ne va.
    function lasciaInCasella(esito, cambiata) {
      c.dettate.push({ esito, cambiata });
      segnaLasciata(esito);
    }
    function chiudiDettate(invio) {
      const l = c.dettate;
      c.dettate = [];
      for (const d of l) contaFine(d.esito, typeof invio === 'function' ? invio(d) : invio);
    }
    // La casella svuotata senza che la persona l'abbia cancellata (quello passa da `suInput`): l'ha mandata la chat.
    function verificaInvio() {
      if (c.dettate.length && campo.isConnected && !campo.value.trim()) chiudiDettate((d) => (d.cambiata ? 'cambiata' : 'a_mano'));
    }
    function verificaPresto() {
      if (!c.dettate.length) return;
      setTimeout(verificaInvio, 0);
      setTimeout(verificaInvio, 300);
    }

    function imposta(stato) {
      c.stato = stato;
      b.dataset.stato = stato;
      // Mentre trascrive gira l'arco: il microfono che pulsa vuol dire solo che sta ascoltando.
      if (stato === 'ascolta' || b.hasAttribute('data-in-corso')) global.SN_MOTO.inCorso(b, stato === 'ascolta');
      delete b.dataset.occupato;
      const nome = {
        pronto: t('voce_parla'), avvio: t('voce_parla'), ascolta: t('voce_ferma'),
        trascrive: t('voce_trascrivo'), attesa: t('voce_annulla_invio'),
      }[stato];
      const tasto = stato === 'attesa' ? 'Esc' : stato === 'trascrive' ? '' : TASTO;
      b.title = tasto ? conTasto(nome, tasto) : nome;
      b.setAttribute('aria-label', nome);
      b.setAttribute('aria-pressed', stato === 'ascolta' ? 'true' : 'false');
      if (stato !== 'ascolta') b.style.removeProperty('--sn-voce-livello');
      if (typeof suStato === 'function') { try { suStato(stato); } catch (e) { console.error('[Filo voce]', e); } }
    }
    imposta('pronto');

    // La voce entra dove sta il cursore, staccata da quello che c'è intorno.
    function inserisci(testo) {
      if (!campo.isConnected) return;
      presaInMano();
      const v = campo.value;
      let da = campo.selectionStart;
      let a = campo.selectionEnd;
      if (typeof da !== 'number' || typeof a !== 'number') { da = v.length; a = v.length; }
      const prima = v.slice(0, da);
      const dopo = v.slice(a);
      const pezzo = (prima && !/\s$/.test(prima) ? ' ' : '') + testo + (dopo && !/^\s/.test(dopo) ? ' ' : '');
      campo.setRangeText(pezzo, da, a, 'end');
      // La chat ricalcola altezza e colori come per un tasto premuto; questo evento non è un tocco dell'utente.
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      c.lasciato = campo.value;
    }

    // La casella cambiata né dal microfono né dalla tastiera: la chat l'ha inviata, con qualunque gesto (Invio,
    // clic sul tasto d'invio, altro). L'utente ha preso in mano la richiesta: quello che arriva ancora resta lì.
    function presaInMano() {
      if (!c.sessione || c.preso || campo.value === c.lasciato) return false;
      c.preso = true;
      tieni(true);
      verificaInvio();
      return true;
    }

    async function ascolta() {
      const Ascolto = global.SN_ASCOLTO;
      if (!Ascolto) return;
      const giro = ++c.giro;
      imposta('avvio');
      c.toccato = false;
      c.preso = false;
      c.perche = '';
      c.inviata = false;
      if (document.activeElement !== campo) caretInFondo(campo);
      c.lasciato = campo.value;
      c.daSolo = await impostazioneFresca();
      if (giro !== c.giro) return;
      const sessione = await Ascolto.avvia({
        fineDaSola: { silenceMs: tempi.silenceSec * 1000, waitMs: MUTO_MS },
        invioSeLasciata: 'annullata',
        suLivello: (v) => {
          if (giro !== c.giro) return;
          // La chat è sparita (l'Aiuto chiuso, il modulo tolto): il microfono non resta acceso per nessuno.
          if (!campo.isConnected) { if (c.sessione) c.sessione.ferma('annulla'); return; }
          if (presaInMano()) return;
          b.style.setProperty('--sn-voce-livello', Number(v || 0).toFixed(2));
        },
        suFrase: (testo) => { if (giro === c.giro) inserisci(testo); },
        ripulisci: () => ({
          campo: { tipo: 'chat', multiriga: true },
          prima: campo.isConnected ? campo.value.slice(0, typeof campo.selectionStart === 'number' ? campo.selectionStart : campo.value.length) : '',
        }),
        suStato: (st) => { if (giro === c.giro && st === 'trascrive' && c.stato === 'ascolta') imposta('trascrive'); },
        suFine: (esito) => finito(giro, esito),
      });
      if (giro !== c.giro) { if (sessione) sessione.ferma('altro'); return; }
      if (!sessione) { imposta('pronto'); return; }
      c.sessione = sessione;
      if (c.stato === 'avvio') imposta('ascolta');
    }

    function finito(giro, esito) {
      // Una sessione lasciata da un giro dopo (chat sparita, tasto ripremuto): quello che aveva detto non parte.
      if (giro !== c.giro) { contaFine(esito, esito.frasi > 0 ? 'annullata' : 'nessuno'); return; }
      // Cambiata né dal microfono né dalla tastiera: vuota, l'ha mandata la chat; altrimenti è stata corretta.
      if (c.sessione && campo.isConnected && campo.value !== c.lasciato) {
        c.toccato = true;
        if (!campo.value.trim()) c.inviata = true;
        else if (!c.perche) c.perche = 'cambiata';
      }
      c.sessione = null;
      // Un ascolto interrotto da Filo ('tempo', 'altro') può aver colto mezzo discorso: il testo resta nella casella.
      const parte = esito.frasi > 0 && !esito.errore && ['utente', 'finito'].includes(esito.motivo)
        && c.daSolo && !c.toccato && campo.isConnected && campo.value.trim();
      if (parte) { c.inAttesa = esito; segnaLasciata(esito, 'annullata'); attendi(); return; }
      imposta('pronto');
      if (!(esito.frasi > 0)) contaFine(esito, 'nessuno');
      else if (c.inviata) contaFine(esito, c.perche === 'cambiata' ? 'cambiata' : 'a_mano');
      else if (campo.isConnected && campo.value.trim()) lasciaInCasella(esito, c.perche === 'cambiata');
      else contaFine(esito, 'annullata');
      if (esito.frasi > 0 && campo.isConnected) caretInFondo(campo);
    }

    function attendi() {
      c.attesaMs = tempi.cancelSec * 1000;
      b.style.setProperty('--sn-voce-attesa', `${c.attesaMs}ms`);
      imposta('attesa');
      caretInFondo(campo);
      c.atteso = campo.value;
      c.dal = Date.now();
      c.timer = setInterval(controlla, 100);
    }
    // Ogni decimo di secondo: se la casella è cambiata (inviata a mano, corretta) l'attesa finisce senza inviare.
    function controlla() {
      if (c.stato !== 'attesa') { smetti(); return; }
      if (!campo.isConnected || campo.value !== c.atteso || !campo.value.trim()) {
        smetti();
        imposta('pronto');
        // Sparita la chat, il testo è perso; vuota senza che la persona l'abbia cancellata, l'ha inviata lei (il tasto
        // d'invio col mouse); cambiata, aspetta l'invio.
        if (!campo.isConnected) esitoDellAttesa('annullata');
        else if (!campo.value.trim()) esitoDellAttesa('a_mano');
        else if (c.inAttesa) { lasciaInCasella(c.inAttesa, true); c.inAttesa = null; }
        return;
      }
      if (Date.now() - c.dal < c.attesaMs) return;
      if (typeof occupato === 'function' && occupato()) { b.dataset.occupato = '1'; return; }
      smetti();
      imposta('pronto');
      esitoDellAttesa('da_sola');
      // Quello che era rimasto nella casella da prima parte insieme.
      chiudiDettate((d) => (d.cambiata ? 'cambiata' : 'da_sola'));
      try { invia(); } catch (e) { console.error('[Filo voce]', e); }
    }
    function smetti() {
      if (c.timer) clearInterval(c.timer);
      c.timer = 0;
    }
    // L'invio da solo fermato (Esc, il microfono, una correzione): il testo resta nella casella e si conta quando parte.
    function annullaInvio(cambiata = false) {
      smetti();
      imposta('pronto');
      const e = c.inAttesa;
      c.inAttesa = null;
      if (e) lasciaInCasella(e, cambiata);
      caretInFondo(campo);
    }

    function premi() {
      if (c.stato === 'pronto') { ascolta(); return; }
      // Ripremuto mentre il microfono si accende: non parte (ascolta() vede il giro cambiato e chiude la sessione).
      if (c.stato === 'avvio') { c.giro++; imposta('pronto'); return; }
      if (c.stato === 'ascolta' && c.sessione) { c.sessione.ferma('utente'); return; }
      if (c.stato === 'attesa') annullaInvio();
    }
    // Un Esc o un Invio finché la sessione non ha consegnato tutto (anche mentre trascrive l'ultima frase):
    // quello che arriva ancora resta nella casella e non parte da solo.
    // `inviata`: l'ha mandata la chat (Invio, o la casella svuotata da lei).
    function tieni(inviata = false) {
      if (!c.sessione) return false;
      c.toccato = true;
      if (inviata) c.inviata = true;
      c.sessione.ferma('utente');
      return true;
    }
    // Esc tiene quello che è stato detto e non invia.
    function esc() {
      if (tieni()) return true;
      if (c.stato === 'attesa') { annullaInvio(); return true; }
      return false;
    }

    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => {
      if (!e.isTrusted) return;
      // Il clic è del microfono: il riquadro che lo contiene (un modulo dell'Editor) non lo prende per sé.
      e.preventDefault();
      e.stopPropagation();
      premi();
    });
    const suInput = (e) => {
      if (!e.isTrusted) return;
      c.toccato = true;
      if (c.sessione && !c.perche) c.perche = 'cambiata';
      c.lasciato = campo.value;
      // La persona che svuota la casella butta il dettato; che la cambia, lo corregge.
      if (c.dettate.length) {
        if (!campo.value.trim()) chiudiDettate('annullata');
        else for (const d of c.dettate) d.cambiata = true;
      }
      if (c.stato === 'attesa') {
        if (campo.value.trim()) annullaInvio(true);
        else { smetti(); imposta('pronto'); esitoDellAttesa('annullata'); }
      }
    };
    campo.addEventListener('input', suInput);
    const suClic = () => verificaPresto();
    document.addEventListener('click', suClic, true);
    const suTasto = (e) => {
      if (!e.isTrusted) return;
      // Invio a mano (la chat l'ha già preso): manda da sé quello che c'è, l'attesa finisce, e quello che si
      // stava ancora dicendo resta nella casella invece di partire dopo come un secondo messaggio.
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target === campo) {
        if (c.stato === 'attesa') { smetti(); imposta('pronto'); esitoDellAttesa('a_mano'); }
        tieni(true);
        verificaPresto();
        return;
      }
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') {
        if (esc()) { e.preventDefault(); e.stopPropagation(); }
        return;
      }
      if (!global.SN_TASTI || !global.SN_TASTI.combacia(e, TASTO)) return;
      // Nella pagina intera vale solo se il fuoco non sta scrivendo in un'altra casella.
      const dove = e.target;
      if (dove !== campo && dove && dove.nodeType === 1
        && (dove.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(dove.tagName))) return;
      e.preventDefault();
      e.stopPropagation();
      premi();
    };
    const doveTasti = ambito || campo;
    doveTasti.addEventListener('keydown', suTasto);

    // La chat sparisce dalla vista senza andarsene (l'Aiuto chiuso mentre Filo risponde): il microfono non resta acceso.
    function ferma() {
      c.giro++;
      smetti();
      // Il testo resta nella casella della chat nascosta: si conta quando parte, o quando la chat se ne va.
      const e = c.inAttesa;
      c.inAttesa = null;
      if (e) lasciaInCasella(e, false);
      if (c.sessione) { c.sessione.ferma('annulla'); c.sessione = null; }
      if (c.stato !== 'pronto') imposta('pronto');
    }

    function scollega() {
      c.giro++;
      smetti();
      esitoDellAttesa('annullata');
      chiudiDettate('tenuta');
      if (c.sessione) { c.sessione.ferma('annulla'); c.sessione = null; }
      campo.removeEventListener('input', suInput);
      document.removeEventListener('click', suClic, true);
      doveTasti.removeEventListener('keydown', suTasto);
      b.remove();
      controlli.delete(c);
    }

    c.premi = premi;
    c.api = { bottone: b, premi, ferma, scollega, stato: () => c.stato };
    controlli.add(c);
    return c.api;
  }

  // Il tasto destro sul microfono (pagine di Filo, letto da src/content/content.js): parla, e come finire.
  function vociMenu(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!el) return [];
    let c = null;
    for (const x of controlli) if (x.bottone.isConnected && x.bottone.contains(el)) c = x;
    if (!c) return [];
    const segno = (si) => (si ? '✓ ' : '   ');
    const voce = c.stato === 'ascolta' ? t('voce_ferma') : c.stato === 'attesa' ? t('voce_annulla_invio') : t('voce_parla');
    return [
      { type: 'item', label: voce, shortcut: c.stato === 'attesa' ? 'Esc' : etichettaTasto(), onClick: () => c.premi() },
      { type: 'item', label: segno(invioDaSolo) + t('voce_invia_da_solo'), onClick: () => salvaInvio(true) },
      { type: 'item', label: segno(!invioDaSolo) + t('voce_lascia_testo'), onClick: () => salvaInvio(false) },
    ];
  }
  global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
  if (!global.SN_VOCI_PAGINA.includes(vociMenu)) global.SN_VOCI_PAGINA.push(vociMenu);

  global.SN_VOCE_CHAT = {
    collega,
    gestisce: (el) => Boolean(el && perCampo(el)),
    premi: (el) => { const c = perCampo(el); if (c) c.premi(); },
    etichettaTasto,
    TASTO,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
