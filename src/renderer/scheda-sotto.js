// Una cosa trascinata e tenuta sopra un'altra scheda la apre (filo_design.txt § drag, #1873): così il gomitolo della chat
// arriva nell'Editor o in un'altra chat con una finestra sola. Un collegamento no: sulla scheda lo porta lì
// src/renderer/link-su-scheda.js. Prove: tests/unit/schedaSotto.test.mjs, tests/filo-attesa-nodi-gomitolo.spec.mjs.

(function (g) {
  'use strict';

  const ATTESA_MS = 450;
  // Chromium ripete dragover anche col puntatore fermo: senza eventi per un po' il puntatore è uscito dalla fila.
  const SILENZIO_MS = 300;
  const tipi = (dt) => { try { return Array.from((dt && dt.types) || []); } catch (_) { return []; } };

  // La scheda da aprire sotto il puntatore, o null: non quella davanti, e non per un collegamento.
  function schedaSotto(e, schede) {
    const t = e.target;
    if (!(t instanceof Element) || tipi(e.dataTransfer).includes('text/uri-list')) return null;
    const s = t.closest('.tab[data-id]');
    if (!s || !schede.contains(s) || s.classList.contains('active')) return null;
    return s;
  }

  function ascolta(doc, { schede, apri, attesa = ATTESA_MS }) {
    if (!schede || typeof apri !== 'function') return;
    let sopra = null;
    let da = 0;
    let scade = null;
    const pulisci = () => { sopra = null; if (scade) { clearTimeout(scade); scade = null; } };

    function passa(e) {
      if (!e.isTrusted) return;
      const s = schedaSotto(e, schede);
      if (!s) { pulisci(); return; }
      if (s !== sopra) { sopra = s; da = Date.now(); }
      if (scade) clearTimeout(scade);
      scade = setTimeout(pulisci, SILENZIO_MS);
      if (Date.now() - da < attesa) return;
      const id = s.dataset.id;
      pulisci();
      apri(id);
    }
    doc.addEventListener('dragenter', passa, true);
    doc.addEventListener('dragover', passa, true);
    doc.addEventListener('dragend', pulisci, true);
    doc.addEventListener('drop', pulisci, true);
  }

  g.SN_SCHEDA_SOTTO = { ascolta, schedaSotto, ATTESA_MS };
})(typeof globalThis !== 'undefined' ? globalThis : self);
