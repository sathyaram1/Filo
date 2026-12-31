// L'elenco di un campo a scelta: compare quando il cursore entra nel campo (clic o Tab), senza prendersi il fuoco, così
// battere le prime lettere di una voce la sceglie comunque.

(function (global) {
  'use strict';

  function crea(D) {
    let aperto = null;

    function metti(P, c, valore) {
      D.viaFumetto();
      if (!P.isConnected) return;
      D.scrittura.riempi([{ P, c, valore }]);
      D.scrittura.tocca(c.id);
    }

    function apri(P, c) {
      if (!c.scelte || !c.scelte.length) return;
      const r = D.scrittura.rettangolo({ P, a: c.da });
      if (!r) return;
      const l = document.createElement('div');
      l.className = 'dc-voci';
      l.setAttribute('role', 'listbox');
      l.setAttribute('aria-label', D.campi.etichetta(P, c) || 'Voci');
      l.append(...c.scelte.map((v) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `dc-capitolo${v === c.valore ? ' qui' : ''}`;
        b.setAttribute('role', 'option');
        b.setAttribute('aria-selected', String(v === c.valore));
        b.textContent = v;
        b.title = v;
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => metti(P, c, v));
        return b;
      }));
      const el = D.fumetto(r, l, { fermo: true });
      aperto = { P, c, el, l, i: c.scelte.indexOf(c.valore) };
      if (aperto.i >= 0) l.children[aperto.i].scrollIntoView({ block: 'nearest' });
    }

    /** Un testo che non è fra le voci non entra: si dice, e le voci sono lì. */
    function rifiuta(P, c, muto = false) {
      if (!muto) D.avviso('In questo campo si sceglie una delle voci dell\'elenco.');
      apri(P, c);
    }

    document.addEventListener('keydown', (e) => {
      if (!aperto || !aperto.el.isConnected || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const { P, c, l } = aperto;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const n = l.children.length;
        aperto.i = e.key === 'ArrowDown' ? (aperto.i + 1) % n : (Math.max(aperto.i, 0) - 1 + n) % n;
        [...l.children].forEach((b, k) => b.classList.toggle('scelta', k === aperto.i));
        l.children[aperto.i].scrollIntoView({ block: 'nearest' });
        aperto.mossa = true;
      } else if (e.key === 'Enter' && aperto.mossa) metti(P, c, c.scelte[aperto.i]);
      else { if (e.key === 'Tab') D.viaFumetto(); return; }
      e.preventDefault();
      e.stopPropagation();
    }, true);

    return { apri, rifiuta };
  }

  global.SN_DOC_SCELTE = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
