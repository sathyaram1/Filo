// I passi che toccano all'owner nel dettaglio di una domanda (SPEC-DOMANDE §3.1, #1972): elenco numerato per opzione,
// coi link nel browser del computer. Regole e titoli da SN_DOMANDE; i testi degli agenti solo da textContent.
// Prove: tests/manage-domande-passi.spec.mjs.

(function () {
  'use strict';

  const D = window.SN_DOMANDE;
  const APRI = (window.SN_MSG && window.SN_MSG.MSG && window.SN_MSG.MSG.DOMANDA_APRI_PASSO) || 'domanda_apri_passo';

  function el(tag, cls, testo) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (testo !== undefined) e.textContent = String(testo);
    return e;
  }

  /**
   * L'elenco dei passi, null senza. `chiedi(messaggio)` è il canale verso il main, `avvisa(testo, tipo)` dice com'è
   * andata accanto alla domanda.
   */
  function disegna(domanda, { chiedi, avvisa }) {
    const gruppi = D.passiPerOpzione(domanda);
    if (!gruppi.length) return null;

    const apri = async (link) => {
      const r = await chiedi({ type: APRI, link });
      if (!r || !r.ok) avvisa('Non riesco ad aprire il browser. Riprova, o copia l’indirizzo col tasto destro sul link.', 'err');
    };
    const copia = (link) => navigator.clipboard.writeText(link)
      .then(() => avvisa('Indirizzo copiato.', 'ok'), () => avvisa(`Non riesco a copiare. L’indirizzo è: ${link}`, 'err'));

    function legame(link) {
      // Il nome del sito lo ricava l'indirizzo, non chi ha scritto il passo: si legge dove si va prima del clic.
      const a = el('a', 'mg-dq-legame mg-dq-passo-link', new URL(link).host);
      a.href = link;
      a.title = `Apri nel browser: ${link}`;
      const nelBrowser = (e) => { e.preventDefault(); e.stopPropagation(); apri(link); };
      a.addEventListener('click', nelBrowser);
      a.addEventListener('auxclick', (e) => { if (e.button === 1) nelBrowser(e); });
      a.addEventListener('contextmenu', (e) => {
        const menu = window.SN_MANAGE_MENU;
        if (!menu) return;
        e.preventDefault();
        menu.apri(e.clientX, e.clientY, [
          { testo: 'Apri nel browser', azione: () => apri(link) },
          { testo: 'Copia l’indirizzo', titolo: link, azione: () => copia(link) },
        ]);
      });
      return a;
    }

    const box = el('div', 'mg-dq-passi');
    for (const g of gruppi) {
      const titolo = D.titoloGruppoPassi(domanda, g.opzione);
      if (titolo) box.appendChild(el('p', 'mg-dq-passi-opzione', titolo));
      const lista = el('ol', 'mg-dq-passi-lista');
      lista.dataset.opzione = String(g.opzione);
      for (const p of g.passi) {
        const li = el('li', 'mg-dq-passo');
        li.appendChild(el('span', 'mg-dq-passo-testo', p.testo));
        if (p.link) li.append(' ', legame(p.link));
        lista.appendChild(li);
      }
      box.appendChild(lista);
    }
    return box;
  }

  window.SN_MG_PASSI = { disegna };
})();
