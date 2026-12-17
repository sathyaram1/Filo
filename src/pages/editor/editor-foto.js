// Una foto del documento scelta con un clic porta nel pannello di destra gli strumenti della foto (#2347); fuori dalla
// foto tornano quelli dell'Editor. Le modifiche vanno nella foto del documento; finché la pagina è aperta la storia resta,
// anche lasciandola e riprendendola. Il ritocco: src/shared/fotoRitocco.js.

(function (global) {
  'use strict';

  // opts: { docEl, pannello, editor: { elementi, extra } (com'era il pannello dell'Editor), segnaCambio(), avviso(t), nome() }
  function init(opts) {
    const FR = global.SN_FOTO_RITOCCO;
    const { docEl, pannello } = opts;
    if (!FR || !docEl || !pannello || typeof pannello.cambiaApp !== 'function') return null;
    const sessioni = new WeakMap();
    let scelta = null;
    let sess = null;

    function lascia() {
      if (!scelta) return;
      const img = scelta;
      scelta = null;
      img.classList.remove('ed-foto-scelta');
      if (sess) sess.sospendi();
      sess = null;
      if (pannello.app !== 'editor') pannello.cambiaApp('editor', opts.editor.elementi, opts.editor.extra);
    }

    function scegli(img) {
      if (scelta === img) return;
      if (scelta) lascia();
      scelta = img;
      img.classList.add('ed-foto-scelta');
      let s = sessioni.get(img);
      if (s && !s.chiusa()) s.riprendi();
      else {
        // L'originale della sessione è la foto come stava nel documento quando la si è presa in mano.
        const originale = img.dataset.fotoSalvata || img.getAttribute('src') || '';
        s = FR.sessione({
          src: originale,
          nome: img.getAttribute('alt') || (opts.nome ? opts.nome() : ''),
          avviso: opts.avviso,
          bersaglio: () => img,
          mostra: (url) => {
            const voluto = url || originale;
            if (img.getAttribute('src') !== voluto) img.src = voluto;
          },
          salvaQui: (dataUrl, { originale: tornata }) => {
            if (!img.isConnected) return;
            const nuovo = tornata ? originale : dataUrl;
            if (img.dataset.fotoSalvata === nuovo) return;
            img.dataset.fotoSalvata = nuovo;
            opts.segnaCambio();
          },
        });
        sessioni.set(img, s);
      }
      sess = s;
      pannello.cambiaApp('foto', FR.elementi(), {
        appartiene: (t) => FR.appartiene(t) || (opts.editor.extra.appartiene ? opts.editor.extra.appartiene(t) : false),
        riquadroAperto: () => !!(sess && sess.ritaglio()),
        suCambio: () => {},
        mossa: () => {},
      });
    }

    docEl.addEventListener('click', (e) => {
      const img = e.target && e.target.closest ? e.target.closest('img') : null;
      if (img && docEl.contains(img)) scegli(img);
    });
    // «Modifica» dal tasto destro sulla foto: si sceglie e gli strumenti si aprono qui, la modifica resta nel documento.
    docEl.addEventListener('filo-ritocca', (e) => {
      const img = e.target;
      if (!img || img.tagName !== 'IMG' || !docEl.contains(img)) return;
      e.preventDefault();
      scegli(img);
      pannello.apri('tasto');
    });
    // Un clic altrove nel foglio, o una battuta, lasciano la foto: gli strumenti tornano quelli del testo.
    document.addEventListener('mousedown', (e) => {
      if (!scelta || e.button !== 0) return;
      const t = e.target;
      if (t === scelta) return;
      if (t && t.closest && t.closest('.pd-pannello, .pd-striscia, .fr-ritaglio, .sn-menu, .pd-menu, .sn-sidebar')) return;
      lascia();
    }, true);
    docEl.addEventListener('keydown', (e) => {
      if (!scelta || e.ctrlKey || e.metaKey || e.altKey || /^(Shift|Control|Alt|Meta|Escape)$/.test(e.key)) return;
      lascia();
    });
    // La foto se ne va dal documento (cancellata, documento cambiato): niente strumenti per una foto che non c'è.
    new MutationObserver(() => { if (scelta && !scelta.isConnected) lascia(); }).observe(docEl, { childList: true, subtree: true });

    return { scegli, lascia, scelta: () => scelta, sessione: () => sess };
  }

  global.SN_EDITOR_FOTO = Object.freeze({ init });
})(typeof globalThis !== 'undefined' ? globalThis : this);
