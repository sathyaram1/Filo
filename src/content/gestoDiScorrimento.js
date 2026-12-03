// «Questo scorrimento ha davanti un gesto dell'utente che poteva farlo?»: l'unica risposta per il menu del tasto destro
// (resta se scorre Filo, #2798.1) e per l'attività della scheda (lo scorrimento della pagina non è interazione, #1618).
// Non decide altro: chi chiude o conta lo fa da sé. Sentinella: tests/unit/gestoDiScorrimento.test.mjs.

(function (global) {
  'use strict';

  const VALE_MS = 1000;
  const TASTI_CHE_SCORRONO = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Spacebar']);

  function elementoDi(e) {
    let el = null;
    try { const via = typeof e.composedPath === 'function' ? e.composedPath() : null; el = (via && via[0]) || e.target || null; } catch (_) { el = e.target || null; }
    if (el && el.nodeType === 3) el = el.parentElement;
    return el && el.nodeType === 1 ? el : null;
  }

  // Attraversa le ombre: il gesto dentro un componente cade anche nel contenitore che lo ospita.
  function contiene(chi, el) {
    for (let n = el; n; n = n.parentNode || n.host || null) if (n === chi) return true;
    return false;
  }

  // Una pressione scorre solo sulla barra di scorrimento o col tasto centrale: quella su una voce di un menu no.
  function sullaBarra(e, el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return false;
    const doc = el.ownerDocument;
    if (doc && (el === doc.documentElement || el === doc.body)) {
      const radice = doc.documentElement;
      return e.clientX >= radice.clientWidth || e.clientY >= radice.clientHeight;
    }
    if (!(el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)) return false;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left - el.clientLeft;
    const y = e.clientY - r.top - el.clientTop;
    return x >= el.clientWidth || y >= el.clientHeight;
  }

  function crea(ora = () => performance.now()) {
    let gesti = []; // { t, el }: el nullo vale per ogni contenitore (un tasto scorre dove sta il fuoco)
    let pressione = null; // la pressione che sta scorrendo: il trascinamento della barra o della selezione
    const segna = (el) => {
      const t = ora();
      gesti = gesti.filter((g) => t - g.t <= VALE_MS);
      gesti.push({ t, el });
    };
    function suEvento(e) {
      if (!e || e.isTrusted !== true) return;
      const el = elementoDi(e);
      switch (e.type) {
        case 'wheel': case 'touchmove': segna(el); return;
        case 'mousedown':
          pressione = e.button === 1 || (e.button === 0 && sullaBarra(e, el)) ? el : null;
          if (pressione) segna(el);
          // Il trascinamento che seleziona testo fa scorrere da sé il contenitore dove è cominciato.
          else if (e.button === 0) pressione = { selezione: el };
          return;
        case 'mouseup': pressione = null; return;
        case 'mousemove': {
          if (!(e.buttons & 5) || !pressione) return;
          if (pressione.selezione) {
            const s = global.getSelection && global.getSelection();
            if (s && !s.isCollapsed) segna(pressione.selezione);
            return;
          }
          segna(pressione);
          return;
        }
        case 'keydown': {
          // In bolla: i tasti che un menu usa per muoversi fra le voci li ha già fermati lui, e un campo scrive.
          if (e.defaultPrevented || !TASTI_CHE_SCORRONO.has(e.key)) return;
          if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
          segna(null);
          return;
        }
        default:
      }
    }
    function ascolta(target) {
      if (!target || typeof target.addEventListener !== 'function') return;
      const opz = { capture: true, passive: true };
      for (const tipo of ['wheel', 'touchmove', 'mousedown', 'mouseup', 'mousemove']) target.addEventListener(tipo, suEvento, opz);
      target.addEventListener('keydown', suEvento, { passive: true });
    }
    // `chi` è l'elemento che ha scorso (il documento per la pagina); `da`, l'istante dopo il quale il gesto conta.
    function daGesto(chi, da = -Infinity) {
      const t = ora();
      const tuttaLaPagina = !chi || chi.nodeType === 9 || (chi.ownerDocument && (chi === chi.ownerDocument.documentElement || chi === chi.ownerDocument.scrollingElement));
      return gesti.some((g) => g.t > da && t - g.t <= VALE_MS && (!g.el || tuttaLaPagina || contiene(chi, g.el)));
    }
    return { VALE_MS, suEvento, ascolta, daGesto };
  }

  const gesto = crea();
  if (typeof window !== 'undefined') gesto.ascolta(window);
  global.SN_SCORRIMENTO_DA_GESTO = { crea, sullaBarra, ...gesto };
})(typeof globalThis !== 'undefined' ? globalThis : self);
