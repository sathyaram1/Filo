// L'ordine della lista nella pagina Gestione: i criteri, la scelta ricordata e il menu che la cambia (glifo e tasto
// destro sull'intestazione). Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-author-sort.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      filaConPosti, FILA, MR, AUTHOR_RANK, authorKindOf, senderKeyOf, closeSortMenu, renderList, apriMenu,
    } = pagina;

    const SORT_MODE_KEY = 'filo_manage_sort';

    // 'smart' = ordine predefinito per-tab; gli altri sono override globali dal tasto destro.
    const SORT_MODES = {
      smart:    'Ordine predefinito',
      num:      'Per numero (recenti prima)',
      priority: 'Per priorità',
      creator:  'Per creatore',
      // Solo fra i «fuori dalla fila» della Fila (#3114): l'ordine del giro di lettura. Altrove vale il predefinito.
      lettura:  'Per prossimo letto',
    };
    let sortMode = 'smart';

    // Chiave per l'ordinamento per numero: seq.subSeq (#12.3 → 12003). Senza numero → in fondo.
    function seqKey(fb) {
      const s = Number(fb && fb.seq);
      if (!Number.isFinite(s)) return -Infinity;
      const sub = Number(fb && fb.subSeq) || 0;
      return s * 1000 + Math.min(999, Math.max(0, sub));
    }
    // Applica l'override di ordinamento scelto dall'owner. `list` arriva GIÀ
    // ordinata col criterio predefinito della tab: in 'smart' la lasciamo intatta.
    // `sort` è stabile → a parità di chiave si conserva l'ordine predefinito.
    // L'ordine che vale adesso: «per prossimo letto» c'è solo fuori dalla fila; altrove la scelta resta ricordata ma vale
    // il predefinito, e il tasto dell'ordine dice quello.
    function ordineInVigore() {
      if (sortMode !== 'lettura') return sortMode;
      return filaConPosti() && window.SN_FILA_POSTI.ordineValido(FILA.voce(), sortMode) ? sortMode : 'smart';
    }
    function applySortMode(list) {
      const modo = ordineInVigore();
      if (modo === 'smart' || modo === 'lettura') return list;
      const { ordinaPer } = window.SN_MEMO_GESTIONE;
      if (sortMode === 'num') return ordinaPer(list, seqKey, (a, b) => b - a);
      if (sortMode === 'priority') return ordinaPer(list, MR.priorityOf, (a, b) => b - a);
      if (sortMode === 'creator') {
        // Le tre nel loro ordine; dentro ognuna chi ha lo stesso autore, e lo stesso mittente, sta vicino.
        const M = window.SN_MITTENTI;
        return ordinaPer(list, (fb) => ({
          rango: M.ORIGINI.findIndex((o) => o.key === M.origineDi(fb)), chi: `${M.autoreDi(fb)}|${senderKeyOf(fb)}`,
        }), (a, b) => (a.rango - b.rango) || a.chi.localeCompare(b.chi));
      }
      return list.slice();
    }

    // Tasto destro sull'intestazione, col glifo ⇅ come scorciatoia GUI allo stesso menu:
    // l'azione resta scopribile senza indovinare il tasto destro.
    const mgSortBtn = document.getElementById('mgSortBtn');
    const mgListHeadRow = document.getElementById('mgListHeadRow');
    function chooseSort(mode) {
      closeSortMenu();
      if (!SORT_MODES[mode] || mode === sortMode) return;
      sortMode = mode;
      reflectSortBtn();
      renderList();
      chrome.storage.local.set({ [SORT_MODE_KEY]: mode }).catch(() => {});
    }
    // Il glifo riflette l'ordinamento attivo (tooltip + stato «non predefinito»): a colpo d'occhio
    // si vede se la lista è riordinata.
    function reflectSortBtn() {
      if (!mgSortBtn) return;
      const modo = ordineInVigore();
      const active = modo !== 'smart';
      mgSortBtn.classList.toggle('mg-sort-btn--active', active);
      mgSortBtn.title = active
        ? `Ordinamento: ${SORT_MODES[modo]} — clic o tasto destro per cambiare`
        : 'Riordina i feedback — clic o tasto destro';
    }
    function openSortMenu(x, y) {
      const lettura = filaConPosti() && window.SN_FILA_POSTI.ordineValido(FILA.voce(), 'lettura');
      const modi = lettura ? ['lettura', 'num', 'priority', 'creator', 'smart'] : ['num', 'priority', 'creator', 'smart'];
      const modo = ordineInVigore();
      apriMenu(x, y, modi.map((mode) => ({
        testo: SORT_MODES[mode], acceso: mode === modo, radio: true, azione: () => chooseSort(mode),
      })));
    }

    // Tasto destro ovunque sull'intestazione della lista → menu di ordinamento.
    if (mgListHeadRow) {
      mgListHeadRow.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openSortMenu(e.clientX, e.clientY);
      });
    }
    if (mgSortBtn) {
      mgSortBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = mgSortBtn.getBoundingClientRect();
        openSortMenu(r.left, r.bottom + 4);
      });
      mgSortBtn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const r = mgSortBtn.getBoundingClientRect();
          openSortMenu(r.left, r.bottom + 4);
        }
      });
    }
    async function loadSortMode() {
      try {
        const data = await chrome.storage.local.get(SORT_MODE_KEY);
        const v = data && data[SORT_MODE_KEY];
        if (v && SORT_MODES[v]) sortMode = v;
      } catch (_) { /* ripiego sull'ordine predefinito */ }
      reflectSortBtn();
    }

    return {
      SORT_MODES, ordineInVigore, applySortMode, reflectSortBtn, loadSortMode,
      get sortMode() { return sortMode; },
      set sortMode(v) { sortMode = v; },
    };
  }

  window.SN_MANAGE_ORDINE = { init };
})();
