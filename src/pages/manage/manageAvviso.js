// L'avviso a scomparsa della pagina Gestione: l'esito di un'azione, in basso a destra. Tocca il DOM solo dentro
// init(pagina), che manage.js chiama. Prove: tests/unit/avvisiTempo.test.mjs.

(function () {
  'use strict';

  function init() {
    // Toast discreto in basso a destra: l'esito di un'azione deve arrivare anche
    // se nel frattempo l'owner ha chiuso il pannello o cambiato scheda.
    // Tempi in avvisiTempo.js: in scala con le Preferenze, fermi col puntatore sopra.
    const mgToastTempi = window.SN_AVVISI.orologio();
    let mgToastTempo = null;
    function nascondiToast(el) {
      if (mgToastTempo) mgToastTempo.annulla();
      mgToastTempo = null;
      el.classList.remove('show');
      mgToastTempi.lascia(el);
    }
    // `azione` ({ testo, fai }): un tasto nell'avviso, come «Annulla» dopo uno spostamento di posto (#3114).
    function toast(text, kind, ms, azione) {
      let el = document.getElementById('mgToast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'mgToast';
        el.className = 'mg-toast';
        el.setAttribute('role', 'status');
        el.addEventListener('click', () => {
          const sel = document.getSelection();
          if (sel && !sel.isCollapsed && el.contains(sel.anchorNode)) return;
          nascondiToast(el);
        });
        mgToastTempi.segui(el);
        window.SN_AVVISI.chiudibile(el, () => nascondiToast(el));
        document.body.appendChild(el);
      }
      el.textContent = String(text || '');
      el.dataset.kind = kind || '';
      if (kind === 'err') globalThis.SN_MOTO.errore();
      if (azione && typeof azione.fai === 'function') {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sn-btn mg-toast-azione';
        b.textContent = String(azione.testo || 'Annulla');
        b.addEventListener('click', (e) => { e.stopPropagation(); nascondiToast(el); azione.fai(); });
        el.appendChild(b);
      }
      void el.offsetWidth;
      el.classList.add('show');
      if (mgToastTempo) mgToastTempo.annulla();
      // Le frasi degli esiti sono lunghe: quattro secondi e mezzo per leggerle,
      // di più quando chi chiama ne mette insieme più d'una.
      mgToastTempo = mgToastTempi.avvia(window.SN_AVVISI.durata(Math.max(4500, Number(ms) || 0), { testo: el.textContent }), () => nascondiToast(el));
    }

    return { toast };
  }

  window.SN_MANAGE_AVVISO = { init };
})();
