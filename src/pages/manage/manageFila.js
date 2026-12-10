// Gestione: quanto manca a un feedback nella fila (SPEC-FILA § 2.10, #3034), nell'hover dei pallini di priorità. Il
// testo lo dà SN_FILA_QUANTO, i numeri il server (`quanto` di ownerManutentore, attraverso il main). Niente elementi nuovi:
// solo la riga in più nel titolo. Prove: tests/manage-fila-quanto.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const GET = MSG.FILA_QUANTO_GET || 'fila_quanto_get';
  // Il server ricalcola i da giudicare al più ogni dieci minuti: chiederlo più spesso non porta numeri nuovi.
  const RINNOVO_MS = 5 * 60 * 1000;
  const RIPROVA_MS = 60 * 1000;
  let voci = {};
  let chiestaAt = -Infinity;
  let inVolo = false;

  function send(m) {
    if (window.filo && window.filo.message) return window.filo.message(m);
    if (window.chrome && chrome.runtime && chrome.runtime.sendMessage) return chrome.runtime.sendMessage(m);
    return Promise.reject(new Error('canale main non disponibile'));
  }

  function riga(id) {
    const t = window.SN_FILA_QUANTO ? window.SN_FILA_QUANTO.testoVoce(voci[id]) : '';
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  }

  /** Il titolo di un pallino: quello di sempre, più quanto manca se il server lo sa. */
  function titolo(id, base) {
    const r = riga(String(id));
    return r ? `${base}\n${r}` : base;
  }

  // I pallini già disegnati prendono la riga senza ridisegnare la lista (niente movimenti inutili).
  function applica() {
    document.querySelectorAll('[data-quanto-id][data-titolo]').forEach((el) => {
      el.title = titolo(el.getAttribute('data-quanto-id'), el.getAttribute('data-titolo'));
    });
  }

  async function chiedi() {
    const ora = Date.now();
    if (inVolo || ora - chiestaAt < RINNOVO_MS) return;
    inVolo = true;
    chiestaAt = ora;
    try {
      const r = await send({ type: GET });
      if (r && r.ok) {
        voci = r.accesa && r.voci && typeof r.voci === 'object' ? r.voci : {};
        applica();
      } else {
        // Senza numeri il titolo resta quello di sempre; si riprova dopo un minuto, al prossimo disegno della lista.
        chiestaAt = ora - RINNOVO_MS + RIPROVA_MS;
      }
    } catch (_) {
      chiestaAt = ora - RINNOVO_MS + RIPROVA_MS;
    } finally {
      inVolo = false;
    }
  }

  window.SN_MANAGE_FILA = Object.freeze({ titolo, chiedi, applica });
})();
