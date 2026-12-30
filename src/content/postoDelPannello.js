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
    // Il posto scelto, in px da sinistra e dal basso: il pannello ci torna quando la finestra si riallarga.
    let scelto = null;
    const di = (el) => (scelto && scelto.el === el ? scelto : null);

    function riposa() {
      const el = pannello();
      const p = el && di(el);
      if (!p) return;
      const w = el.offsetWidth;
      const left = Math.min(Math.max(0, window.innerWidth - w), Math.max(0, p.left));
      // Ancorato in basso: ridotto, la casella resta dov'è.
      const bottom = Math.round(Math.min(Math.max(0, window.innerHeight - el.offsetHeight), Math.max(0, p.bottom)));
      el.style.left = `${left}px`;
      el.style.right = 'auto';
      el.style.top = 'auto';
      el.style.bottom = left + w > window.innerWidth - ANGOLO_PX ? `max(${bottom}px, var(--filo-avvisi-barra, 0px))` : `${bottom}px`;
    }

    function metti(el, left, bottom) {
      scelto = { el, left, bottom };
      riposa();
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
      metti(el, aDestra ? MARGINE : window.innerWidth - el.offsetWidth - MARGINE, di(el) ? scelto.bottom : MARGINE);
    }

    window.addEventListener('mousemove', (e) => {
      if (presa && presa.el === pannello()) metti(presa.el, presa.left + e.clientX - presa.x, presa.bottom - (e.clientY - presa.y));
    });
    // Lasciato oltre il bordo, il posto scelto è quello che si vede: riallargando la finestra non salta fuori da lì.
    window.addEventListener('mouseup', () => {
      const el = presa && presa.el;
      presa = null;
      if (!el || el !== pannello()) return;
      const r = el.getBoundingClientRect();
      metti(el, r.left, Math.min(scelto.bottom, Math.max(0, window.innerHeight - r.height)));
    });
    window.addEventListener('resize', riposa);

    return { trascinabile, scosta };
  }

  global.SN_POSTO_PANNELLO = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : self);
