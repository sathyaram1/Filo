// I filtri della lista nella pagina Gestione: per origine, per livello, «solo non fidate», preferiti e bloccati
// confermati. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-ricevuti-livelli.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      mgLivelliFiltro, mgOriginiFiltro, MR, DOMANDE, mgFiduciaFiltro, LIST_TABS, renderList, opzSezioni,
      sezioniAttendibili, countText, esc,
    } = pagina;
    const M = window.SN_MITTENTI;

    const mgStarFilter    = document.getElementById('mgStarFilter');
    const mgConfirmedFilter = document.getElementById('mgConfirmedFilter');
    const mgDomandeFiduciaFiltro = document.getElementById('mgDomandeFiduciaFiltro');

    // ── Filtro dei Ricevuti per livello ──────────────────────────────────────
    if (mgLivelliFiltro) {
      mgLivelliFiltro.querySelectorAll('.mg-livello-btn').forEach((b) => {
        const forma = MR.FORME_SVG[MR.FORMA_DI_LIVELLO[b.dataset.livello]];
        if (forma) b.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${forma}"/></svg>`);
      });
      mgLivelliFiltro.addEventListener('click', (e) => {
        const btn = e.target.closest('.mg-livello-btn');
        if (!btn) return;
        const l = btn.dataset.livello;
        pagina.livelliScelti = pagina.livelliScelti.includes(l) ? pagina.livelliScelti.filter((x) => x !== l) : pagina.livelliScelti.concat(l);
        renderList();
      });
    }

    // Aprire una pratica precisa (avviso, statistiche, ricerca, una domanda) la deve far vedere anche coi filtri accesi.
    function mostraNelFiltro(fb) {
      if (!fb) return;
      if (pagina.soloNonFidate && MR.isFidato(fb)) impostaSoloNonFidate(false);
      if (!M.filtraOrigini([fb], pagina.originiScelte).length) { pagina.originiScelte = []; renderList(); }
      if (!pagina.livelliScelti.length || MR.manageTabFor(fb, opzSezioni()) !== 'inbox') return;
      if (!MR.filtraLivelli([fb], pagina.livelliScelti, opzSezioni()).length) pagina.livelliScelti = [];
    }

    // L'esito di «Segna fidati» parla della lista di prima: cambiata la lista, se ne va.
    function togliEsitoFidati() {
      const esito = document.getElementById('mgFidatiMsg');
      if (esito) esito.textContent = '';
    }

    // ── Filtro per origine (#4389) ────────────────────────────────────────────
    if (mgOriginiFiltro) {
      mgOriginiFiltro.innerHTML = M.ORIGINI.map((o) => `<button type="button" class="mg-livello-btn" data-origine="${o.key}"`
        + ` aria-pressed="false" title="${esc(M.autoriDi(o.key).join(', '))}">${esc(o.label)}<span class="mg-livello-count"></span></button>`).join('');
      mgOriginiFiltro.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-origine]');
        if (!btn) return;
        const o = btn.dataset.origine;
        pagina.originiScelte = pagina.originiScelte.includes(o) ? pagina.originiScelte.filter((x) => x !== o) : pagina.originiScelte.concat(o);
        togliEsitoFidati();
        renderList();
      });
    }
    // `base` è la lista che la scheda mostrerebbe senza questo filtro: ogni numero dice cosa resta scegliendo quella voce.
    function aggiornaFiltroOrigini(base) {
      if (!mgOriginiFiltro) return;
      const show = !pagina.searchMode && sezioniAttendibili() && LIST_TABS.includes(pagina.currentTab);
      mgOriginiFiltro.hidden = !show;
      if (!show) return;
      mgOriginiFiltro.querySelectorAll('[data-origine]').forEach((b) => {
        b.setAttribute('aria-pressed', pagina.originiScelte.includes(b.dataset.origine) ? 'true' : 'false');
        b.querySelector('.mg-livello-count').textContent = pagina.dataLoaded && Array.isArray(base)
          ? ` ${countText(M.filtraOrigini(base, [b.dataset.origine]).length)}` : '';
      });
    }

    // ── «Solo non fidate» (#1575): un tasto nella testa della lista e uno in quella delle Domande, uno stato ─────
    function impostaSoloNonFidate(valore) {
      const v = !!valore;
      if (v === pagina.soloNonFidate) return;
      pagina.soloNonFidate = v;
      togliEsitoFidati();
      renderList();
      if (DOMANDE && typeof DOMANDE.ridisegna === 'function') DOMANDE.ridisegna();
    }
    for (const b of [mgFiduciaFiltro, mgDomandeFiduciaFiltro]) {
      if (!b) continue;
      b.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${MR.FORME_SVG.scudo}"/></svg>`);
      b.addEventListener('click', () => impostaSoloNonFidate(!pagina.soloNonFidate));
    }
    // `base` è la lista che la scheda mostrerebbe a filtro spento: il numero dice quante ne resterebbero accendendolo.
    function aggiornaFiltroFiducia(base) {
      if (!mgFiduciaFiltro) return;
      const show = !pagina.searchMode && sezioniAttendibili() && LIST_TABS.includes(pagina.currentTab);
      mgFiduciaFiltro.hidden = !show;
      if (!show) return;
      mgFiduciaFiltro.setAttribute('aria-pressed', pagina.soloNonFidate ? 'true' : 'false');
      mgFiduciaFiltro.title = pagina.soloNonFidate ? 'Mostra anche le pratiche fidate' : 'Mostra solo le pratiche non fidate';
      const c = mgFiduciaFiltro.querySelector('.mg-livello-count');
      if (c) c.textContent = pagina.dataLoaded && Array.isArray(base) ? ` ${countText(MR.contaNonFidate(base))}` : '';
    }

    function updateLivelliFiltro() {
      if (!mgLivelliFiltro) return;
      const show = pagina.currentTab === 'inbox' && !pagina.searchMode && sezioniAttendibili();
      mgLivelliFiltro.hidden = !show;
      if (!show) return;
      const n = pagina.dataLoaded ? MR.contaLivelliRicevuti(pagina.allFeedbacks, opzSezioni(pagina.filtriVista)) : null;
      mgLivelliFiltro.querySelectorAll('.mg-livello-btn').forEach((b) => {
        const l = b.dataset.livello;
        b.setAttribute('aria-pressed', pagina.livelliScelti.includes(l) ? 'true' : 'false');
        const c = b.querySelector('.mg-livello-count');
        if (c) c.textContent = n ? ` ${countText(n[l])}` : '';
      });
    }

    // Filtro ⭐ della tab Archiviati: ricalcola la lista (la selezione resta).
    if (mgStarFilter) {
      mgStarFilter.addEventListener('change', () => {
        pagina.starredOnly = mgStarFilter.checked;
        renderList();
      });
    }

    // Filtro «Bloccati confermati»: attacchi e spam confermati, fuori dai Ricevuti ma ispezionabili
    // come storico.
    if (mgConfirmedFilter) {
      mgConfirmedFilter.addEventListener('change', () => {
        pagina.confirmedOnly = mgConfirmedFilter.checked;
        renderList();
      });
    }

    return { mostraNelFiltro, impostaSoloNonFidate, aggiornaFiltroFiducia, aggiornaFiltroOrigini, updateLivelliFiltro };
  }

  window.SN_MANAGE_FILTRI = { init };
})();
