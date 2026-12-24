// L'anteprima al passaggio su un'icona del tasto destro (#2556): l'effetto se si può mostrare e togliere, se no il posto
// (il contorno dell'oggetto, il punto dove nascerà la scheda), se no niente. Disegna sopra la pagina e non la cambia mai:
// nel documento di un sito non entra niente (#1056). Principio: filo_design.txt § hover.

(function (global) {
  'use strict';

  // I verbi che levano la cosa dalla vista: un velo del colore della pagina la sbiadisce, il testo tagliato diventa grigio.
  const SBIADISCONO = new Set(['cut', 'hide', 'hideBox', 'remove', 'delete']);
  const COLORE = /^(rgba?\([\d\s.,%/]+\)|#[\da-f]{6})$/i;

  function crea({ monta }) {
    let segni = [];
    let timer = null;
    let accesa = true;
    let ms = 0;
    let sfondo = '';
    let posto = null;
    let postoAcceso = false;

    function togli() {
      for (const el of segni) { try { el.remove(); } catch (_) {} }
      segni = [];
      if (postoAcceso) { postoAcceso = false; try { posto?.(false); } catch (_) {} }
    }
    // `rects`: { x, y, w, h } in px della finestra dove sta il menu. Più rettangoli per una selezione su più righe.
    const validi = (rects) => (Array.isArray(rects) ? rects : [])
      .filter((r) => r && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w > 0 && r.h > 0).slice(0, 40);
    function pezzo(classe, r, bordo, dentro) {
      const el = document.createElement('div');
      el.className = classe;
      el.style.left = `${r.x - bordo}px`;
      el.style.top = `${r.y - bordo}px`;
      el.style.width = `${r.w + bordo * 2}px`;
      el.style.height = `${r.h + bordo * 2}px`;
      if (dentro) { dentro.appendChild(el); return; }
      global.SN_FILO_UI?.mark(el);
      el.setAttribute('aria-hidden', 'true');
      monta(el);
      segni.push(el);
    }
    function mostra(it) {
      togli();
      const rr = validi(it.bersaglio);
      if (rr.length && SBIADISCONO.has(it.verbo) && COLORE.test(sfondo)) {
        // Un velo solo per tutti i pezzi: dove due si toccano non deve sbiadire il doppio.
        const velo = document.createElement('div');
        velo.className = 'sn-menu-velo';
        velo.dataset.snEffetto = it.verbo;
        velo.setAttribute('aria-hidden', 'true');
        velo.style.setProperty('--sn-velo', sfondo);
        global.SN_FILO_UI?.mark(velo);
        for (const r of rr) pezzo('sn-menu-velo-pezzo', r, 1, velo);
        monta(velo);
        segni.push(velo);
        return;
      }
      for (const r of rr) pezzo('sn-menu-bersaglio', r, 2);
      if (it.schedaNuova && posto) { postoAcceso = true; try { posto(true); } catch (_) {} }
    }
    function via() {
      clearTimeout(timer);
      timer = null;
      togli();
    }
    return {
      // Il ritardo evita che la pagina lampeggi mentre il puntatore attraversa le icone.
      passa(it) {
        via();
        if (!accesa || !it || it.disabled) return;
        if (!(ms > 0)) { mostra(it); return; }
        timer = setTimeout(() => mostra(it), ms);
      },
      via,
      imposta(a = {}) { accesa = a.accesa !== false; ms = Number(a.ms) || 0; sfondo = String(a.sfondo || ''); },
      setPosto(fn) { posto = typeof fn === 'function' ? fn : null; },
    };
  }

  global.SN_ANTEPRIMA_ICONA = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : self);
