// Dove sta il pannello dell'Aiuto quando non è nel suo angolo: spostato dall'utente dalla testata, o scostato dal
// bersaglio di un passo. Qualunque strada l'abbia messo lì, resta dentro la finestra anche quando si stringe.

(function (global) {
  'use strict';
  if (global.SN_POSTO_PANNELLO) return;

  const MARGINE = 16;
  // Anche spostato, nell'angolo degli avvisi della barra (carte larghe al più 392px) il pannello sta sopra di
  // loro (--filo-avvisi-barra, #588.5); altrove resta dove l'hanno messo.
  const ANGOLO_PX = 400;

  // `pannello()`: il nodo di adesso, o null. `suSposta()`: il pannello ha lasciato il suo angolo.
  function crea({ pannello, suSposta }) {
    const P = global.SN_PUNTI_FINESTRA;
    // Il posto scelto, in punti della finestra da sinistra e dal basso: il pannello ci torna quando la finestra si
    // riallarga. In px dello stile si traduce solo in `posa`.
    let scelto = null;

    const dentro = (v, max) => Math.min(Math.max(0, max), Math.max(0, v));
    const entro = (el, p) => {
      const { w, h } = P.misura(el);
      return { el, left: dentro(p.left, window.innerWidth - w), bottom: dentro(p.bottom, window.innerHeight - h) };
    };

    function posa(p) {
      const s = p.el.style;
      const z = P.zoom(p.el);
      s.left = `${p.left / z}px`;
      s.right = 'auto';
      s.top = 'auto';
      // Ancorato in basso: quando si riduce, la casella resta dov'è.
      const basso = `${Math.round(p.bottom) / z}px`;
      s.bottom = p.left + P.misura(p.el).w > window.innerWidth - ANGOLO_PX ? `max(${basso}, var(--filo-avvisi-barra, 0px))` : basso;
    }

    function metti(el, left, bottom) {
      scelto = entro(el, { left, bottom });
      posa(scelto);
      if (el.dataset.spostata) return;
      el.dataset.spostata = '1';
      suSposta();
    }

    let presa = null;
    function trascinabile(testata) {
      if (!testata) return;
      testata.classList.add('sn-sidebar-drag');
      testata.addEventListener('mousedown', (e) => {
        const el = pannello();
        if (!el || e.target.closest('button')) return;
        const r = el.getBoundingClientRect();
        presa = { el, x: e.clientX, y: e.clientY, left: r.left, bottom: window.innerHeight - r.bottom };
        metti(el, presa.left, presa.bottom);
        e.preventDefault();
      });
    }

    // Di lato se copre il rettangolo: cambia solo X, il basso resta.
    function scosta(rect) {
      const el = pannello();
      if (!el || !rect) return;
      const r = el.getBoundingClientRect();
      if (rect.right <= r.left || rect.left >= r.right || rect.bottom <= r.top || rect.top >= r.bottom) return;
      const aDestra = (rect.left + rect.right) / 2 > window.innerWidth / 2;
      metti(el, aDestra ? MARGINE : window.innerWidth - P.misura(el).w - MARGINE, scelto && scelto.el === el ? scelto.bottom : MARGINE * P.zoom(el));
    }

    window.addEventListener('mousemove', (e) => {
      if (presa && presa.el === pannello()) metti(presa.el, presa.left + e.clientX - presa.x, presa.bottom - (e.clientY - presa.y));
    });
    window.addEventListener('mouseup', () => { presa = null; });
    function rientra() {
      const el = pannello();
      if (el && scelto && scelto.el === el) posa(entro(el, scelto));
    }
    window.addEventListener('resize', rientra);

    // `rientra` anche quando torna in vista: nascosto non si misurava, e la finestra può essersi stretta intanto.
    return { trascinabile, scosta, rientra };
  }

  global.SN_POSTO_PANNELLO = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : self);
