// Il campo di «Valuta» (#1449): un elemento, o tutti i blocchi di un editor dove ogni paragrafo è un campo a sé
// (#1449.1). Chi valuta legge, corregge e segue il campo da qui; un elemento solo lo tratta spellcheck.js.

(function (global) {
  'use strict';
  if (global.SN_CAMPO_VALUTATO) return;

  const SC = () => global.SN_SPELLCHECK;
  const Pezzo = global.SN_PEZZO_NEL_TESTO;
  const ASCOLTO_MS = 200;

  // ---------- Quali blocchi fanno un testo solo ----------

  // Gli editor a blocchi riconosciuti per nome: lì fra due paragrafi può stare anche del testo che non si scrive (un
  // riquadro incorporato, una didascalia). Altrove due campi vicini sono un testo solo se si vedono come tale.
  const EDITOR = '.block-editor-block-list__layout.is-root-container, .notion-page-content, .codex-editor__redactor';
  const ATTREZZI = '[role="toolbar"], [role="menu"], [role="tooltip"], [role="dialog"], [aria-hidden="true"], script, style, template, noscript';
  const CONTROLLI = 'input:not([type="hidden"]), textarea, select';
  const PASSI_MAX = 4000;

  const vede = (el) => typeof el.checkVisibility !== 'function' || el.checkVisibility({ visibilityProperty: true });
  const vista = (el) => el.ownerDocument.defaultView || window;

  // Le radici modificabili della pagina di `el`, in ordine; una che ne contiene un'altra è il contenitore, non un blocco.
  function radici(el) {
    const tutte = Array.from(el.getRootNode().querySelectorAll('[contenteditable]')).filter((x) => x.isContentEditable
      && !(x.parentElement && x.parentElement.isContentEditable) && !global.SN_FILO_UI?.inside?.(x));
    return tutte.filter((x) => !tutte.some((y) => y !== x && x.contains(y)));
  }

  // Fra i due non c'è niente che li separi: un'etichetta, un pulsante col nome, una casella. Un numero d'elenco no.
  function nienteInMezzo(a, b) {
    let passi = 0;
    const salta = (n) => { while (n && !n.nextSibling) n = n.parentNode; return n && n.nextSibling; };
    for (let n = salta(a); n; ) {
      if (n === b) return true;
      if (++passi > PASSI_MAX) return false;
      if (n.nodeType === 3 && /\p{L}/u.test(n.nodeValue)) return false;
      if (n.nodeType === 1 && !n.contains(b)) {
        if (n.matches(ATTREZZI) || !vede(n)) { n = salta(n); continue; }
        if (n.matches(CONTROLLI)) return false;
      }
      n = n.firstChild || salta(n);
    }
    return false;
  }

  // Un campo di un modulo si vede come un riquadro suo, il bordo su di lui o su chi lo avvolge; un paragrafo no.
  function incorniciato(el, altro) {
    for (let x = el; x && !x.contains(altro); x = x.parentElement) {
      const s = vista(el).getComputedStyle(x);
      const lati = ['Top', 'Right', 'Bottom', 'Left'].filter((l) => parseFloat(s[`border${l}Width`]) > 0 && s[`border${l}Style`] !== 'none');
      if (lati.length >= 3) return true;
    }
    return false;
  }

  function stessoTesto(a, b) {
    if (!vede(a) || !vede(b)) return false;
    const editor = a.closest(EDITOR);
    if (editor && editor === b.closest(EDITOR)) return true;
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    const comune = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
    if (!(comune >= Math.min(ra.width, rb.width) / 2) || rb.top < ra.top + ra.height / 2) return false;
    return !incorniciato(a, b) && !incorniciato(b, a) && nienteInMezzo(a, b);
  }

  // I blocchi da `i` a `f`, allargati finché il vicino è dello stesso testo.
  function allarga(tutti, i, f) {
    while (i > 0 && stessoTesto(tutti[i - 1], tutti[i])) i--;
    while (f < tutti.length - 1 && stessoTesto(tutti[f], tutti[f + 1])) f++;
    return tutti.slice(i, f + 1);
  }

  // Il campo da valutare a partire da un elemento: lui, o l'insieme dei blocchi di cui fa parte.
  function da(el) {
    if (!el || !el.isContentEditable) return el;
    let blocchi = [];
    try {
      const tutti = radici(el);
      const i = tutti.indexOf(el);
      if (i >= 0) blocchi = allarga(tutti, i, i);
    } catch (_) { return el; }
    if (blocchi.length < 2) return el;
    // Chi scrive aggiunge e toglie blocchi, e l'editor li ridisegna: a ogni lettura si riparte da quelli rimasti. Quello
    // che sta fra loro resta del testo anche se intanto un pannello del sito si è messo in mezzo.
    const adesso = () => {
      const vivo = blocchi.find((b) => b.isConnected);
      if (!vivo) return [];
      const tutti = radici(vivo);
      const dove = blocchi.map((b) => tutti.indexOf(b)).filter((i) => i >= 0);
      if (dove.length) blocchi = allarga(tutti, Math.min(...dove), Math.max(...dove));
      return blocchi.filter((b) => b.isConnected);
    };
    return {
      blocchi: adesso,
      get isConnected() { return blocchi.some((b) => b.isConnected); },
      get textContent() { return blocchi.map((b) => b.textContent).join('\n'); },
      focus: (o) => el.focus(o),
    };
  }
  const aBlocchi = (campo) => !!(campo && typeof campo.blocchi === 'function');

  // ---------- Leggere e correggere ----------

  // Ogni blocco è una riga del testo: `da` è dove comincia.
  function righe(campo) {
    let pos = 0;
    return campo.blocchi().map((el) => {
      const testo = String(SC()?.testoDelCampo?.(el) || '');
      const r = { el, testo, da: pos, a: pos + testo.length };
      pos = r.a + 1;
      return r;
    });
  }

  function testo(campo) {
    if (!aBlocchi(campo)) return String(SC()?.testoDelCampo?.(campo) || '');
    return righe(campo).map((r) => r.testo).join('\n');
  }

  // Come in spellcheck.js: { dove } del pezzo nuovo, { manca }, { fermo }; e { fraBlocchi } se il pezzo ne tocca più d'uno.
  async function sostituisci(campo, prima, dopo, vicinoA = 0) {
    if (!SC() || !campo || !campo.isConnected) return { sparito: true };
    if (!aBlocchi(campo)) return SC().sostituisciNelCampo(campo, prima, dopo, vicinoA);
    const tutte = righe(campo);
    const p = prima ? Pezzo.cerca(tutte.map((r) => r.testo).join('\n'), String(prima), vicinoA) : null;
    if (!p) return { manca: true };
    const r = tutte.find((x) => p.start >= x.da && p.end <= x.a);
    if (!r) return { fraBlocchi: true };
    const esito = await SC().sostituisciNelCampo(r.el, prima, dopo, p.start - r.da);
    return Number.isInteger(esito.dove) ? { ...esito, dove: esito.dove + r.da } : esito;
  }

  async function rimetti(campo, pezzo, sx, dx, vicinoA = 0) {
    if (!SC() || !campo || !campo.isConnected) return { sparito: true };
    if (!aBlocchi(campo)) return SC().rimettiNelCampo(campo, pezzo, sx, dx, vicinoA);
    const tutte = righe(campo);
    const p = Pezzo.postoFra(tutte.map((r) => r.testo).join('\n'), sx, dx, vicinoA);
    const r = p < 0 ? null : tutte.find((x) => p >= x.da && p <= x.a);
    if (!r) return { manca: true };
    const qui = p - r.da;
    const esito = await SC().rimettiNelCampo(r.el, pezzo, sx.slice(sx.length - Math.min(sx.length, qui)), dx.slice(0, r.testo.length - qui), qui);
    return Number.isInteger(esito.dove) ? { ...esito, dove: esito.dove + r.da } : esito;
  }

  // ---------- Seguire ----------

  // `suCambio` dopo ogni cambio del testo, di chiunque sia: una mano, Ctrl+Z, il sito. Una casella riscritta dal sito
  // non lo dice a nessuno: chi mostra uno stato lo rilegge anche al passaggio del puntatore. Torna chi smette.
  function segui(campo, suCambio) {
    let nodo = campo;
    if (aBlocchi(campo)) {
      const b = campo.blocchi();
      for (nodo = b[0]; nodo && !b.every((x) => nodo.contains(x)); nodo = nodo.parentNode);
    }
    if (!nodo || !nodo.addEventListener) return () => {};
    let timer = null;
    const cambio = () => { if (!timer) timer = setTimeout(() => { timer = null; suCambio(); }, ASCOLTO_MS); };
    nodo.addEventListener('input', cambio, true);
    let osserva = null;
    if (!/^(INPUT|TEXTAREA)$/.test(nodo.tagName || '')) {
      try {
        osserva = new MutationObserver(cambio);
        osserva.observe(nodo, { subtree: true, childList: true, characterData: true });
      } catch (_) { osserva = null; }
    }
    return () => {
      clearTimeout(timer);
      nodo.removeEventListener('input', cambio, true);
      try { osserva?.disconnect(); } catch (_) {}
    };
  }

  global.SN_CAMPO_VALUTATO = { da, aBlocchi, testo, sostituisci, rimetti, segui };
})(typeof globalThis !== 'undefined' ? globalThis : self);
