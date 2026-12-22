// I «#N» e «#N.M» scritti nei testi di Gestione (rombo, conversazione) diventano collegamenti al feedback che
// nominano (#1202.1). Non legge niente: chi chiama dice quali numeri conosce, cosa fa il clic e cosa offre il menu.

(function () {
  'use strict';

  const NUMERO_FB = /#(\d+(?:\.\d+)?)(?![\d.]*\d)/g;

  // Solo i nodi di testo, fuori da collegamenti, pulsanti e codice: il markdown resta com'è. `conosce(num)` dice se
  // il numero apre qualcosa: un numero che non c'è resta testo, e non sembra cliccabile.
  function collega(radice, conosce) {
    if (!radice || typeof conosce !== 'function') return;
    const walker = document.createTreeWalker(radice, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement && n.parentElement.closest('a, button, code, pre') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodi = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.includes('#')) nodi.push(n);
    for (const nodo of nodi) {
      const testo = nodo.nodeValue;
      const parti = [];
      let ultimo = 0;
      for (const m of testo.matchAll(NUMERO_FB)) {
        if (!conosce(m[1])) continue;
        parti.push(document.createTextNode(testo.slice(ultimo, m.index)));
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mg-dq-legame mg-num-link';
        b.dataset.num = m[1];
        b.title = `Apri #${m[1]} nei Feedback`;
        b.textContent = m[0];
        parti.push(b);
        ultimo = m.index + m[0].length;
      }
      if (!parti.length) continue;
      parti.push(document.createTextNode(testo.slice(ultimo)));
      nodo.replaceWith(...parti);
    }
  }

  // Clic e tasto destro dei numeri collegati, ovunque stiano nella pagina.
  function aggancia({ apri, menu }) {
    const numeroDi = (e) => {
      const b = e.target && e.target.closest ? e.target.closest('.mg-num-link[data-num]') : null;
      return b ? b.dataset.num : '';
    };
    document.addEventListener('click', (e) => {
      const num = numeroDi(e);
      if (!num) return;
      e.preventDefault();
      apri(num);
    });
    document.addEventListener('contextmenu', (e) => {
      const num = numeroDi(e);
      if (!num) return;
      e.preventDefault();
      menu(e.clientX, e.clientY, num);
    });
  }

  window.SN_MANAGE_NUMERI = { collega, aggancia };
})();
