// Gli «Ancora rotto?» che aspettano la fine della manutenzione del server (#2825): la scheda lo dice e lascia ritirarli.
// La coda sta nel main (services/codeManutenzione.js). Prove: tests/manutenzione-in-attesa.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const T = {
    inAttesa: MSG.BOARD_REOPEN_IN_ATTESA || 'board_reopen_in_attesa',
    finita: MSG.BOARD_REOPEN_FINITA || 'board_reopen_finita',
  };

  /**
   * `torna(id, testo)` rimette il testo nel modulo della scheda; `partita(id)` e `rifiutata(id, esito)` dicono com'è
   * andata; `ridisegna()` rifà la lista.
   */
  function crea({ send, torna, partita, rifiutata, ridisegna }) {
    const attese = new Map(); // id del miglioramento → testo

    async function leggi() {
      let r;
      try { r = await send({ type: T.inAttesa }); } catch (_) { return; }
      if (!r || !r.ok || !Array.isArray(r.voci) || !r.voci.length) return;
      for (const v of r.voci) attese.set(v.id, v.testo || '');
      ridisegna();
    }

    async function ritira(id, bottone) {
      bottone.disabled = true;
      const testo = attese.get(id);
      let r;
      try { r = await send({ type: T.inAttesa, ritira: id }); } catch (_) { r = null; }
      if (!r || !r.ok) { bottone.disabled = false; return; }
      // Già partita: com'è andata lo dice l'avviso della coda.
      if (r.ritirata) { attese.delete(id); torna(id, testo); }
      ridisegna();
    }

    function riga(id) {
      const p = document.createElement('p');
      p.className = 'bd-reopen-attesa';
      p.setAttribute('role', 'status');
      p.append('Il server è in manutenzione: la segnalazione parte da sola appena torna. ');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bd-reopen-link';
      b.textContent = 'Ritira';
      b.title = 'Non la manda più, e quello che avevi scritto torna nel modulo';
      b.addEventListener('click', () => ritira(id, b));
      p.appendChild(b);
      return p;
    }

    if (window.chrome?.runtime?.onMessage?.addListener) {
      window.chrome.runtime.onMessage.addListener((m) => {
        if (!m || m.type !== T.finita || !m.id) return;
        attese.delete(m.id);
        if (m.ok) partita(m.id);
        else if (!m.ritirata) rifiutata(m.id, { code: m.code, error: m.errore }, m.testo);
        ridisegna();
      });
    }

    return { leggi, riga, ha: (id) => attese.has(id), aspetta(id, testo) { attese.set(id, testo); } };
  }

  window.SN_BOARD_ATTESE = { crea };
})();
