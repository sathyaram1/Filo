// I riquadri della stessa origine che non hanno ancora il loro documento. Toccarne uno da fuori (contentWindow,
// contentDocument, uno script nel suo mondo isolato) gli toglie il preload, e dentro Filo sparisce (#1560).
// Chi tocca un riquadro passa da qui. Regole: patterns/riquadri-incorporati-iframe-filo-gira-anche-li.md.

(function (global) {
  'use strict';
  // Rieseguito coi content script dopo il document_start: il conto è già partito e non si azzera.
  if (global.SN_RIQUADRI_IN_ARRIVO) return;

  const eRiquadro = (n) => !!n && (n.localName === 'iframe' || n.localName === 'frame');
  // Ospitato da una pagina d'estensione, non da un sito: nessuno ascolta, e dal riquadro interno del visore PDF un
  // postMessage al padre è vietato, Chromium uccide il processo della scheda (#2459).
  const ospiteEstensione = (win) => {
    try { return /^chrome-extension:/i.test(String(win.location.ancestorOrigins[0] || '')); } catch (_) { return false; }
  };

  function origineDi(doc) {
    try { const o = new URL(doc.URL).origin; if (o !== 'null') return o; } catch (_) {}
    try { return new URL(doc.baseURI).origin; } catch (_) { return ''; }
  }

  // L'indirizzo a rischio, o ''. Solo uno della stessa origine eredita la finestra del documento vuoto iniziale, e con
  // lei il mondo di Filo creato dal tocco: d'altra origine il riquadro riparte da capo e il preload gira lo stesso.
  // srcdoc è della pagina e il preload ci entra (#1057.4); vuoto e about: la pagina li riempie da sé, senza preload.
  function indirizzo(f) {
    if (f.localName === 'iframe' && f.hasAttribute('srcdoc')) return 'srcdoc:' + f.getAttribute('srcdoc');
    const src = String(f.getAttribute('src') || '').trim();
    if (!src || /^about:/i.test(src)) return '';
    try {
      const doc = f.ownerDocument;
      const u = new URL(src, doc.baseURI);
      return u.origin === origineDi(doc) ? u.href : '';
    } catch (_) { return ''; }
  }

  // Il documento di cui si conoscono gli arrivi: quello del preload che ha chiamato `osserva`, dal document_start.
  let stato = null;

  const chiusa = (w) => { try { return w.closed === true; } catch (_) { return false; } };

  // Un riquadro è arrivato quando il suo preload è partito (lo dice lui, con la sua finestra) o al suo load. Tolto dalla
  // pagina perde la finestra, che si chiude: rimesso altrove ricarica da capo, ed è di nuovo in arrivo anche dove nessun
  // osservatore lo vede spostarsi (da e fra radici ombra, #798.8). La finestra si guarda, non si chiede all'elemento.
  function arrivato(f, w) {
    if (!stato || !eRiquadro(f)) return;
    const prima = stato.arrivatoA.get(f);
    if (!w && prima && prima.w && !chiusa(prima.w)) w = prima.w;
    stato.arrivatoA.set(f, { a: indirizzo(f), w: w || null });
    ricorda(f);
  }

  // Le radici ombra dove si è visto un riquadro: chi tocca alla cieca le guarda come il documento.
  function ricorda(f) {
    try {
      const r = f.getRootNode();
      if (!r || r === stato.doc || r.nodeType !== 11 || stato.radiciViste.has(r)) return;
      stato.radiciViste.add(r);
      stato.radici.push(new WeakRef(r));
    } catch (_) {}
  }

  function osserva(win) {
    if (stato || !win || !win.document) return;
    stato = { doc: win.document, arrivatoA: new WeakMap(), caricati: new WeakSet(), radici: [], radiciViste: new WeakSet() };
    win.addEventListener('load', (e) => arrivato(e.target), true);
    // Il load di un elemento non sale alla finestra: chi vuole sapere se un riquadro ha finito lo ascolta sul documento.
    try { win.document.addEventListener('load', (e) => { if (eRiquadro(e.target)) stato.caricati.add(e.target); }, true); } catch (_) {}
    // Tolto o rimesso nella pagina, un riquadro ricarica da capo: l'arrivo di prima non vale più.
    const riparte = (n) => {
      if (n.nodeType !== 1) return;
      if (eRiquadro(n)) { stato.arrivatoA.delete(n); stato.caricati.delete(n); }
      else if (n.firstElementChild) {
        for (const f of n.getElementsByTagName('iframe')) { stato.arrivatoA.delete(f); stato.caricati.delete(f); }
      }
    };
    try {
      new win.MutationObserver((giri) => {
        for (const g of giri) {
          for (const n of g.addedNodes) riparte(n);
          for (const n of g.removedNodes) riparte(n);
        }
      }).observe(win.document, { childList: true, subtree: true });
    } catch (_) {}
    // Questo documento è arrivato: chi lo ospita, se è della stessa origine, da adesso lo può toccare.
    try {
      const el = win.frameElement;
      const su = el && win.parent && win.parent.SN_RIQUADRI_IN_ARRIVO;
      if (su && su !== API && typeof su.arrivato === 'function') su.arrivato(el, win);
    } catch (_) {}
    // Il load di un riquadro dentro un componente del sito non esce dal componente: lo dice il riquadro stesso, a
    // caricamento finito, e chi lo ospita lo cerca nei componenti aperti (#1290.2).
    try {
      win.addEventListener('load', (e) => {
        if (e.target !== win.document || win.parent === win || ospiteEstensione(win)) return;
        try { win.parent.postMessage({ filoRiquadroCaricato: 1 }, '*'); } catch (_) {}
      });
      win.addEventListener('message', (e) => {
        if (!e || !e.data || e.data.filoRiquadroCaricato !== 1 || !e.source) return;
        const f = riquadroInOmbra(e.source);
        if (f) stato.caricati.add(f);
      });
    } catch (_) {}
  }

  // Il riquadro di questo documento, dentro un componente aperto, la cui finestra è `w`. Uno della stessa origine si
  // riconosce da `frameElement`; degli altri si chiede la finestra, che d'altra origine non toglie il preload (#1560).
  function riquadroInOmbra(w) {
    try {
      const el = w.frameElement;
      if (eRiquadro(el)) return el.ownerDocument === stato.doc && el.getRootNode() !== stato.doc ? el : null;
    } catch (_) {}
    const radici = [];
    try { for (const el of stato.doc.querySelectorAll('*')) if (el.shadowRoot) radici.push(el.shadowRoot); } catch (_) { return null; }
    while (radici.length) {
      const r = radici.pop();
      let tutti = [];
      try { tutti = r.querySelectorAll('*'); } catch (_) { continue; }
      for (const el of tutti) {
        if (el.shadowRoot) radici.push(el.shadowRoot);
        if (!eRiquadro(el) || indirizzo(el)) continue;
        try { if (el.contentWindow === w) return el; } catch (_) {}
      }
    }
    return null;
  }

  function inArrivo(f) {
    if (!eRiquadro(f)) return false;
    const a = indirizzo(f);
    const doc = f.ownerDocument;
    if (!a || !doc) return false;
    if (stato && doc === stato.doc) {
      // In una radice ombra il load non arriva alla finestra: lì arriva solo chi l'ha detto lui.
      ricorda(f);
      const r = stato.arrivatoA.get(f);
      return !r || r.a !== a || (!!r.w && chiusa(r.w));
    }
    // Un riquadro di un documento più sotto: lo sa il Filo di quel documento, se ne ha uno.
    let altro = null;
    try {
      const w = doc.defaultView;
      altro = w && w !== global ? w.SN_RIQUADRI_IN_ARRIVO : null;
    } catch (_) { altro = null; }
    return !!(altro && altro !== API && typeof altro.inArrivo === 'function' && altro.inArrivo(f));
  }

  // Il riquadro ha finito di caricarsi (immagini e script compresi) dall'ultima volta che è entrato nella pagina; dentro
  // un componente lo sa da quando l'ha detto lui. null se da qui non si sa: un documento più sotto ha il suo Filo.
  function caricato(f) {
    if (!stato || !eRiquadro(f) || f.ownerDocument !== stato.doc) return null;
    return stato.caricati.has(f);
  }

  // Anche più sotto: chi tocca alla cieca (uno script in ogni frame figlio) raggiunge pure i riquadri dei riquadri.
  function qualcunoInArrivo() {
    if (!stato) return false;
    const tutti = [...stato.doc.querySelectorAll('iframe, frame')];
    stato.radici = stato.radici.filter((ref) => {
      const r = ref.deref();
      if (!r) return false;
      try { if (r.host && r.host.isConnected) tutti.push(...r.querySelectorAll('iframe, frame')); } catch (_) {}
      return true;
    });
    for (const f of tutti) {
      if (inArrivo(f)) return true;
      try {
        const sotto = finestra(f)?.SN_RIQUADRI_IN_ARRIVO;
        if (sotto && sotto !== API && sotto.qualcunoInArrivo()) return true;
      } catch (_) {}
    }
    return false;
  }

  function finestra(f) {
    if (!eRiquadro(f) || inArrivo(f)) return null;
    try { return f.contentWindow || null; } catch (_) { return null; }
  }

  function documento(f) {
    if (!eRiquadro(f) || inArrivo(f)) return null;
    try { return f.contentDocument || null; } catch (_) { return null; }
  }

  // Il riquadro di `radice` la cui finestra è `w`, cioè chi ha mandato un messaggio. Uno in arrivo non ha ancora
  // scritto niente, quindi si salta senza perdere nessuno; della stessa origine lo dice già `frameElement`.
  function riquadroDi(w, radice) {
    if (!w || !radice) return null;
    try {
      const el = w.frameElement;
      if (eRiquadro(el) && radice.contains(el)) return el;
    } catch (_) {}
    let tutti = [];
    try { tutti = radice.querySelectorAll('iframe, frame'); } catch (_) { return null; }
    for (const f of tutti) if (finestra(f) === w) return f;
    return null;
  }

  const API = { osserva, arrivato, inArrivo, caricato, qualcunoInArrivo, finestra, documento, riquadroDi };
  global.SN_RIQUADRI_IN_ARRIVO = API;
})(typeof globalThis !== 'undefined' ? globalThis : self);
