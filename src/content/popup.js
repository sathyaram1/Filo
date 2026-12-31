// Popup risposta AI: streaming, posa, trascinamento, conversazione.
// Più popup insieme: aprirne uno nuovo non chiude i precedenti.

(function (global) {
  'use strict';

  const { MSG, PORTS } = global.SN_MSG;
  const { PROMPTS, ACTIONS, spiegazioneDaMostrare } = global.SN_CONST;
  const I18n = global.SN_I18N;

  // Stack di popup aperti. L'ultimo è il topmost.
  const popups = [];

  // Un errore dell'AI detto all'utente, dalla risposta dell'IPC (`error`) o
  // dello stream (`message`). La regola sta in SN_CHAT_ERRORS, una volta sola:
  // ricomporla qui faceva arrivare la riga grezza del servizio (#663).
  function frasePerLUtente(res) {
    const generico = I18n.t('err_provider_failed');
    const CE = global.SN_CHAT_ERRORS;
    if (!CE) return (res && (res.error || res.message)) || generico;
    const r = { ...(res || {}) };
    if (!r.error && r.message) r.error = r.message;
    return CE.sentence(CE.fromResponse(r, generico));
  }

  // Il tasto che toglie l'ostacolo, sotto la frase che lo nomina. Su una pagina
  // web «riscattalo nella pagina Crediti» è un'indicazione senza strada: da lì
  // l'utente a quella pagina non sa arrivare (#663). `dopo`: chi lo ospita si chiude (il menu, l'avviso).
  function paginaDelRimedio(res) {
    const CE = global.SN_CHAT_ERRORS;
    return CE && CE.rimedioPagina ? CE.rimedioPagina(res) : null;
  }
  function apriRimedio(pagina) {
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.OPEN_URL, url: pagina.url })).catch(() => {}); } catch (_) {}
  }
  // Un audio col divieto (#3492) su una pagina di Filo si libera qui, e la richiesta riparte: `qui` dice che non si va
  // altrove. Un sito non può toglierlo, e porta al lettore.
  function tastoDelRimedio(pagina, riprova = null) {
    if (!pagina.audio || location.protocol !== 'filo:') return { label: pagina.label, title: pagina.title || '', fa: () => apriRimedio(pagina) };
    return {
      qui: true, label: 'Togli e continua', title: 'Togli «Non mandare ai modelli» da questo audio',
      fa: async () => {
        const r = await chrome.runtime.sendMessage({ type: MSG.LETTORE_AUDIO_SALVA, id: pagina.audio, cambi: { nonMandare: false } }).catch(() => null);
        if (r && r.ok === false) apriRimedio(pagina);
        else if (typeof riprova === 'function') riprova();
      },
    };
  }
  function mostraRimedio(host, res, { dopo = null, riprova = null } = {}) {
    const pagina = paginaDelRimedio(res);
    if (!host || !pagina) return null;
    const tasto = tastoDelRimedio(pagina, riprova);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sn-msg-rimedio';
    btn.textContent = tasto.label;
    if (tasto.title) btn.title = tasto.title;
    btn.addEventListener('click', (e) => {
      // Il tasto sta nel documento del sito: un clic finto della pagina non apre schede.
      const vero = global.SN_FILO_UI?.veroONostro ? global.SN_FILO_UI.veroONostro(e) : e.isTrusted;
      if (!vero) return;
      e.stopPropagation();
      tasto.fa();
      if (typeof dopo === 'function' && !(tasto.qui && riprova)) dopo();
    });
    host.appendChild(btn);
    return btn;
  }

  // Un errore dell'AI mostrato in un riquadro: la frase e, sotto, la strada per togliere l'ostacolo. Viaggiano
  // insieme da qui perché ogni superficie che scriveva solo la frase lasciava l'utente senza strada (#663).
  // `riprova`: chi l'ha chiesta la rifà da qui (#3444). `interrotta` e `da`: una trascrizione ferma a metà (#1815).
  function scriviErrore(host, res, opts) {
    if (!host) return null;
    conta({ misura: 'errore-modello', code: String((res && (res.code || res.errorCode)) || ''), status: Number(res && res.status) || 0 });
    host.textContent = [opts && opts.interrotta, frasePerLUtente(res)].filter(Boolean).join(' ');
    const rimedio = mostraRimedio(host, res, opts);
    tastoRiprova(host, opts && opts.riprova, opts && opts.da);
    return rimedio;
  }
  function tastoRiprova(host, riprova, da = '') {
    if (!host || typeof riprova !== 'function') return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sn-msg-riprova';
    btn.textContent = da ? I18n.t('popup_transcribe_resume') : I18n ? I18n.t('msg_riprova') : 'Riprova';
    btn.title = da ? I18n.t('popup_transcribe_resume_hint', da) : I18n ? I18n.t('msg_riprova_hint') : '';
    btn.addEventListener('click', (e) => {
      // Riprovare spende: un clic finto del sito non la rifà.
      const vero = global.SN_FILO_UI?.veroONostro ? global.SN_FILO_UI.veroONostro(e) : e.isTrusted;
      if (!vero) return;
      e.stopPropagation();
      riprova();
    });
    host.appendChild(btn);
  }

  // z-index iniziale e step per stacking deterministico
  const Z_BASE = 2147483600;
  const Z_STEP = 1;

  // ----------------------------------------------------------------
  // Calcolatrice locale e marker [[calc: ...]]: logica pura, sta in
  // src/shared/calcMarkers.js (regole di formato in tests/unit/).
  // ----------------------------------------------------------------
  const Calc = global.SN_CALC;
  const resolveCalcMarkers = (text, opts) => (Calc ? Calc.resolveCalcMarkers(text, opts) : (text || ''));

  // Il risultato va in innerHTML e il testo del modello non è fidato: senza
  // SN_MARKDOWN (#418) si mostra come testo, mai come HTML (#853).
  const ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function renderMarkdown(text) {
    const Md = global.SN_MARKDOWN;
    if (Md) return Md.render(text);
    return String(text == null ? '' : text).replace(/[&<>"']/g, (c) => ESCAPE[c]).replace(/\n/g, '<br>');
  }

  // I collegamenti che un modello scrive qui (popup, «Spiega», assistente di pagina: classe filo-md-link) li apre il
  // main dopo la porta delle uscite (#810), per ogni gesto: un window.open da qui sembrerebbe della pagina e non passa.
  function paroleAccanto(el) {
    if (el.closest && el.closest('.sn-sidebar')) {
      try { return global.SN_SIDEBAR?.paroleUtente?.() || []; } catch (_) { return []; }
    }
    const p = popups.find((x) => x.root && x.root.contains(el));
    // Il primo messaggio lo compone Filo dalla selezione: è testo della pagina, non parole dell'utente.
    return p ? p.conversation.slice(1).filter((m) => m && m.role === 'user').map((m) => String(m.content || '')) : [];
  }

  function avvisaFermata(el, frase) {
    if (el.closest && el.closest('.sn-sidebar') && global.SN_SIDEBAR?.notaFermata) {
      global.SN_SIDEBAR.notaFermata(frase);
      return;
    }
    showToast(frase.charAt(0).toUpperCase() + frase.slice(1), { duration: 6000 });
  }

  // Scritto da un modello (src/shared/filoMarkdown.js): nelle pagine di Filo, senza verdetto, chiede l'OK (#1505).
  const conVerdetto = (el) => (global.SN_MARKDOWN?.scrittoDaUnModello
    ? global.SN_MARKDOWN.scrittoDaUnModello(el)
    : !!(el && el.closest && el.closest('a.filo-md-link, [data-filo-verdetti]')));

  // Un OK che il main chiede si dà qui; `false` se l'utente dice di no.
  async function chiediOk(r) {
    const Ui = global.SN_CONFIRM_UI;
    return Ui ? Ui.confirm({ title: 'Filo chiede conferma', text: String(r.conferma), parti: r.parti }) : false;
  }

  async function apriCollegamento(a, { sfondo = false } = {}) {
    const url = a && a.getAttribute ? a.getAttribute('href') : '';
    if (!url) return;
    const msg = { type: MSG.APRI_COLLEGAMENTO_FILO, url, parole: paroleAccanto(a), sfondo, proposta: conVerdetto(a) };
    let r = null;
    try { r = await chrome.runtime.sendMessage(msg); } catch (_) {}
    // Un dato dell'utente in un link scritto sopra una pagina chiede l'OK, come se lo aprisse l'assistente (#868.6).
    if (r && r.conferma) {
      if (!(await chiediOk(r))) return;
      try { r = await chrome.runtime.sendMessage({ ...msg, confermato: true }); } catch (_) { r = null; }
    }
    if (r && r.frase && !r.avvisato) avvisaFermata(a, r.frase);
  }

  // Lo scaricamento di un collegamento scritto da un modello passa dalla stessa porta, e chiede lo stesso OK.
  async function scaricaCollegamento(a) {
    const url = a && a.getAttribute ? a.getAttribute('href') : '';
    if (!url) return null;
    const msg = { type: MSG.DOWNLOAD_LINK, url, diFilo: true, parole: paroleAccanto(a), proposta: conVerdetto(a) };
    let r = null;
    try { r = await chrome.runtime.sendMessage(msg); } catch (_) {}
    if (r && r.conferma) {
      if (!(await chiediOk(r))) return { ok: false, annullato: true };
      try { r = await chrome.runtime.sendMessage({ ...msg, confermato: true }); } catch (_) { r = null; }
    }
    if (r && r.frase) { if (!r.avvisato) avvisaFermata(a, r.frase); } else if (!r || r.ok === false) toastErrore('toast_file_save_failed');
    return r;
  }

  // Nelle pagine di Filo la chat ha la sua porta: lì il clic arriva in bolla, dopo quella, e chiede al main come sui
  // siti, col segno del modello (#1505). Nelle pagine web in cattura sulla finestra: un antenato che fermasse il clic
  // lascerebbe al collegamento l'apertura da sé, senza porta. Il tasto centrale ovunque: lasciato al browser apriva
  // senza il segno del modello, quindi senza l'OK che il clic chiede.
  const inPaginaDiFilo = location.protocol === 'filo:';
  const suCollegamento = (e) => {
    if (e.type === 'auxclick' && e.button !== 1) return;
    const t = global.SN_FILO_UI?.bersaglio ? global.SN_FILO_UI.bersaglio(e) : e.target;
    const a = t && t.closest && t.closest('a.filo-md-link');
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    // Sui siti un clic fabbricato sull'host di un riquadro chiuso arriva qui col bersaglio sotto le sue coordinate:
    // il collegamento lo apre solo il clic dell'utente (#1071).
    if (!inPaginaDiFilo && !global.SN_FILO_UI?.veroONostro?.(e)) return;
    apriCollegamento(a, { sfondo: e.type === 'auxclick' || e.ctrlKey || e.metaKey });
  };
  if (inPaginaDiFilo) {
    document.addEventListener('click', suCollegamento);
    document.addEventListener('auxclick', suCollegamento);
  } else {
    window.addEventListener('click', suCollegamento, true);
    window.addEventListener('auxclick', suCollegamento, true);
  }

  // In un sito i riquadri che portano parole dell'utente o dei modelli stanno in uno shadow root chiuso, chiusi ai gesti
  // finti: patterns/un-pezzo-di-filo-in-un-sito-ubbidisce-solo-all-utente.md. L'host non genera un box.
  // Lo strato chiuso e i suoi fogli (tutti quelli degli strati), coi soli caratteri generici sui siti, li fa SN_FILO_UI.
  let fogliRiquadro = null;
  function riquadro(contenuto) {
    riquadriAperti.add(contenuto);
    segnalaZone();
    if (inPaginaDiFilo) return contenuto;
    const UI = global.SN_FILO_UI;
    const stile = 'all:initial!important;display:contents!important;';
    let strato;
    if (UI?.stratoChiuso) strato = UI.stratoChiuso(stile, fogliRiquadro = fogliRiquadro || UI.fogliChiusi(UI.FOGLI_DEGLI_STRATI));
    else {
      const host = document.createElement('div');
      host.style.cssText = stile;
      strato = { host, radice: host.attachShadow({ mode: 'closed' }) };
    }
    const { host, radice } = strato;
    // Tasti, inserimenti, incolla e rilasci fatti qui dentro il sito non li vede: SN_FILO_UI.eventoNelRiquadro.
    UI?.soloGestiVeri(contenuto);
    radice.appendChild(contenuto);
    return host;
  }
  function togliRiquadro(contenuto) {
    const host = contenuto && contenuto.getRootNode && contenuto.getRootNode().host;
    try { (host || contenuto).remove(); } catch (_) {}
  }

  // Compensazione zoom (Ctrl +/-, pinch). Identica per popup e menu.
  function attachZoomCompensation(root) {
    const vv = window.visualViewport;
    const baselineDpr = window.devicePixelRatio || 1;
    const baselineVv = vv?.scale || 1;
    const apply = () => {
      const curDpr = window.devicePixelRatio || 1;
      const curVv = vv?.scale || 1;
      const zoomRatio = (curDpr / baselineDpr) * (curVv / baselineVv);
      const scale = 1 / zoomRatio;
      root.style.transform = scale === 1 ? '' : `scale(${scale})`;
      // Scala dal bordo ANCORATO alla selezione, non sempre dall'alto: un riquadro agganciato
      // col fondo si staccherebbe dal punto appena l'utente cambia zoom.
      const bottomAnchored = root.style.bottom && root.style.bottom !== 'auto';
      root.style.transformOrigin = bottomAnchored ? 'bottom left' : 'top left';
    };
    apply();
    const onResize = () => apply();
    window.addEventListener('resize', onResize);
    vv?.addEventListener('resize', onResize);
    vv?.addEventListener('scroll', onResize);
    let mql = null;
    try {
      mql = window.matchMedia(`(resolution: ${baselineDpr}dppx)`);
      mql.addEventListener?.('change', onResize);
    } catch (_) {}
    return () => {
      window.removeEventListener('resize', onResize);
      vv?.removeEventListener('resize', onResize);
      vv?.removeEventListener('scroll', onResize);
      try { mql?.removeEventListener?.('change', onResize); } catch (_) {}
    };
  }

  // ESC chiude solo il topmost. Listener globale registrato una volta.
  let escInstalled = false;
  function installEscOnce() {
    if (escInstalled) return;
    escInstalled = true;
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || popups.length === 0) return;
      const top = popups[popups.length - 1];
      // Le entry esterne (es. feedback) gestiscono la propria chiusura
      if (top.isExternal) return;
      closePopup(top);
      e.stopPropagation();
    }, true);
  }

  function attachDrag(root, handle, onDragStart, onDragEnd) {
    let dx = 0, dy = 0;
    let dragging = false;
    handle.addEventListener('mousedown', (e) => {
      if (e.target.closest('.sn-popup-close')) return;
      bringToFront(rootToPopup(root));
      const rect = root.getBoundingClientRect();
      dx = e.clientX - rect.left;
      dy = e.clientY - rect.top;
      dragging = true;
      handle.classList.add('sn-popup-dragging');
      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('mouseup', onUp, true);
      e.preventDefault();
    });
    function onMove(e) {
      if (!dragging) return;
      // Il riquadro si è MOSSO davvero (un clic sull'intestazione non conta): da qui la posa è
      // dell'utente, e chi rimisura si limita a tenerlo dentro lo schermo.
      try { onDragStart && onDragStart(); } catch (_) {}
      let left = e.clientX - dx;
      let top = e.clientY - dy;
      // L'ingombro si misura VISIBILE (`getBoundingClientRect`), non di layout: la compensazione
      // zoom mette una `scale()` e le due misure coincidono solo al 100% (#502).
      const r = root.getBoundingClientRect();
      const w = r.width, h = r.height;
      const vw = window.innerWidth, vh = window.innerHeight;
      // Stesso ORDINE del guardiano: il bordo di sopra vince su quello di sotto. Se il riquadro
      // è più alto della finestra a cedere dev'essere il fondo, o esce l'intestazione.
      if (left + w > vw) left = vw - w;
      if (top + h > vh) top = vh - h;
      if (left < 0) left = 0;
      if (top < 0) top = 0;
      const z = global.SN_PUNTI_FINESTRA.zoom(root);
      root.style.left = left / z + 'px';
      root.style.top = top / z + 'px';
    }
    function onUp() {
      dragging = false;
      handle.classList.remove('sn-popup-dragging');
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup', onUp, true);
      // Lasciato il riquadro, l'ultima parola è del guardiano: se è più alto della finestra il
      // limite del mouse può solo spostarlo, mentre lui sa anche stringergli il tetto.
      try { onDragEnd && onDragEnd(); } catch (_) {}
    }
  }

  function rootToPopup(root) {
    return popups.find((p) => p.root === root);
  }
  function bringToFront(popup) {
    if (!popup) return;
    const idx = popups.indexOf(popup);
    if (idx < 0) return;
    if (idx === popups.length - 1) return;
    popups.splice(idx, 1);
    popups.push(popup);
    popups.forEach((p, i) => { p.root.style.zIndex = String(Z_BASE + i * Z_STEP); });
  }

  // Registra un elemento esterno (la modale feedback) nello stack, così partecipa allo
  // z-ordering condiviso. La chiusura resta del chiamante.
  function registerStack(root) {
    if (!root) return null;
    const entry = { root, isExternal: true };
    popups.push(entry);
    root.style.zIndex = String(Z_BASE + (popups.length - 1) * Z_STEP);
    const onMd = () => bringToFront(entry);
    root.addEventListener('mousedown', onMd, true);
    return {
      bringToFront: () => bringToFront(entry),
      unregister: () => {
        const idx = popups.indexOf(entry);
        if (idx >= 0) popups.splice(idx, 1);
            try { root.removeEventListener('mousedown', onMd, true); } catch (_) {}
      },
    };
  }

  // Posa: il lato si sceglie subito e non cambia più, il bordo ancorato lo tiene il CSS.
  // Il racconto: patterns/un-riquadro-che-si-riempie-dopo-si-ancora-dal-lato.md.
  const POSE_MARGIN = 8;   // aria fra riquadro e bordi della finestra
  const POSE_GAP = 8;      // stacco fra riquadro e punto ancorato
  const POSE_MAX_H_FALLBACK = 480;
  const POSE_W_FALLBACK = 380;
  // Stati di compressione, definiti nel foglio di stile: il corpo perde il suo minimo e
  // scorre; poi va via anche la riga del costo.
  const POSE_TIGHT = 'sn-popup-tight';
  const POSE_BARE = 'sn-popup-bare';

  // Il tetto lo tiene il foglio di stile: lo leggiamo invece di ricopiarlo, così
  // se cambia lì la posa lo segue da sola.
  function styleMaxHeight(root) {
    let v = NaN;
    try { v = parseFloat(getComputedStyle(root).maxHeight); } catch (_) {}
    return Number.isFinite(v) && v > 0 ? v : POSE_MAX_H_FALLBACK;
  }

  // La larghezza naturale sta in una variabile del foglio di stile e non in `width`: quella
  // è già clampata dal max-width, e rileggerla terrebbe la misura di quando c'era meno posto.
  function styleWidth(root) {
    let v = NaN;
    try { v = parseFloat(getComputedStyle(root).getPropertyValue('--sn-popup-w')); } catch (_) {}
    return Number.isFinite(v) && v > 0 ? v : POSE_W_FALLBACK;
  }

  function attachPose(root, anchor) {
    // Il punto ancorato si ritaglia sulla finestra a OGNI misura: zoom e ridimensionamento lo
    // lasciano fuori. Sopra si misura dalla CIMA della parola, sotto dal suo FONDO.
    const rawX = Number.isFinite(anchor?.x) ? anchor.x : POSE_MARGIN;
    const rawY = Number.isFinite(anchor?.y) ? anchor.y : POSE_MARGIN;
    const rawYSopra = Number.isFinite(anchor?.top) ? anchor.top : rawY;
    const rawYSotto = Number.isFinite(anchor?.bottom) ? anchor.bottom : rawY;
    const dentro = (v, max) => Math.max(POSE_MARGIN, Math.min(max - POSE_MARGIN, v));
    const ax = () => dentro(rawX, window.innerWidth);
    const ayCima = () => dentro(rawYSopra, window.innerHeight);
    const ayFondo = () => dentro(rawYSotto, window.innerHeight);
    // Letto PRIMA di scrivere il tetto inline: dopo rileggeremmo il nostro
    // stesso valore e lo stringeremmo a ogni giro.
    const maxH = styleMaxHeight(root);
    const baseW = styleWidth(root);
    let side = null;
    let dragged = false;
    let ro = null;

    const roomBelow = () => window.innerHeight - (ayFondo() + POSE_GAP) - POSE_MARGIN;
    const roomAbove = () => ayCima() - POSE_GAP - POSE_MARGIN;

    // I conti sono in punti della finestra, lo stile in px di layout: col testo ingrandito dalle Preferenze un px vale
    // `zoom()` punti, e la compensazione dello zoom della pagina ci aggiunge una `scale()`.
    const zoom = () => global.SN_PUNTI_FINESTRA.zoom(root);
    const inPx = (punti) => `${Math.round(punti) / zoom()}px`;
    function scale() {
      try {
        const t = getComputedStyle(root).transform;
        if (!t || t === 'none') return zoom();
        const m = new DOMMatrixReadOnly(t);
        return (m.a > 0 ? m.a : 1) * zoom();
      } catch (_) { return zoom(); }
    }

    // `max-height` misura il CONTENUTO quando il box è content-box: bordi e imbottitura stanno
    // fuori da quel numero, mentre lo spazio sullo schermo li comprende.
    function boxExtra() {
      try {
        const cs = getComputedStyle(root);
        if (cs.boxSizing === 'border-box') return 0;
        return (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0)
          + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      } catch (_) { return 0; }
    }

    function boxExtraX() {
      try {
        const cs = getComputedStyle(root);
        if (cs.boxSizing === 'border-box') return 0;
        return (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0)
          + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      } catch (_) { return 0; }
    }

    // Chi cede quando lo spazio si stringe (#502): prima il corpo, che scorre fino a sparire,
    // poi la riga del costo. Intestazione e riga per scrivere non cedono mai.
    const headerEl = root.querySelector('.sn-popup-header');
    const bodyEl = root.querySelector('.sn-popup-body');
    const footerEl = root.querySelector('.sn-popup-footer');
    const composeEl = root.querySelector('.sn-popup-compose');
    // In px di LAYOUT: sullo schermo la compensazione zoom li scala.
    const altezza = (el) => (el ? el.getBoundingClientRect().height / (scale() || 1) : 0);

    // Quanto occupa il corpo al minimo in ogni gradino, letto ORA dal foglio di stile e non
    // ricopiato: `min-height: 0` lascia un residuo di imbottitura che va messo in bilancio.
    const residuoCorpo = (classi) => {
      if (!bodyEl) return 0;
      const messe = classi.filter((c) => !root.classList.contains(c));
      messe.forEach((c) => root.classList.add(c));
      let v = 0;
      try {
        const cs = getComputedStyle(bodyEl);
        v = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
          + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
      } catch (_) { v = 0; }
      messe.forEach((c) => root.classList.remove(c));
      return v;
    };
    const bodyComfort = (() => {
      if (!bodyEl) return 0;
      let mh = 0, bordo = residuoCorpo([]);
      try {
        const cs = getComputedStyle(bodyEl);
        mh = parseFloat(cs.minHeight) || 0;
        return cs.boxSizing === 'border-box' ? Math.max(mh, bordo) : mh + bordo;
      } catch (_) { return bordo; }
    })();
    const bodyStretto = residuoCorpo([POSE_TIGHT]);
    const bodyNudo = residuoCorpo([POSE_TIGHT, POSE_BARE]);
    // Idem per la riga del costo: da nascosta misurerebbe zero e non tornerebbe più. Nasce
    // vuota, ma il foglio di stile le dà già l'altezza che avrà piena.
    const footerH = altezza(footerEl);

    // Quello che non cede mai. Misurato ogni volta: la riga per scrivere si
    // allarga quando la domanda è lunga.
    const incomprimibile = () => altezza(headerEl) + altezza(composeEl);

    // Minimo e tetto naturale della casella, letti UNA VOLTA e prima di scriverci sopra il
    // tetto ristretto: dopo rileggeremmo il nostro stesso valore, stringendolo a ogni giro.
    const inputEl = root.querySelector('.sn-popup-input');
    const misuraStile = (el, prop, ripiego) => {
      let v = NaN;
      try { v = parseFloat(getComputedStyle(el)[prop]); } catch (_) {}
      return Number.isFinite(v) && v > 0 ? v : ripiego;
    };
    const inputMin = inputEl ? misuraStile(inputEl, 'minHeight', 30) : 30;
    const inputMax = inputEl ? misuraStile(inputEl, 'maxHeight', 120) : 120;

    // I tre gradini, dal più comodo al più stretto: quanto misura il riquadro AL MINIMO in
    // ciascuno. Sotto quel numero i pezzi escono dal bordo invece di comprimersi.
    const minComodo = () => incomprimibile() + footerH + bodyComfort;
    const minStretto = () => incomprimibile() + footerH + bodyStretto;
    const minNudo = () => incomprimibile() + bodyNudo;

    // Il livello di compressione dipende SOLO dal tetto e da misure prese una volta: a parità
    // di spazio dà sempre la stessa risposta, quindi non può rincorrersi.
    function comprimi(cap) {
      root.classList.toggle(POSE_TIGHT, cap < minComodo() - 0.5);
      root.classList.toggle(POSE_BARE, cap < minStretto() - 0.5);
    }

    // Il pavimento del tetto non è una costante: è il minimo del gradino più stretto, cioè
    // quanto misurano i pezzi che non cedono mai.
    const pavimento = () => minNudo();

    function chooseSide() {
      const want = (maxH + boxExtra()) * scale();  // ingombro pieno raggiungibile
      const below = roomBelow(), above = roomAbove();
      if (below >= want) return 'below';   // ci sta tutto sotto: preferenza naturale
      if (above >= want) return 'above';
      // Nessuno dei due lati basta al riquadro pieno: si prende il più capiente. Ma se lì non ci
      // sta nemmeno il minimo il punto ancorato non è onorabile, e lo spazio è la finestra intera.
      const migliore = above > below ? 'above' : 'below';
      const spazio = Math.max(above, below);
      const minimo = (pavimento() + boxExtra()) * scale();
      if (spazio < minimo) return 'dentro';
      // Il punto ancorato si onora finché lascia LEGGERE la risposta, cioè finché il corpo tiene
      // il minimo del foglio di stile. Sotto, meglio staccarsi e appoggiarsi al bordo.
      const comodo = (minComodo() + boxExtra()) * scale();
      if (spazio >= comodo) return migliore;
      // Staccarsi costa: il riquadro copre la parola. Si fa solo se frutta almeno un corpo
      // comodo di spazio in più, o una finestra appena bassa la coprirebbe per otto pixel.
      const guadagno = (window.innerHeight - POSE_MARGIN * 2) - spazio;
      return guadagno >= bodyComfort * scale() ? 'dentro' : migliore;
    }

    // Larghezza: stesso ragionamento del tetto d'altezza sull'altro asse. In un riquadro
    // incorporato lo «schermo» è il riquadro (#405) e il tasto di invio finiva tagliato.
    function capWidth() {
      const room = (window.innerWidth - POSE_MARGIN * 2) / scale() - boxExtraX();
      root.style.maxWidth = `${Math.max(0, Math.floor(Math.min(baseW, room)))}px`;
    }

    // Da ancorato lo spazio è quello del lato scelto, da trascinato la finestra intera: la
    // posizione è dell'utente, l'ingombro no. L'altezza si rifà come già fa la larghezza.
    function roomForCap() {
      if (dragged) return window.innerHeight - POSE_MARGIN * 2;
      // 'dentro': il punto ancorato non era onorabile, il riquadro sta dove ci
      // sta e lo spazio è tutta la finestra — come da trascinato.
      if (side === 'dentro') return window.innerHeight - POSE_MARGIN * 2;
      return side === 'above' ? roomAbove() : roomBelow();
    }

    // Anche la CASELLA della domanda ha un tetto: cresce mentre si scrive e non cede mai,
    // quindi sarebbe lei a spingere fuori il tasto di invio dopo che tutto il resto ha ceduto.
    function capInput() {
      if (!inputEl) return;
      // Imbottitura e bordo della riga: quello che la riga occupa OLTRE la casella. È una
      // differenza, quindi non risente del tetto che stiamo per scrivere.
      const contorno = Math.max(0, altezza(composeEl) - altezza(inputEl));
      const room = roomForCap() / scale() - boxExtra();
      const disponibile = room - altezza(headerEl) - contorno - bodyNudo;
      const tetto = Math.max(inputMin, Math.min(inputMax, disponibile));
      inputEl.style.maxHeight = `${Math.floor(tetto)}px`;
    }

    // La riga per scrivere CRESCE con la domanda, e allora il bilancio dell'altezza è vecchio:
    // a uscire dal bordo è la riga in basso col tasto di invio (#502).
    let bilancioSu = -1;
    const bilancioVecchio = () => Math.abs(incomprimibile() - bilancioSu) > 0.5;

    // Si rifà da capo a ogni misura, in tutte e due le direzioni: un tetto che sa solo
    // stringere lascia il riquadro schiacciato per sempre quando lo spazio torna.
    function capHeight() {
      capInput();
      const room = roomForCap() / scale() - boxExtra();
      const cap = Math.min(maxH, Math.max(pavimento(), room));
      comprimi(cap);
      root.style.maxHeight = `${Math.floor(cap)}px`;
      // Preso DOPO aver stretto la casella: è l'altezza su cui questo bilancio
      // vale, e finché non cambia non c'è niente da rifare.
      bilancioSu = incomprimibile();
    }

    // Scrive le coordinate. Non dipendono dall'altezza corrente ma solo dal punto ancorato e
    // dalla finestra: finché non cambia sono costanti, e riscriverle non muove niente.
    function place() {
      const vw = window.innerWidth, vh = window.innerHeight;
      if (dragged) return;
      const w = root.getBoundingClientRect().width || root.offsetWidth;
      let left = ax();
      if (left + w + POSE_MARGIN > vw) left = vw - w - POSE_MARGIN;
      if (left < POSE_MARGIN) left = POSE_MARGIN;
      root.style.left = inPx(left);
      if (side === 'dentro') {
        // Il punto ancorato non era onorabile: il riquadro si appoggia in cima alla finestra e il
        // tetto lo tiene dentro. Anche questa coordinata resta costante.
        root.style.bottom = 'auto';
        root.style.top = inPx(POSE_MARGIN);
      } else if (side === 'above') {
        // Il fondo resta incollato sopra la CIMA della selezione (non sopra il
        // suo fondo, o il riquadro coprirebbe la parola) e la crescita va in su.
        root.style.top = 'auto';
        root.style.bottom = inPx(vh - (ayCima() - POSE_GAP));
      } else {
        root.style.bottom = 'auto';
        root.style.top = inPx(ayFondo() + POSE_GAP);
      }
    }

    // Rete di sicurezza: col tetto stretto non dovrebbe sbordare, ma se succede si stringe
    // ANCORA. Solo in una direzione: non può oscillare.
    function guard() {
      // Se a cambiare è ciò che NON cede — la riga per scrivere che si allunga — il bilancio è
      // vecchio e va rifatto. Rifarlo solo quando quel numero cambia evita di rincorrersi.
      if (bilancioVecchio()) capHeight();
      if (dragged) {
        // Trascinato: lì la posa è dell'utente, si sposta solo se esce.
        const vw = window.innerWidth, vh = window.innerHeight;
        let r = root.getBoundingClientRect();
        // Ma prima di spostarlo va fatto STARE: da trascinato non c'è un bordo ancorato, quindi se
        // non ci sta è perché è più alto della finestra, e va stretto il tetto.
        const fuori = r.height - vh;
        if (fuori > 0.5) {
          const cur = parseFloat(root.style.maxHeight) || root.offsetHeight;
          const next = Math.max(pavimento(), Math.floor(cur - fuori / scale()));
          comprimi(next);
          if (next < cur) { root.style.maxHeight = `${Math.floor(next)}px`; }
          r = root.getBoundingClientRect();
        }
        let left = (parseFloat(root.style.left) || 0) * zoom();
        let top = (parseFloat(root.style.top) || 0) * zoom();
        if (top + r.height > vh) top = vh - r.height;
        if (left + r.width > vw) left = vw - r.width;
        if (top < 0) top = 0;
        if (left < 0) left = 0;
        root.style.left = inPx(left);
        root.style.top = inPx(top);
        return;
      }
      const vh = window.innerHeight;
      let r = root.getBoundingClientRect();
      // Guarda TUTTI E DUE i bordi: sul lato libero sborda il contenuto e si stringe il tetto,
      // sul lato ancorato stringere non serve e va riportato dentro di peso.
      const libero = side === 'above'
        ? POSE_MARGIN - r.top
        : r.bottom - (vh - POSE_MARGIN);
      if (libero > 0.5) {
        const cur = parseFloat(root.style.maxHeight) || root.offsetHeight;
        const next = Math.max(pavimento(), Math.floor(cur - libero / scale()));
        // Stringere il tetto senza far cedere nessuno non stringe niente: il livello di
        // compressione va rifatto sul tetto nuovo, anche quando era già al pavimento.
        comprimi(next);
        // Rileggere subito costa un layout, ma senza non sapremmo se lo
        // stringimento è bastato.
        if (next < cur) { root.style.maxHeight = `${Math.floor(next)}px`; }
        r = root.getBoundingClientRect();
      }
      if (POSE_MARGIN - r.top <= 1 && r.bottom - (vh - POSE_MARGIN) <= 1) return;
      // Sborda ancora: o il tetto è al minimo, o a sbordare è il bordo ancorato. Meglio coprire
      // il punto ancorato che restare fuori dallo schermo, dove non si clicca.
      const top = Math.max(0, Math.min(vh - r.height, r.top));
      root.style.bottom = 'auto';
      root.style.top = inPx(top);
    }

    function refresh() { place(); guard(); }

    capWidth();
    side = chooseSide();
    capHeight();
    place();
    // La prima misura utile arriva dopo il layout del contenuto iniziale.
    requestAnimationFrame(refresh);

    // Rete: ogni cambio d'altezza — delta in arrivo, bolla di follow-up,
    // casella di testo che si allarga — ripassa dal guardiano.
    try {
      ro = new ResizeObserver(() => guard());
      ro.observe(root);
    } catch (_) {}

    // Finestra ridimensionata o zoom cambiato: il tetto si rifà DA CAPO, anche verso l'alto,
    // e la posa si riscrive sul punto ancorato ritagliato sulla finestra di adesso.
    const vv = window.visualViewport;
    // Larghezza E altezza si rifanno sempre, anche da trascinato: la posa è dell'utente,
    // l'ingombro non l'ha scelto nessuno.
    const onViewport = () => { capWidth(); capHeight(); refresh(); };
    window.addEventListener('resize', onViewport);
    vv?.addEventListener('resize', onViewport);
    // Lo zoom della pagina cambia la risoluzione: rete per i casi in cui `resize` non arriva.
    // Registrata DOPO la compensazione zoom, così alla rimisura la `scale()` è già quella nuova.
    let mql = null;
    try {
      mql = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      mql.addEventListener?.('change', onViewport);
    } catch (_) {}

    return {
      // Ripassa SUBITO, in modo sincrono: il ResizeObserver consegna solo al passo di rendering,
      // che in una scheda in secondo piano è strozzato. Chi allunga il contenuto chiama questa.
      reflow: refresh,
      markDragged() {
        if (dragged) return;
        dragged = true;
        // Da qui in poi comanda `top`: con `top` e `bottom` insieme e altezza
        // automatica il riquadro verrebbe stirato fra i due bordi.
        const r = root.getBoundingClientRect();
        root.style.bottom = 'auto';
        root.style.top = inPx(r.top);
        // Cambiato il bordo ancorato cambia anche il punto da cui scala la compensazione zoom:
        // si anticipa qui, o passa un fotogramma in cui i conti parlano di un posto sbagliato.
        root.style.transformOrigin = 'top left';
        // Preso in mano, lo spazio non è più quello del lato ancorato ma la finestra intera:
        // rifare il tetto qui gli ridà l'altezza che lo spazio consente.
        capHeight();
      },
      dispose() {
        try { ro?.disconnect(); } catch (_) {}
        window.removeEventListener('resize', onViewport);
        try { vv?.removeEventListener('resize', onViewport); } catch (_) {}
        try { mql?.removeEventListener?.('change', onViewport); } catch (_) {}
      },
    };
  }

  // Com'è finito il riquadro, per i contatori (#1465): chiuso prima della prima risposta, o con quante domande scritte
  // dopo. Una volta sola, anche se la pagina se ne va con il riquadro aperto.
  function contaFine(popup) {
    if (!popup || popup.fineContata || !popup.action) return;
    popup.fineContata = true;
    if (!popup.primaRisposta) conta({ misura: 'riquadro', cosa: 'riquadro_chiuso_prima', action: popup.action, attesaMs: Date.now() - popup.apertoIl });
    else conta({ misura: 'riquadro', cosa: 'riquadro_uso', action: popup.action, domande: popup.domande });
  }
  try { global.addEventListener?.('pagehide', () => { for (const p of popups) contaFine(p); }); } catch (_) {}

  function closePopup(popup) {
    if (!popup) return;
    contaFine(popup);
    try { popup.activePort?.disconnect(); } catch (_) {}
    try { popup.cleanupZoom?.(); } catch (_) {}
    try { popup.pose?.dispose(); } catch (_) {}
    try { popup.staccaSpiegazioni?.(); } catch (_) {}
    togliRiquadro(popup.root);
    const idx = popups.indexOf(popup);
    if (idx >= 0) popups.splice(idx, 1);
    // Rimette la selezione che il fuoco della riga per scrivere aveva spento, pronta per la
    // cosa dopo. Solo se nel frattempo l'utente non ne ha fatta una sua, che comanda lei.
    try {
      const sel = window.getSelection();
      if (popup.savedRange && sel && (sel.rangeCount === 0 || sel.isCollapsed)) {
        sel.removeAllRanges();
        sel.addRange(popup.savedRange);
      }
    } catch (_) {}
  }

  function closeTopmost() {
    if (popups.length) closePopup(popups[popups.length - 1]);
  }

  // La casella della domanda si allunga con quello che ci si scrive dentro.
  // Due cose che sembrano dettagli e non lo sono:
  //  • il TETTO non si ricopia qui. Lo tiene il foglio di stile, e la posa lo
  //    stringe allo spazio che c'è quando la finestra è bassa — un numero
  //    ricopiato terrebbe il tetto pieno anche dove non ci sta, ed è così che
  //    la riga per scrivere finiva fuori dal riquadro (#502);
  //  • `scrollHeight` comprende l'IMBOTTITURA, `height` (se il box è
  //    content-box) no. Scriverlo tal quale lasciava la casella più alta del
  //    suo testo di quei pixel, e non li restituiva più: cancellata la domanda
  //    la casella restava gonfia e la risposta non si riprendeva lo spazio;
  //  • vuota torna alla misura con cui è nata: misurata, andrebbe a capo col
  //    segnaposto lungo e resterebbe una riga più alta di prima di scrivere.
  function autoGrow(el) {
    if (!el) return;
    if (!el.value) { el.style.height = ''; return; }
    el.style.height = 'auto';
    // scrollHeight è contenuto più imbottitura: in border-box mancano i bordi, e la riga che usciva di 2px
    // accendeva la barra (#853.1).
    let correzione = 0;
    try {
      const cs = getComputedStyle(el);
      const somma = (a, b) => (parseFloat(cs[a]) || 0) + (parseFloat(cs[b]) || 0);
      correzione = cs.boxSizing === 'border-box'
        ? somma('borderTopWidth', 'borderBottomWidth')
        : -somma('paddingTop', 'paddingBottom');
    } catch (_) {}
    el.style.height = `${Math.max(0, el.scrollHeight + correzione)}px`;
  }

  function createPopup({ title, anchor }) {
    const root = document.createElement('div');
    root.className = 'sn-popup';
    global.SN_FILO_UI?.mark(root);
    root.dataset.snTheme = document.documentElement.dataset.snTheme || '';
    root.style.zIndex = String(Z_BASE + popups.length * Z_STEP);
    root.innerHTML = `
      <div class="sn-popup-header">
        <span class="sn-popup-title"></span>
        <button class="sn-popup-close" type="button" aria-label="${I18n.t('popup_close')}" title="${I18n.t('popup_close')}">×</button>
      </div>
      <div class="sn-popup-body"></div>
      <div class="sn-popup-footer">
        <span class="sn-popup-meta"></span>
      </div>
      <div class="sn-popup-compose">
        <textarea class="sn-popup-input" rows="1" placeholder="${I18n.t('popup_followup_placeholder')}"></textarea>
        <button class="sn-popup-send" type="button" aria-label="${I18n.t('popup_send')}" title="${I18n.t('popup_send')}">↑</button>
      </div>
    `;
    root.querySelector('.sn-popup-title').textContent = title;
    document.documentElement.appendChild(riquadro(root));

    const cleanupZoom = attachZoomCompensation(root);
    const pose = attachPose(root, anchor);

    const popup = {
      root,
      cleanupZoom,
      pose,
      activePort: null,
      conversation: [],     // [{role, content}]
      action: null,         // ACTIONS.*
      model: '',
      provider: '',
      bodyEl: root.querySelector('.sn-popup-body'),
      metaEl: root.querySelector('.sn-popup-meta'),
      inputEl: root.querySelector('.sn-popup-input'),
      sendEl: root.querySelector('.sn-popup-send'),
      apertoIl: Date.now(),
      primaRisposta: false,
      domande: 0,
      // Lega in Cronologia AI i turni di questo riquadro (#847): un codice, nessun testo.
      conversazione: (globalThis.crypto && typeof crypto.randomUUID === 'function' && window.isSecureContext)
        ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2),
    };

    root.querySelector('.sn-popup-close').addEventListener('click', () => closePopup(popup));
    // #2388 — le spiegazioni al passaggio; «Spiegami di più» prosegue la conversazione di questo riquadro.
    popup.staccaSpiegazioni = global.SN_SPIEGAZIONI?.attacca(popup.bodyEl || root, { chiedi: (testo) => chiedi(popup, testo) }) || null;
    attachDrag(
      root,
      root.querySelector('.sn-popup-header'),
      () => popup.pose?.markDragged(),
      () => reflow(popup),
    );

    root.addEventListener('mousedown', () => bringToFront(popup), true);

    // Send su Enter (senza Shift); Shift+Enter inserisce nuova riga. Una domanda spende una chiamata: parte solo
    // da un tasto o da un clic dell'utente, mai da uno fabbricato (#1071).
    popup.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (global.SN_FILO_UI?.veroONostro ? global.SN_FILO_UI.veroONostro(e) : e.isTrusted) submitFollowup(popup);
      }
    });
    popup.sendEl.addEventListener('click', (e) => { if (e.isTrusted) submitFollowup(popup); });
    // Auto-grow textarea
    popup.inputEl.addEventListener('input', () => {
      autoGrow(popup.inputEl);
      // Anche la casella che si allarga alza il riquadro: stessa regola.
      reflow(popup);
    });
    // #2096 — sotto le domande Copia e Rispondi al passaggio del mouse, come nella home; la risposta ha i suoi tasti
    // sempre a schermo (tastoCopia).
    const A = global.SN_AZIONI_MESSAGGIO;
    if (A) {
      A.attacca(popup.bodyEl, {
        messaggio: '.sn-msg-user',
        testo: (el) => el.querySelector('.sn-msg-text')?.textContent || '',
        ruolo: () => 'user',
        rispondi: (_el, t) => A.citaNelCampo(popup.inputEl, t),
      });
    }

    // Dare il fuoco alla casella spegne la selezione della pagina, ma la parola su cui si è
    // chiesta la spiegazione serve ancora dopo: ce la teniamo da parte e gliela rimettiamo.
    try {
      const sel = window.getSelection();
      if (sel && sel.rangeCount && !sel.isCollapsed) popup.savedRange = sel.getRangeAt(0).cloneRange();
    } catch (_) {}

    // Il cursore va SUBITO nella riga per scrivere: chi ha chiesto con la tastiera doveva
    // passare al mouse. `preventScroll`, o un riquadro incorporato farebbe scorrere la pagina.
    try { popup.inputEl.focus({ preventScroll: true }); } catch (_) {}

    popups.push(popup);
    return popup;
  }

  function appendBubble(popup, role) {
    const wrap = document.createElement('div');
    wrap.className = `sn-msg sn-msg-${role}${role === 'user' ? ' sn-con-azioni-msg' : ''}`;
    const text = document.createElement('div');
    text.className = 'sn-msg-text';
    wrap.appendChild(text);
    // Bolla nuova = turno nuovo, e il turno lo apre l'utente: è l'eccezione «vai comunque in
    // fondo», vuole vedere quello che ha chiesto.
    scrollaConservando(popup, () => popup.bodyEl.appendChild(wrap), true);
    return { wrap, text };
  }

  // Il corpo si aggiorna senza strappare la lettura: si segue il fondo solo se l'utente ci
  // era rimasto.
  const POPUP_FOLLOW_PX = 48;
  function scrollaConservando(popup, muta, vaiInFondo) {
    const el = popup?.bodyEl;
    if (!el) { muta(); reflow(popup); return; }
    const prevTop = el.scrollTop;
    // La tolleranza si adatta all'altezza: da compresso il corpo è alto pochi
    // pixel, e una soglia fissa di 48px direbbe "sei in fondo" sempre.
    const tolleranza = Math.min(POPUP_FOLLOW_PX, Math.max(8, el.clientHeight / 3));
    const segui = vaiInFondo || (el.scrollHeight - prevTop - el.clientHeight < tolleranza);
    muta();
    reflow(popup);
    el.scrollTop = segui ? el.scrollHeight : prevTop;
  }

  function reflow(popup) {
    try { popup?.pose?.reflow(); } catch (_) {}
  }

  // Ogni ridisegno della risposta rifà il markdown intero: uno per pezzo costa col quadrato della lunghezza (#2119),
  // quindi al più uno per fotogramma. Il timer copre la scheda che non disegna, dove rAF resta fermo.
  const RIDISEGNO_MAX_MS = 100;
  function unoPerFotogramma(fai) {
    let pendente = false, raf = 0, timer = 0;
    const annulla = () => {
      pendente = false;
      try { cancelAnimationFrame(raf); } catch (_) {}
      clearTimeout(timer);
    };
    const esegui = () => { if (!pendente) return; annulla(); fai(); };
    return {
      chiedi() {
        if (pendente) return;
        pendente = true;
        try { raf = requestAnimationFrame(esegui); } catch (_) {}
        timer = setTimeout(esegui, RIDISEGNO_MAX_MS);
      },
      annulla,
    };
  }

  // La risposta l'hanno pagata i crediti di Filo perché OpenRouter ha rifiutato
  // la chiave dell'utente: la stessa riga che la chat mette sotto la risposta (#662).
  // Vale come detta solo se `el`, dove sta la frase, resta a schermo il tempo di leggerla: un riquadro
  // chiuso prima, o appena compare, lascia partire l'avviso (che il main tiene fermo 4 s). Se la scheda è
  // dietro, o Filo dietro un'altra applicazione, il main la conta quando la scheda torna davanti (#662.2).
  const RIPIEGO_LETTO_MS = 1500;
  function ripiegoMostrato(el) {
    if (!el || !el.isConnected) return;
    setTimeout(() => {
      if (!el.isConnected) return;
      const fuoco = (() => { try { return document.hasFocus(); } catch (_) { return false; } })();
      try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.KEY_FALLBACK_SHOWN, fuoco })).catch(() => {}); } catch (_) {}
    }, RIPIEGO_LETTO_MS);
  }
  function notaRipiego(parent, keyFallback) {
    if (!parent || !keyFallback || !keyFallback.line) return null;
    const el = document.createElement('div');
    el.className = 'sn-key-fallback';
    el.textContent = keyFallback.line;
    parent.appendChild(el);
    ripiegoMostrato(el);
    return el;
  }

  // Una risposta fermata dal tetto di lunghezza (#1097.3) non passa per intera: lo si dice sotto, e dove la
  // conversazione può andare avanti c'è «Continua».
  function notaInterrotta(parent, finishReason, onContinua = null) {
    const CE = global.SN_CHAT_ERRORS;
    const frase = CE && CE.rispostaInterrotta ? CE.rispostaInterrotta(finishReason) : '';
    if (!parent || !frase) return null;
    const el = document.createElement('div');
    el.className = 'sn-key-fallback sn-risposta-interrotta';
    el.textContent = frase;
    if (typeof onContinua === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-msg-rimedio';
      btn.textContent = 'Continua';
      btn.title = 'Continua la risposta da dove si è interrotta';
      // `false`: il seguito non è partito (un turno in corso), e il tasto resta per dopo.
      btn.addEventListener('click', () => { if (onContinua() !== false) btn.remove(); });
      el.appendChild(btn);
    }
    parent.appendChild(el);
    return el;
  }

  // «Copia» sotto ogni risposta: una traduzione si chiede quasi sempre per usarla altrove (#846). Nasce a risposta
  // finita, quindi non copia mai un pezzo, e copia ciò che si legge, senza marcature né note sotto. Come le altre chat:
  // SN_AZIONI_MESSAGGIO.copiaTesto.
  const tempoCopiato = () => global.SN_AVVISI.tempoConferma();
  const iconaCopia = (nome) => (global.SN_ICONS && typeof global.SN_ICONS[nome] === 'function' ? global.SN_ICONS[nome](14) : '');
  function tastoCopia(wrap, sorgente, alClic = null) {
    const Md = global.SN_MARKDOWN;
    const A = global.SN_AZIONI_MESSAGGIO;
    const testo = Md && Md.testo ? Md.testo(sorgente) : String(sorgente || '');
    if (!wrap || !A || !testo.trim()) return null;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sn-msg-tasto sn-msg-copia';
    const mostra = (stato) => {
      const chiave = stato === 'ok' ? 'popup_copied' : stato === 'no' ? 'popup_copy_failed' : 'popup_copy';
      btn.dataset.etichetta = I18n.t(chiave);
      btn.setAttribute('aria-label', I18n.t(chiave));
      btn.classList.toggle('sn-copiato', stato === 'ok');
      btn.classList.toggle('sn-non-copiato', stato === 'no');
      const svg = iconaCopia(stato === 'ok' ? 'check' : 'copy');
      if (svg) btn.innerHTML = svg; else btn.textContent = I18n.t(chiave);
    };
    mostra(null);
    let timer = null;
    // Il fuoco resta nella riga per scrivere: copiare non vuol dire aver finito di fare domande.
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', async (e) => {
      if (!e.isTrusted) return;
      if (typeof alClic === 'function') { try { alClic(); } catch (_) {} }
      const ok = await A.copiaTesto(testo, { scritto: sorgente });
      clearTimeout(timer);
      mostra(ok ? 'ok' : 'no');
      timer = setTimeout(() => mostra(null), tempoCopiato());
    });
    const riga = document.createElement('div');
    riga.className = 'sn-msg-azioni';
    riga.appendChild(btn);
    wrap.appendChild(riga);
    return btn;
  }
  // «Rispondi» accanto a Copia (#2096): la risposta citata apre la domanda dopo, come nelle altre chat.
  function tastoRispondi(copiaBtn, sorgente, campo) {
    const A = global.SN_AZIONI_MESSAGGIO;
    const riga = copiaBtn && copiaBtn.parentElement;
    if (!riga || !A || !campo) return null;
    const Md = global.SN_MARKDOWN;
    const testo = Md && Md.testo ? Md.testo(sorgente) : String(sorgente || '');
    const btn = A.tasto(A.AZIONI.rispondi, 'sn-msg-tasto sn-msg-rispondi', 14);
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', (e) => { if (e.isTrusted) A.citaNelCampo(campo, testo); });
    riga.appendChild(btn);
    return btn;
  }
  // «Apri nel lettore» accanto a Copia (#3492): lo stesso audio, col testo già fatto.
  function tastoLettore(copiaBtn, mediaId) {
    const A = global.SN_AZIONI_MESSAGGIO;
    const riga = copiaBtn && copiaBtn.parentElement;
    if (!riga || !A || !mediaId) return;
    const btn = A.tasto({ icona: 'openTab', etichetta: I18n.t('menu_apri_lettore') }, 'sn-msg-tasto sn-msg-lettore', 14);
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', async (e) => {
      if (!e.isTrusted) return;
      let r = null;
      try { r = await chrome.runtime.sendMessage({ type: global.SN_MSG.MSG.LETTORE_AUDIO_APRI, mediaId }); } catch (_) {}
      if (!r || !r.ok) { if (r && r.frase) showToast(r.frase, { duration: 9000 }); else toastErrore('toast_media_apri_failed'); }
    });
    riga.appendChild(btn);
  }

  // Scrive modello e costo nella riga in basso. Quando lo spazio è così poco
  // che quella riga deve sparire (dentro un riquadro incorporato basso, vedi la
  // posa), l'informazione resta comunque: passando sopra l'intestazione.
  function setMeta(popup, testo) {
    if (!popup?.metaEl) return;
    popup.metaEl.textContent = testo;
    try { popup.root.querySelector('.sn-popup-header').title = testo; } catch (_) {}
  }

  // ----------------------------------------------------------------
  // Avvia un turno di streaming. messages è la cronologia COMPLETA
  // (incluso il nuovo messaggio user finale).
  // ----------------------------------------------------------------
  function startTurn(popup, messages, onAssistantDone, opts) {
    // Disconnetti eventuale port precedente
    try { popup.activePort?.disconnect(); } catch (_) {}
    // «Continua» vale solo sotto l'ultima risposta: un turno nuovo spegne quelli sotto le vecchie (#1302).
    popup.root.querySelectorAll('.sn-risposta-interrotta .sn-msg-rimedio').forEach((b) => b.remove());
    // Lo stesso per «Riprova» sotto un errore (#2750): rifatto dopo un turno nuovo, arriverebbe fuori posto.
    popup.root.querySelectorAll('.sn-msg-riprova').forEach((b) => b.remove());
    popup.root.querySelectorAll('.sn-msg-error').forEach((w) => { delete w._riprova; });

    const bubble = appendBubble(popup, 'assistant');
    // Trascrizione (#1660): le domande sul testo, anche fermato a metà, vanno a un modello che risponde.
    const trascrizione = popup.action === ACTIONS.TRANSCRIBE_AUDIO;
    const domandeSulTesto = () => { popup.action = ACTIONS.EXPLAIN_DEEP; };
    // Una trascrizione ripresa (#1815): il testo che c'era resta a schermo finché non torna dal main, e un nuovo
    // errore prima di allora non lo perde.
    let ferma = (opts && opts.ferma) || { testo: '' };
    let inConversazione = false;
    // Il turno fallito si rifà uguale: la domanda è già in conversazione, e il testo a metà ne esce.
    const riprova = () => {
      if (popup.activePort || !bubble.wrap.isConnected) return;
      bubble.wrap.remove();
      if (inConversazione) popup.conversation.pop();
      if (trascrizione) popup.action = ACTIONS.TRANSCRIBE_AUDIO;
      startTurn(popup, popup.conversation, onAssistantDone, trascrizione ? { ...opts, ferma } : opts);
    };
    if (ferma.testo) bubble.text.innerHTML = renderMarkdown(ferma.testo);
    const loading = document.createElement('span');
    loading.className = 'sn-msg-loading';
    loading.textContent = I18n.t(trascrizione ? 'popup_transcribe_reading' : 'popup_loading');
    bubble.text.appendChild(loading);
    let durata = '';

    let port;
    try {
      port = chrome.runtime.connect({ name: PORTS.AI_STREAM });
    } catch (_) {
      popup.primaRisposta = true;
      bubble.text.textContent = I18n.t('err_provider_failed');
      tastoRiprova(bubble.text, riprova);
      bubble.wrap.classList.add('sn-msg-error');
      bubble.wrap._riprova = riprova;
      return;
    }
    popup.activePort = port;
    let buf = '';
    let firstDelta = true;
    // Il seguito di una risposta fermata dentro un blocco di codice riapre il blocco, o si leggerebbe come testo (#1302).
    const prima = opts && typeof opts.prima === 'string' ? opts.prima : null;
    const conRecinto = (t) => (prima !== null && global.SN_CHAT_ERRORS?.seguitoNelRecinto ? global.SN_CHAT_ERRORS.seguitoNelRecinto(prima, t) : t);
    // La posa si rifà insieme al disegno, non al prossimo passo di rendering (#502); reset, fine ed errore lo annullano,
    // o un disegno in ritardo coprirebbe quello che hanno scritto loro.
    const ridisegno = unoPerFotogramma(() => scrollaConservando(popup, () => {
      bubble.text.innerHTML = renderMarkdown(resolveCalcMarkers(conRecinto(buf), { streaming: true, ...popup.conti }));
    }));

    port.onMessage.addListener((m) => {
      if (m.type === 'reset' || m.type === 'done' || m.type === 'error') ridisegno.annulla();
      if (m.type === 'meta' && m.avanzamento && !m.model) {
        const r = global.SN_TRASCRIVI_MEDIA_PAGINA?.avanzamento(m.avanzamento, durata) || {};
        durata = r.durata || durata;
        if (r.interrotta) ferma = { ...ferma, interrotta: r.interrotta, da: r.da };
        if (r.meta) setMeta(popup, r.meta);
        if (r.riga && firstDelta && loading.isConnected) loading.textContent = r.riga;
      } else if (m.type === 'meta') {
        popup.model = m.model; popup.provider = m.provider;
        // Il prompt vero è quello composto dal main: le domande successive
        // devono ripartire da lì, non dalla copia locale senza cambi (#724).
        if (Array.isArray(m.messages) && m.messages.length) popup.conversation = m.messages.slice();
        // I cambi di riserva che il modello ha letto: la conversione che li usa lo dice (#1260, #1801.1). E come la
        // conversazione scrive «1,879»: il conto che lo copia lo legge allo stesso modo (#1801.3).
        popup.conti = {
          cambiStimati: Array.isArray(m.cambiStimati) ? m.cambiStimati : [],
          numeriScritti: Array.isArray(m.numeriScritti) ? m.numeriScritti : [],
        };
        setMeta(popup, `${I18n.t('popup_model')}: ${popup.model}`);
      } else if (m.type === 'delta') {
        popup.primaRisposta = true;
        if (firstDelta) {
          if (!ferma.testo) bubble.text.innerHTML = '';
          firstDelta = false;
        }
        buf += m.delta;
        ridisegno.chiedi();
      } else if (m.type === 'reset') {
        // Il provider è caduto a metà risposta e si riparte su un ripiego: il testo parziale si
        // butta, così il messaggio finale è SOLO la risposta del provider che riesce.
        conta({ misura: 'riquadro', cosa: 'riquadro_uso', action: popup.action, uso: 'ricominciata' });
        buf = '';
        firstDelta = true;
        // Si riparte da zero su un altro provider: il testo parziale sparisce e
        // non c'è più niente da rileggere lì, quindi la vista torna in fondo.
        scrollaConservando(popup, () => {
          bubble.text.innerHTML = '';
          const retry = document.createElement('span');
          retry.className = 'sn-msg-loading';
          retry.textContent = I18n.t('popup_loading');
          bubble.text.appendChild(retry);
        }, true);
      } else if (m.type === 'done') {
        popup.primaRisposta = true;
        const vuota = firstDelta;   // nessun delta arrivato (es. cache vuota errore)
        const resolved = resolveCalcMarkers(buf, popup.conti);
        const eur = m.costEur || 0;
        // L'ultima riscrittura può ACCORCIARE il testo (markdown completo al posto del parziale):
        // senza rimettere la posizione, chi stava rileggendo viene sbalzato dal clamp del browser.
        scrollaConservando(popup, () => {
          if (vuota) bubble.text.textContent = '';
          const daMostrare = conRecinto(popup.action === ACTIONS.EXPLAIN
            ? spiegazioneDaMostrare(resolved) : resolved);
          if ((popup.action === ACTIONS.EXPLAIN || trascrizione) && !String(daMostrare || '').trim()) {
            bubble.text.textContent = I18n.t(trascrizione ? 'popup_transcribe_empty' : 'popup_no_explanation');
            bubble.wrap.classList.add('sn-msg-muted');
          } else {
            bubble.text.innerHTML = renderMarkdown(daMostrare);
            const copiaBtn = tastoCopia(bubble.wrap, daMostrare, () => conta({ misura: 'riquadro', cosa: 'riquadro_uso', action: popup.action, uso: 'copia' }));
            tastoRispondi(copiaBtn, daMostrare, popup.inputEl);
            if (trascrizione) tastoLettore(copiaBtn, popup.audio);
          }
          notaRipiego(bubble.text, m.keyFallback);
          notaInterrotta(bubble.text, m.finishReason, () => continuaRisposta(popup));
          // I sottotitoli (#1815) non vengono da un modello.
          setMeta(popup, `${durata ? `${durata} • ` : ''}${m.fonte ? String(m.fonte)
            : `${I18n.t('popup_model')}: ${popup.model} • ${I18n.t('popup_estimated_cost')}: ${globalThis.SN_NUMERI.euro(eur, 4)}`}`);
        });
        if (trascrizione) domandeSulTesto();
        // Salva la versione risolta in conversazione: i follow-up vedono i numeri,
        // non i marker, così l'LLM non si confonde nei turni successivi. Fermata prima del testo (#1302): la nota, perché
        // un turno del modello vuoto alcuni host lo rifiutano al «Continua». Col blocco riaperto, o il «Continua» dopo
        // cerca il blocco nel solo seguito.
        const salvata = String(resolved || '').trim() ? conRecinto(resolved) : (global.SN_CHAT_ERRORS?.rispostaInterrotta?.(m.finishReason) || resolved);
        try { onAssistantDone && onAssistantDone(salvata); } catch (_) {}
        popup.activePort = null;
      } else if (m.type === 'error') {
        popup.primaRisposta = true;
        // L'errore va LETTO: è l'unica cosa rimasta da leggere, la vista ci va.
        // E va letto in italiano: la riga grezza del servizio («OpenRouter 402:
        // {…}») non dice niente a chi ha finito i crediti (#663).
        // Una trascrizione fermata a metà tiene il testo scritto, con l'errore sotto.
        const testo = trascrizione ? (buf.trim() ? buf : ferma.testo) : '';
        ferma = { ...ferma, testo };
        // Un file oltre i limiti, o che non c'è più, riprovando non passa.
        const daRifare = /^MEDIA_(TROPPO|SCADUTO)$/.test(String(m.code || '')) ? null : riprova;
        // Ferma, la riga in basso non dice più che lavora: il minuto raggiunto sta accanto al motivo.
        if (trascrizione) setMeta(popup, durata || (popup.model ? `${I18n.t('popup_model')}: ${popup.model}` : ''));
        scrollaConservando(popup, () => {
          if (testo) { bubble.text.innerHTML = renderMarkdown(testo); tastoCopia(bubble.wrap, testo); }
          scriviErrore(testo ? bubble.wrap.appendChild(Object.assign(document.createElement('div'), { className: 'sn-key-fallback sn-msg-error' })) : bubble.text, m,
            { riprova: daRifare, interrotta: ferma.interrotta, da: ferma.da });
          if (!testo) { bubble.wrap.classList.add('sn-msg-error'); if (daRifare) bubble.wrap._riprova = daRifare; }
        }, true);
        if (testo) { domandeSulTesto(); inConversazione = true; try { onAssistantDone && onAssistantDone(testo); } catch (_) {} }
        popup.activePort = null;
      }
    });

    port.postMessage({
      type: 'start',
      action: popup.action,
      payload: { ...((opts && opts.payload) || payloadDelSeguito(popup, messages)), conversazione: popup.conversazione },
      origin: location.href,
    });
  }

  // Le domande dopo (#592.3): il primo turno lo ricompone il main dai dati della prima richiesta; da qui partono solo i
  // turni che lo seguono, domande e risposte.
  function payloadDelSeguito(popup, messages) {
    const primo = messages.findIndex((m) => m && m.role === 'user');
    const turniDopo = messages.slice(primo + 1)
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
      .map((m) => ({ role: m.role, content: String(m.content || '') }));
    return { ...(popup.primo || {}), turniDopo };
  }

  function submitFollowup(popup) {
    const txt = popup.inputEl.value.trim();
    if (!txt) return;
    if (popup.activePort) return; // già in streaming
    popup.inputEl.value = '';
    popup.inputEl.style.height = 'auto';
    if (popup.primaRisposta) popup.domande += 1;
    chiedi(popup, txt);
  }

  // «Continua» sotto una risposta interrotta è una domanda come le altre, già scritta.
  const CONTINUA_RISPOSTA = global.SN_CHAT_ERRORS?.CHIEDI_SEGUITO || 'Continua da dove ti sei interrotto, senza ripetere quello che hai già scritto.';
  // La richiesta del seguito la scrive Filo, non chi legge: niente bolla sua (#1302).
  function continuaRisposta(popup) {
    if (!popup || popup.activePort) return false;
    const prima = [...popup.conversation].reverse().find((m) => m && m.role === 'assistant');
    chiedi(popup, CONTINUA_RISPOSTA, { nascosta: true, prima: prima ? String(prima.content || '') : '' });
    return true;
  }

  function chiedi(popup, txt, { nascosta = false, prima = null } = {}) {
    if (!nascosta) {
      const userBubble = appendBubble(popup, 'user');
      userBubble.text.textContent = txt;
    }

    popup.conversation.push({ role: 'user', content: txt });
    startTurn(popup, popup.conversation, (assistantText) => {
      popup.conversation.push({ role: 'assistant', content: assistantText });
    }, prima !== null ? { prima } : undefined);
  }

  // Su un sito la risposta si apre nello strato sopra la scheda, mai nel suo documento (#1509.1).
  function openStreaming(richiesta) {
    const qui = () => apriRisposta(richiesta);
    if (global.SN_RIQUADRI_SOPRA?.apri('risposta', richiesta, qui)) return null;
    return qui();
  }

  // `seguito`: la risposta interrotta mostrata altrove (la spiegazione nel menu del tasto destro): il riquadro la riprende
  // e chiede subito il resto (#1302).
  function apriRisposta({ action, payload, anchor, title, seguito = '' }) {
    installEscOnce();
    const popup = createPopup({ title, anchor });
    popup.action = action;
    popup.audio = action === ACTIONS.TRANSCRIBE_AUDIO && payload?.audio === true ? String(payload.mediaId || '') : '';

    const initialPrompt = buildInitialPrompt(action, payload);
    popup.conversation.push({ role: 'user', content: initialPrompt });
    const daComporre = payloadDaComporreNelMain(action, payload);
    popup.primo = action === ACTIONS.TRANSCRIBE_AUDIO ? { trascrizione: true } : daComporre;
    if (seguito) {
      const prima = appendBubble(popup, 'assistant');
      prima.text.innerHTML = renderMarkdown(resolveCalcMarkers(String(seguito)));
      popup.conversation.push({ role: 'assistant', content: String(seguito) });
      popup.primaRisposta = true;
      continuaRisposta(popup);
      return;
    }

    startTurn(popup, popup.conversation, (assistantText) => {
      popup.conversation.push({ role: 'assistant', content: assistantText });
    }, { payload: daComporre });
  }

  // Il prompt lo compone il main dai dati (#724: i cambi del giorno li ha solo lui; #592.3: da un sito un prompt già
  // fatto non vale). Qui si costruisce comunque, solo come storia locale finché non torna quella vera.
  function payloadDaComporreNelMain(action, payload) {
    if (action === ACTIONS.TRANSCRIBE_AUDIO) return { mediaId: String(payload?.mediaId || '') };
    const sel = payload?.selection || '';
    if (action === ACTIONS.TRANSLATE_SELECTION) return { selection: sel };
    return { selection: sel, sentence: payload?.sentence || sel };
  }

  function buildInitialPrompt(action, payload) {
    const sel = payload?.selection || '';
    const sent = payload?.sentence || sel;
    if (action === ACTIONS.EXPLAIN) return PROMPTS.explain({ selection: sel, sentence: sent });
    if (action === ACTIONS.EXPLAIN_DEEP) return PROMPTS.explainDeep({ selection: sel, sentence: sent });
    if (action === ACTIONS.TRANSLATE_SELECTION) return PROMPTS.translateSelection({ selection: sel });
    if (action === ACTIONS.TRANSCRIBE_AUDIO) return PROMPTS.domandeSullaTrascrizione(global.SN_PAGINA_SOTTO?.url || location.href);
    return sel || '';
  }

  // Stack degli avvisi in pagina (#409): tutto ciò che Filo ancora in basso a destra vive in
  // UN contenitore che li impila, o due avvisi ravvicinati finiscono uno sopra l'altro.
  let toastHostEl = null;

  // Tetto agli avvisi a schermo insieme: senza, una raffica spinge i più vecchi fuori dal viewport. Quelli oltre il tetto
  // aspettano dietro un «+N» (#1477.1, regola in avvisiTempo.js); gli `sticky` non contano e non aspettano.
  const MAX_TOAST_STACK = 4;
  let codaPila = null;
  function coda() {
    if (!codaPila) {
      codaPila = global.SN_AVVISI.pila({
        max: MAX_TOAST_STACK,
        host: () => toastHostEl,
        vive: () => (toastHostEl ? Array.from(toastHostEl.children).filter((c) => c.dataset.snClosing !== '1'
          && c.dataset.snSticky !== '1' && !c.classList.contains('sn-toasts-testa')) : []),
        chiudi: (el) => { const reg = global.SN_AVVISI.avvisoSotto(el); if (reg) reg.chiudi(); else unmountToast(el); },
        classe: 'sn-toasts',
        vero: (e) => (global.SN_FILO_UI?.veroONostro ? global.SN_FILO_UI.veroONostro(e) : e.isTrusted),
        segna: (el) => global.SN_FILO_UI?.mark(el),
      });
    }
    return codaPila;
  }

  // Col puntatore su un avviso della pila i tempi di tutti aspettano (regola in avvisiTempo.js).
  let tempiPila = null;
  function tempi() {
    if (!tempiPila) tempiPila = global.SN_AVVISI.orologio();
    return tempiPila;
  }

  // Schermo intero e finestre modali del sito lasciano disegnare e cliccare solo il loro contenuto: la pila va dove
  // dice SN_FILO_UI.ospite(), la regola del menu, o la conferma di «Salva per dopo» scade dietro (#1283, #1719).
  function ospite() {
    return global.SN_FILO_UI?.ospite?.() || { dentro: document.documentElement, strato: false, inerte: false };
  }
  // Sopra un <video> o un riquadro a schermo intero lo strato alto si vede ma non riceve clic (#1719). Un avviso che deve
  // rispondere e precede la chiusura della scheda (la conferma di «Salva per dopo») porta la pila in una nostra finestra
  // modale, l'unica che lì il browser lascia cliccare; senza di lui la finestra si chiude e il video torna a rispondere.
  let modaleEl = null;
  function chiudiModale() {
    try { if (modaleEl && modaleEl.open) modaleEl.close(); } catch (_) {}
  }
  function nellaModale(host) {
    if (!modaleEl) {
      modaleEl = document.createElement('dialog');
      modaleEl.className = 'sn-toasts-modale';
      global.SN_FILO_UI?.mark(modaleEl);
      // Esc resta a chi esce dallo schermo intero: la finestra si chiude con l'ultimo avviso che la vuole.
      modaleEl.addEventListener('cancel', (e) => e.preventDefault());
    }
    if (modaleEl.parentNode !== document.documentElement) document.documentElement.appendChild(modaleEl);
    if (host.parentNode !== modaleEl) modaleEl.appendChild(host);
    try {
      if (host.matches(':popover-open')) host.hidePopover();
      host.removeAttribute('popover');
      if (!modaleEl.open) modaleEl.showModal();
    } catch (_) {}
  }
  function sopraLoSchermoIntero(host) {
    const { dentro, strato, inerte } = ospite();
    host.classList.toggle('sn-toasts-sopra-lettore', !!inerte);
    if (inerte && host.querySelector('[data-sn-modale]:not([data-sn-closing])')) { nellaModale(host); return; }
    chiudiModale();
    if (host.parentNode !== dentro) dentro.appendChild(host);
    try {
      if (strato) {
        if (!host.hasAttribute('popover')) host.setAttribute('popover', 'manual');
        if (!host.matches(':popover-open')) host.showPopover();
      } else if (host.hasAttribute('popover')) {
        if (host.matches(':popover-open')) host.hidePopover();
        host.removeAttribute('popover');
      }
    } catch (_) {}
  }
  document.addEventListener('fullscreenchange', () => {
    if (toastHostEl && toastHostEl.isConnected) sopraLoSchermoIntero(toastHostEl);
  });

  function toastHost() {
    // `isConnected`: se la pagina rifà il DOM (SPA che rimpiazza il body) il
    // vecchio contenitore resta orfano e gli avvisi successivi sparirebbero.
    if (!toastHostEl || !toastHostEl.isConnected) {
      toastHostEl = document.createElement('div');
      toastHostEl.className = 'sn-toasts';
      toastHostEl.classList.toggle('sn-toasts-sotto-menu', pilaSottoMenu);
      toastHostEl.classList.toggle('sn-toasts-accanto-aiuto', pilaAccantoAiuto);
      toastHostEl.classList.toggle('sn-toasts-via', menuDiSotto);
      global.SN_FILO_UI?.mark(toastHostEl);
    }
    sopraLoSchermoIntero(toastHostEl);
    return toastHostEl;
  }

  // Il menu del tasto destro è l'ultima cosa chiesta dall'utente: finché è aperto la pila gli sta sotto, o un
  // avviso gli coprirebbe le voci e la guardia dei clic le fermerebbe (#1453).
  let pilaSottoMenu = false;
  function sottoIlMenu(on) {
    pilaSottoMenu = !!on;
    if (toastHostEl) toastHostEl.classList.toggle('sn-toasts-sotto-menu', pilaSottoMenu);
    segnalaZone();
    // Un menu in un riquadro incorporato sta sotto tutto il documento che lo contiene (#1453.1): lo si dice a chi lo
    // contiene, dal main, che lo gira solo ai documenti sopra questo.
    if (window.top !== window) {
      try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.MENU_IN_UN_RIQUADRO, aperto: pilaSottoMenu })).catch(() => {}); } catch (_) {}
    }
  }
  // Lì nessun z-index del documento di sopra lo porta sotto il menu: la pila si nasconde e i suoi tempi aspettano finché
  // il menu è aperto, e la pila della barra lo sa dalle zone. Un nuovo tocco qui vuol dire che quel menu non c'è più.
  let menuDiSotto = false;
  function menuInUnRiquadro(on) {
    on = !!on;
    if (on === menuDiSotto) return;
    menuDiSotto = on;
    if (toastHostEl) toastHostEl.classList.toggle('sn-toasts-via', on);
    tempi().ferma(on);
    segnalaZone();
  }
  document.addEventListener('pointerdown', (e) => { if (menuDiSotto && e.isTrusted) menuInUnRiquadro(false); }, true);

  // La pila della barra sopra la pagina (#1288) non copre quello di Filo dove l'utente sta agendo: menu e riquadri le
  // stanno sopra («copre»: lì la pila si nasconde e aspetta), la riga per scrivere la spinge in su («spinge»). Le zone
  // le manda il documento principale al main (src/main/avvisiSopraPagina.js), che sposta la vista.
  const riquadriAperti = new Set();
  let ultimeZone = '[]';
  let seguiFino = 0;
  let giroZone = 0;
  function zoneDiFilo() {
    const out = [];
    const aggiungi = (el, modo) => {
      if (!el || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return;
      out.push({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), modo });
    };
    // L'attributo vale solo sulle pagine di Filo, e il menu è quello che Filo ha marcato: un sito che se li scrive
    // nasconderebbe gli avvisi di Filo.
    if (inPaginaDiFilo) for (const el of document.querySelectorAll('[data-filo-sopra-avvisi]')) aggiungi(el, el.dataset.filoSopraAvvisi === 'spinge' ? 'spinge' : 'copre');
    if (pilaSottoMenu) for (const el of global.SN_FILO_UI?.aperti?.() || []) if (el.classList && el.classList.contains('sn-menu')) aggiungi(el, 'copre');
    if (menuDiSotto) out.push({ x: 0, y: 0, w: innerWidth, h: innerHeight, modo: 'copre' });
    for (const el of riquadriAperti) { if (!el.isConnected) riquadriAperti.delete(el); else aggiungi(el, 'copre'); }
    return out;
  }
  // Menu e riquadri si posano e si spostano per qualche frame dopo l'apertura: le zone si seguono per mezzo secondo.
  function segnalaZone() {
    if (window.top !== window) return;
    seguiFino = Date.now() + 500;
    if (giroZone) return;
    const giro = () => {
      giroZone = 0;
      const zone = zoneDiFilo();
      const firma = JSON.stringify(zone);
      if (firma !== ultimeZone) {
        ultimeZone = firma;
        try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.AVVISI_ZONE, zone })).catch(() => {}); } catch (_) {}
      }
      if (Date.now() < seguiFino) giroZone = requestAnimationFrame(giro);
    };
    giroZone = requestAnimationFrame(giro);
  }
  if (window.top === window) {
    window.addEventListener('resize', segnalaZone);
    document.addEventListener('pointerup', segnalaZone, true);
    document.addEventListener('DOMContentLoaded', segnalaZone);
    // Menu e riquadri si appendono a <html>: chiuderli li toglie da lì.
    try { new MutationObserver(segnalaZone).observe(document.documentElement, { childList: true }); } catch (_) {}
    try {
      const ro = new ResizeObserver(segnalaZone);
      const osserva = () => { for (const el of document.querySelectorAll('[data-filo-sopra-avvisi]')) ro.observe(el); segnalaZone(); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', osserva); else osserva();
    } catch (_) {}
  }

  // Su un sito l'Aiuto sta nello strato sopra la scheda (#1509.3) e la regola di sidebar.css non lo vede: è lui a dire
  // quando è nel suo angolo, e la pila gli si mette a sinistra come nel documento (#845).
  let pilaAccantoAiuto = false;
  function accantoAllAiuto(on) {
    pilaAccantoAiuto = !!on;
    if (toastHostEl) toastHostEl.classList.toggle('sn-toasts-accanto-aiuto', pilaAccantoAiuto);
  }

  // L'animazione d'ingresso alza l'avviso di 8px: senza tolleranza uno stack che ci sta
  // comodo sembrerebbe in overflow, e lo scroll emette un evento che chiude il tasto destro.
  const TOAST_ENTER_SHIFT_PX = 8;

  // Finestra molto bassa: anche col tetto lo stack può eccedere. Si rende scrollabile, si
  // tiene in vista il più recente e i pointer-events si riaccendono solo lì.
  function syncToastOverflow() {
    const host = toastHost();
    const scrollable = host.scrollHeight > host.clientHeight + TOAST_ENTER_SHIFT_PX + 1;
    host.classList.toggle('scrolling', scrollable);
    // Solo se cambia davvero: assegnare scrollTop emette un evento `scroll`.
    if (scrollable && host.scrollTop !== host.scrollHeight) host.scrollTop = host.scrollHeight;
  }

  // API per gli altri avvisi in pagina ancorati allo stesso angolo: li aggancia
  // allo stack invece che direttamente al documento.
  // Tutto ciò che entra nella pila risponde al tasto destro col suo menu (regola in avvisiTempo.js):
  // `chiudi` e `azioni` li dà chi lo mostra; senza, «Chiudi» lo toglie dalla pila.
  function mountToast(el, opts = {}) {
    if (!el) return el;
    if (opts.sticky) el.dataset.snSticky = '1';
    global.SN_AVVISI.chiudibile(el, opts.chiudi || (() => unmountToast(el)), opts.azioni);
    aggiungiX(el);
    tempi().segui(el);
    const host = toastHost();
    host.appendChild(el);
    if (el.dataset.snModale) sopraLoSchermoIntero(host);
    // Nello strato alto un avviso nuovo sale sopra ciò che vi è entrato dopo la pila (il QR), mai sopra il menu aperto.
    try { if (!pilaSottoMenu && host.matches(':popover-open')) { host.hidePopover(); host.showPopover(); } } catch (_) {}
    tempi().ripulisci();
    coda().disponi();
    syncToastOverflow();
    return el;
  }

  // La X di ogni avviso della pila (#1677) chiama la chiusura registrata in quel momento, la stessa del «Chiudi» del
  // tasto destro: chi la registra dopo il montaggio (showToast) vale anche qui. Il clic finto del sito non chiude.
  function aggiungiX(el) {
    // Un avviso che è tutto un tasto (la pill della dettatura: premerla è chiuderla) non ne contiene un altro.
    if (el.tagName === 'BUTTON' || el.querySelector(':scope > .sn-toast-x')) return;
    const x = document.createElement('button');
    x.type = 'button';
    // Il segno lo disegna il CSS: nel testo dell'avviso (letto, copiato, controllato) una × in coda non c'entra.
    x.className = 'sn-toast-x';
    x.title = I18n.t('popup_close');
    x.setAttribute('aria-label', I18n.t('popup_close'));
    x.addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); });
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const vero = global.SN_FILO_UI?.veroONostro ? global.SN_FILO_UI.veroONostro(e) : e.isTrusted;
      if (!vero) return;
      const reg = global.SN_AVVISI.avvisoSotto(el);
      if (reg) reg.chiudi(); else unmountToast(el);
    });
    el.appendChild(x);
  }

  // Da chiamare quando un elemento agganciato esce di scena: rimuove e
  // ricalcola l'overflow dello stack.
  function unmountToast(el) {
    try { el?.remove(); } catch (_) {}
    if (el) tempi().lascia(el);
    if (el && el.dataset.snModale && toastHostEl) sopraLoSchermoIntero(toastHostEl);
    coda().disponi();
    syncToastOverflow();
  }

  // Il tempo di un avviso agganciato alla pila: in scala con la durata delle Preferenze, fermo col
  // puntatore sopra. `ms` è quello che vale con la durata standard; 0 = resta finché non lo si chiude.
  // `deveScadere`: alla scadenza succede qualcosa (si chiude la scheda), e la durata 0 non lo rimanda per sempre.
  function tempoAvviso(ms, onScade, { deveScadere = false, pulsante = false, testo, azioni } = {}) {
    const d = global.SN_AVVISI.durata(ms, { pulsante, testo, azioni });
    return tempi().avvia(d || (deveScadere ? ms : 0), onScade);
  }

  // ----------------------------------------------------------------
  // Toast (per feedback brevi)
  // ----------------------------------------------------------------
  // `duration: 0` = il toast resta finché non lo chiude il chiamante (operazioni
  // lunghe: l'avviso "sto lavorando" deve durare quanto il lavoro). Ritorna
  // sempre un handle con close(), così chi mostra un avviso di avanzamento può
  // sostituirlo con l'esito invece di impilarci sopra un secondo riquadro.
  // `rimedio`: la risposta d'errore dell'IPC (o l'errore ricomposto) di una frase che nomina dove si rimedia; l'avviso
  // porta il tasto per andarci (#663) e resta abbastanza da arrivarci col puntatore, che lo ferma.
  const DURATA_CON_RIMEDIO_MS = 15000;
  function showToast(text, opts = {}) {
    const t = document.createElement('div');
    t.className = 'sn-toast';
    t.textContent = text;
    const pagina = opts.rimedio ? paginaDelRimedio(opts.rimedio) : null;
    let closed = false;
    let tempo = null;
    mountToast(t);
    requestAnimationFrame(() => t.classList.add('sn-toast-visible'));
    const close = () => {
      if (closed) return;
      closed = true;
      if (tempo) { tempo.annulla(); tempo = null; }
      // Marcato in uscita: lascia subito il posto a chi aspettava oltre il tetto.
      t.dataset.snClosing = '1';
      t.classList.remove('sn-toast-visible');
      coda().disponi();
      setTimeout(() => unmountToast(t), self.SN_THEME_TOKENS?.motionMs(250) ?? 250);
    };
    // Sotto il puntatore il toast prende i clic: chiuderlo è la risposta, e l'unica strada con la durata a 0.
    // Chi ne sta selezionando il testo non lo perde.
    t.addEventListener('click', () => {
      const sel = t.ownerDocument.getSelection && t.ownerDocument.getSelection();
      if (sel && !sel.isCollapsed && t.contains(sel.anchorNode)) return;
      close();
    });
    let azioni;
    let durata = opts.duration === 0 ? 0 : (opts.duration || global.SN_AVVISI.CONFERMA_MS);
    if (pagina) {
      mostraRimedio(t, opts.rimedio, { dopo: close });
      // Dal tasto destro sull'avviso la stessa strada: il clic che il menu girerebbe al tasto non è vero.
      const tasto = tastoDelRimedio(pagina);
      azioni = [{ label: tasto.label, fn: () => { tasto.fa(); close(); } }];
      if (durata) durata = Math.max(durata, DURATA_CON_RIMEDIO_MS);
    }
    // `segnala`: la segnalazione già scritta da Filo (#1478). Un avviso che dice «Segnalalo» porta il tasto per farlo.
    const segnala = typeof opts.segnala === 'string' && opts.segnala.trim() && global.SN_FEEDBACK_UI ? opts.segnala : '';
    // `azione`: { etichetta, fa } di chi mostra l'avviso (la foto copiata coi dati che si leggono ancora, #3489).
    const tasti = [];
    if (opts.azione && typeof opts.azione.fa === 'function') tasti.push({ label: String(opts.azione.etichetta || ''), fa: opts.azione.fa });
    if (segnala) tasti.push({ label: I18n.t('toast_segnala'), fa: () => { try { global.SN_FEEDBACK_UI?.open({ testo: segnala }); } catch (_) {} } });
    for (const { label, fa } of tasti) {
      const apri = () => { close(); fa(); };
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-msg-rimedio';
      btn.textContent = label;
      btn.addEventListener('click', (e) => {
        const vero = global.SN_FILO_UI?.veroONostro ? global.SN_FILO_UI.veroONostro(e) : e.isTrusted;
        if (!vero) return;
        e.stopPropagation();
        apri();
      });
      t.appendChild(btn);
      azioni = [...(azioni || []), { label, fn: apri }];
      if (durata) durata = Math.max(durata, DURATA_CON_RIMEDIO_MS);
    }
    global.SN_AVVISI.chiudibile(t, close, azioni);
    const avvia = () => tempoAvviso(durata, close, { pulsante: !!azioni, testo: text, azioni });
    tempo = avvia();
    // Dietro il «+N» il tempo è fermo, e parte intero quando l'avviso entra.
    global.SN_AVVISI.attesa(t, {
      ferma: () => { if (tempo) { tempo.annulla(); tempo = null; } },
      riparti: () => { if (closed) return; if (tempo) tempo.annulla(); tempo = avvia(); },
    });
    return { close, el: t };
  }

  // Un errore dell'AI detto con un avviso (le strade senza un riquadro dove scriverlo): frase e tasto insieme.
  function avvisoErrore(res, opts = {}) {
    conta({ misura: 'errore-modello', code: String((res && (res.code || res.errorCode)) || ''), status: Number(res && res.status) || 0 });
    return showToast(frasePerLUtente(res), { duration: 9000, ...opts, rimedio: res });
  }

  // Un avviso d'errore per chiave del testo: chi lo vede lo legge tradotto, i contatori ne sanno la chiave e basta (#1461).
  function toastErrore(chiave, opts = {}, ...args) {
    conta({ misura: 'avviso', chiave: String(chiave || '') });
    return showToast(I18n.t(chiave, ...args), opts);
  }

  // Un gesto contato dove la persona lo fa (#1461): solo nomi da elenchi chiusi e numeri, li controlla il main.
  function conta(evento) {
    if (evento.misura === 'avviso' || evento.misura === 'errore-modello') { try { global.SN_MOTO.errore(); } catch (_) {} }
    try {
      const r = chrome.runtime.sendMessage({ ...evento, type: MSG.CONTATORI_EVENTO });
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch (_) {}
  }

  // Disfare nel campo che Filo ha appena cambiato (una correzione, una riscrittura) si conta col tempo passato, e il
  // main decide se era «subito dopo» (#1461). Si ascolta l'annullo e non il tasto: su Mac Cmd+Z lo prende il menu.
  let ultimaModifica = null;
  function modificaDiFilo(el, tipo) { ultimaModifica = el ? { el, tipo, t: Date.now() } : null; }
  // Chi scrive dopo la modifica di Filo, col suo Ctrl+Z disfa prima quello che ha scritto lui: non è un annullo di Filo.
  document.addEventListener('input', (e) => {
    const m = ultimaModifica;
    if (!m || !e.isTrusted) return;
    const qui = (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target;
    if (qui !== m.el && !(m.el.contains && m.el.contains(qui))) return;
    ultimaModifica = null;
    if (e.inputType === 'historyUndo') conta({ misura: 'annullato', tipo: m.tipo, msDopo: Date.now() - m.t });
  }, true);

  // close API legacy: chiude il topmost (compatibilità con codice che chiamava SN_POPUP.close())
  function close() { closeTopmost(); }

  // «Riprova» anche dal tasto destro sulla risposta fallita (#2750), sulle pagine di Filo: sui siti il menu non legge
  // le voci della pagina, e resta il tasto a schermo.
  function vociRiprova(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const w = el && el.closest ? el.closest('.sn-msg-error') : null;
    const A = global.SN_AZIONI_MESSAGGIO;
    return w && A && typeof w._riprova === 'function' ?[A.voceRiprova(w, w._riprova)] : [];
  }
  global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
  if (!global.SN_VOCI_PAGINA.includes(vociRiprova)) global.SN_VOCI_PAGINA.push(vociRiprova);

  global.SN_POPUP = {
    toastErrore,
    conta,
    modificaDiFilo,
    openStreaming,
    notaRipiego, ripiegoMostrato, notaInterrotta,
    close,
    closeTopmost,
    showToast,
    mountToast,
    unmountToast,
    sottoIlMenu,
    menuInUnRiquadro,
    accantoAllAiuto,
    tempoAvviso,
    attachZoomCompensation,
    renderMarkdown,
    resolveCalcMarkers,
    registerStack,
    autoGrow,
    riquadro,
    togliRiquadro,
    apriCollegamento,
    scaricaCollegamento,
    frasePerLUtente,
    mostraRimedio,
    tastoDelRimedio,
    scriviErrore,
    avvisoErrore,
    // C'è un riquadro aperto adesso? Lo chiede content.js per decidere di chi
    // è l'Esc quando si è a tutto schermo (#514).
    hasOpen: () => popups.length > 0,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
