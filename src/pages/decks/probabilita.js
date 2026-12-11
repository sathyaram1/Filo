// Calcolatore di probabilità del pannello statistiche dei mazzi (docs/DECK-BUILDER-SPEC.md §9.3): modulo, partita e
// simulazione a giri. Non legge il mazzo da sé: glielo passa decks.js con `crea`. La logica pura sta in SN_DECK_STATS.

(function (global) {
  'use strict';

  const Stats = global.SN_DECK_STATS;

  // Partita (#791): Commander si gioca in più persone, quindi il default pesca al primo turno.
  const GIOCHI = [
    { id: 'multi', label: 'a più giocatori' },
    { id: 'play', label: 'a due, inizio io' },
    { id: 'draw', label: 'a due, inizia l\'altro' },
  ];

  // La stima si raffina DA SOLA (feedback #354): appena cambiano le condizioni (turno, categorie, partita,
  // mulligan, pescate extra o il mazzo) riparte una simulazione progressiva che converge e poi si ferma.
  //   PROB_CAP       1.000.000 di mani: errore ~0,05 punti, oltre cambierebbe solo la CPU spesa.
  //   PROB_SLICE_MS  durata di un giro: le mani per giro si adattano alla macchina, fino a PROB_BATCH. Coi giri
  //                  fissi da PROB_BATCH un PC lento restava occupato a pezzi lunghi e la pagina non rispondeva (#1604).
  const PROB_BATCH = Stats.PROB_BATCH;
  const PROB_CAP = 1000000;
  const PROB_SLICE_MS = 12;

  // `mazzo()` e `carte()` danno il mazzo aperto e le sue carte; `visibile()` dice se il pannello si vede.
  function crea({ $, esc, mazzo, carte, visibile }) {
    let runId = 0;          // invalida i giri di simulazioni precedenti
    let debounce = null;
    let inPausa = null;     // il giro fermo mentre il pannello non si vede
    let mullPrima = 0;

    // Una riga per categoria (tag del mazzo + "terre"), con accanto quante ne servono nella mano per tenerla
    // (visibile solo con almeno un mulligan). I valori digitati sopravvivono al ridisegno.
    function disegnaModulo() {
      const cats = Stats.categoriesOf(mazzo(), carte());
      const host = $('probNeeds');
      const prev = {};
      const prevKeep = {};
      for (const inp of host.querySelectorAll('input[data-tag]')) prev[inp.dataset.tag] = inp.value;
      for (const inp of host.querySelectorAll('input[data-keep]')) prevKeep[inp.dataset.keep] = inp.value;
      host.innerHTML = cats.map((tag, i) => `
        <div class="dk-prob-row">
          <label for="probTag${i}">${esc(tag)}</label>
          <input id="probTag${i}" data-tag="${esc(tag)}" type="number"
                 min="0" max="99" step="1" value="${esc(prev[tag] || '0')}" />
          <input class="dk-prob-keep" data-keep="${esc(tag)}" type="number" min="0" max="7" step="1"
                 value="${esc(prevKeep[tag] || '0')}" aria-label="${esc(tag)} nella mano da tenere"
                 title="Quante ne vuoi nella mano iniziale per tenerla" />
        </div>`).join('');
      $('probHint').hidden = cats.length > 1;
      $('probCard').hidden = !cats.length;
    }

    function scegliGioco(id) {
      const g = GIOCHI.find((x) => x.id === id) || GIOCHI[0];
      $('probGame').dataset.game = g.id;
      $('probGame').textContent = `${g.label} ▾`;
    }

    const conta = (id, max) => Math.min(max, Math.max(0, Math.floor(Number($(id).value) || 0)));

    function condizioni() {
      const mulligans = conta('probMull', 7);
      const keep = mulligans > 0
        ? [...$('probNeeds').querySelectorAll('input[data-keep]')]
          .map((inp) => ({ tag: inp.dataset.keep, n: Number(inp.value) || 0 }))
          .filter((w) => w.n > 0)
        : [];
      return { game: $('probGame').dataset.game, mulligans, keep, extraDraws: conta('probExtra', 99) };
    }

    // Con il primo mulligan compare la colonna «per tenere»: se è vuota parte da 2 terre, la mano più comune da
    // tenere, perché un mulligan senza mano da tenere non cambierebbe niente.
    function mulliganCambiato() {
      const m = conta('probMull', 7);
      $('probCard').dataset.mull = m > 0 ? '1' : '0';
      const keeps = [...$('probNeeds').querySelectorAll('input[data-keep]')];
      if (m > 0 && mullPrima === 0 && keeps.every((inp) => !(Number(inp.value) > 0))) {
        for (const w of Stats.DEFAULT_KEEP) {
          const inp = keeps.find((x) => x.dataset.keep === w.tag);
          if (inp) inp.value = String(w.n);
        }
      }
      mullPrima = m;
    }

    function richieste() {
      return [...$('probNeeds').querySelectorAll('input[data-tag]')]
        .map((inp) => ({ tag: inp.dataset.tag, n: Number(inp.value) || 0 }))
        .filter((w) => w.n > 0);
    }

    function simula() {
      const mio = ++runId;
      inPausa = null;
      const out = $('probResult');
      $('probMullNote').hidden = !Stats.resolveConditions(condizioni()).mulliganUncounted;
      const want = richieste();
      if (!want.length) {
        out.textContent = 'Scegli almeno una categoria.';
        out.classList.remove('dk-prob-refining');
        out.removeAttribute('title');
        return;
      }
      const turn = Math.max(1, Number($('probTurn').value) || 1);
      const cond = condizioni();
      const library = Stats.buildLibrary(mazzo(), carte());
      let hits = 0; let iters = 0; let batchSeed = 1; let seen = 0;
      let batch = Math.min(PROB_BATCH, 2000);
      out.classList.add('dk-prob-refining');

      const step = () => {
        if (mio !== runId) return; // le condizioni sono cambiate: molla
        // Nessuno guarda il pannello (anteprima o carosello): si riprende da qui quando torna.
        if (!visibile()) { inPausa = step; return; }
        const t0 = performance.now();
        const r = Stats.simulate({ library, want, turn, ...cond, iterations: batch, seed: batchSeed++ });
        const dt = performance.now() - t0;
        if (dt > PROB_SLICE_MS) batch = Math.max(200, Math.floor(batch / 2));
        else if (dt < PROB_SLICE_MS / 2) batch = Math.min(PROB_BATCH, batch * 2);
        hits += r.hits; iters += r.iterations; seen = r.seen;
        out.textContent = `≈ ${((hits / iters) * 100).toFixed(1).replace('.', ',')}%`;
        out.title = `${iters.toLocaleString('it-IT', { useGrouping: true })} mani simulate, ${seen} carte viste`
          + (cond.keep.length ? ' tenendo la prima mano' : '');
        // Un risultato esattamente 0 o 100% è deterministico (caso certo o impossibile): inutile insistere.
        if (iters < PROB_CAP && hits > 0 && hits < iters) setTimeout(step, 0);
        else out.classList.remove('dk-prob-refining');
      };
      step();
    }

    // Debounce: digitare più cifre o una raffica di ridisegni non deve lanciare mille giri.
    function ricalcola() {
      clearTimeout(debounce);
      // Il numero di prima non vale più: il puntino lo dice già durante l'attesa.
      $('probResult').classList.add('dk-prob-refining');
      debounce = setTimeout(simula, 120);
    }

    function riprendi() {
      if (!inPausa) return;
      const go = inPausa;
      inPausa = null;
      setTimeout(go, 0);
    }

    // L'ascolto è delegato a #stateStats perché le righe categoria si ricostruiscono a ogni ridisegno.
    function collega(apriMenu) {
      $('stateStats').addEventListener('input', (e) => {
        if (!e.target || !e.target.matches('#probTurn, #probNeeds input, #probMull, #probExtra')) return;
        if (e.target.id === 'probMull') mulliganCambiato();
        ricalcola();
      });
      $('probGame').addEventListener('click', (e) => {
        e.stopPropagation();
        const r = $('probGame').getBoundingClientRect();
        apriMenu(r.left, r.bottom + 2, GIOCHI.map((g) => ({
          label: `Partita ${g.label}`,
          run: () => { scegliGioco(g.id); ricalcola(); },
        })));
      });
    }

    return { disegnaModulo, ricalcola, riprendi, collega, scegliGioco };
  }

  global.SN_DECK_PROB = { crea, GIOCHI };
})(typeof globalThis !== 'undefined' ? globalThis : this);
