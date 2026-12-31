// I segni di una riga nella lista della pagina Gestione: priorità, motivo del fermo, domanda aspettata, lavoro server,
// fiducia. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-priorita-2970.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      FILA, MR, mgList, FORME_SVG, AUTHOR_META, TH, opzSezioni, esc, renderList, sendToMain, formatDateTime,
      feedbackConId,
    } = pagina;

    // Priorità (1-3 pallini), solo per l'owner e solo dove serve agire: più pallini pieni = le
    // routine la affrontano prima.
    function priorityHasDots() {
      return pagina.currentTab === 'queue' || pagina.currentTab === 'waiting' || pagina.currentTab === 'inbox';
    }
    function priorityDotsHtml(fb) {
      if (!priorityHasDots()) return '';
      // Aspettano dice da quanto il lavoro è fermo; a fila accesa il posto prende il posto dei pallini (#3114).
      if (FILA && pagina.currentTab === 'waiting') return FILA.etaHtml(fb, opzSezioni());
      if (FILA && pagina.isAdmin && FILA.attiva()) return FILA.postoHtml(fb);
      const p = MR.priorityOf(fb);
      // Quanto manca in fila (SPEC-FILA § 2.10) sta nel titolo: manageFila.js lo aggiunge anche dopo, ai pallini già disegnati.
      if (FILA && pagina.isAdmin) FILA.chiedi();
      const titolo = (base) => `data-quanto-id="${esc(fb._id)}" data-titolo="${esc(base)}" title="${esc(FILA ? FILA.titolo(fb._id, base) : base)}"`;
      const dots = [1, 2, 3].map((n) => {
        const on = n <= p ? ' mg-dot--on' : '';
        if (!pagina.isAdmin) return `<span class="mg-dot mg-dot--readonly${on}" aria-label="Priorità ${n}"></span>`;
        const reset = p === n ? ' (clic per azzerare)' : '';
        return `<button type="button" class="mg-dot${on}" data-prio-id="${esc(fb._id)}" data-prio-n="${n}" ${titolo(`Priorità ${n}${reset}`)} aria-label="Priorità ${n}"></button>`;
      }).join('');
      // Mai assegnata non è lo 0 scelto (#2970): un trattino al posto dei pallini, che tornano sotto il puntatore.
      if (MR.prioritaMaiScritta(fb)) {
        return `<span class="mg-priority mg-priority--mai" data-prio="0" ${titolo('Priorità: mai assegnata')}><span class="mg-prio-trattino" aria-hidden="true">–</span>${dots}</span>`;
      }
      return `<span class="mg-priority" data-prio="${p || 0}" ${titolo(`Priorità: ${p || '—'}`)}>${dots}</span>`;
    }

    // Ri-clic sul pallino già attivo azzera la priorità. `priorityManual:true` dice al
    // backend che è una scelta dell'owner → il giudice automatico non la sovrascrive.
    async function setPriorityFromDot(id, n) {
      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      if (!fb) return;
      const cur = MR.priorityOf(fb);
      const next = cur === n ? 0 : n;
      if (next === cur) return;
      const prev = fb.priority;
      fb.priority = next; // ottimistico: aggiorna subito i pallini e l'ordine
      renderList();
      try {
        const r = await sendToMain({ type: 'feedback_update', id, priority: next, priorityManual: true });
        if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
      } catch (e) {
        fb.priority = prev; // rollback in caso di errore
        renderList();
      }
    }

    // Un solo listener per tutte le liste della colonna; il click sul pallino non deve aprire il dettaglio.
    mgList.parentElement.addEventListener('click', (e) => {
      const dot = e.target.closest('.mg-dot[data-prio-id]');
      if (!dot) return;
      e.stopPropagation();
      setPriorityFromDot(dot.dataset.prioId, Number(dot.dataset.prioN));
    });

    // «Aspetta una domanda» (SPEC-DOMANDE §3.8): il lavoro fermo sta In coda, e il segno porta dove si risponde.
    function domandaBadgeHtml(fb) {
      const id = MR.aspettaDomanda(fb);
      if (!id) return '';
      // Fermo in coda su una domanda (#1577): il motivo è lei, non lo stato.
      const ferme = MR.domandeBloccantiDi(fb);
      const motivo = ferme.includes(id) ? '' : MR.reasonText(MR.normalizeStatus(fb).statusReason);
      const titolo = ferme.includes(id)
        ? `Nessuna routine lo prende finché non rispondi ${ferme.length > 1 ? `alle domande ${ferme.join(', ')}` : `alla domanda ${id}`}: apri ${id}`
        : `Aspetta la tua risposta alla domanda ${id}${motivo ? ` (${motivo})` : ''}: aprila`;
      return `<button type="button" class="mg-domanda-badge" data-domanda="${esc(id)}" title="${esc(titolo)}" aria-label="${esc(titolo)}">aspetta ${esc(id)}</button>`;
    }

    // Il segno dei Ricevuti (D93): la forma del livello che ha fermato la pratica, il motivo sotto il puntatore.
    function segnoFermataHtml(fb) {
      const s = MR.segnoFermata(fb, opzSezioni());
      if (!s || !FORME_SVG[s.forma]) return '';
      const cls = 'mg-segno-fermata' + (s.classe ? ` mg-forma--${s.classe}` : ' mg-segno-fermata--vuoto');
      return `<span class="${cls}" data-forma="${esc(s.forma)}" data-livello="${esc(s.livello)}" title="${esc(s.testo)}" aria-label="${esc(s.testo)}" role="img">`
        + `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${FORME_SVG[s.forma]}"/></svg></span>`;
    }

    // Aperta/Chiusa: quello che si sa di una segnalazione il cui stato fine è
    // cifrato. Viene dall'enum grossolano in chiaro (`statusPublic`), lo stesso
    // che guarda la ricompensa; le parole le sceglie il modulo condiviso, così la
    // gemella non ne usa altre. Se manca anche quello non si scrive niente: una
    // riga vuota è meglio di un'etichetta inventata.
    function statePublicHtml(fb) {
      const label = MR.publicStateLabel(fb);
      if (!label) return '';
      return `<span class="mg-state" title="${esc(`Stato: ${label} — ${MR.PUBLIC_STATE_HINT}`)}">${esc(label)}</span>`;
    }

    // Il segno non sposta di scheda (#1575): l'etichetta lo dice in ogni scheda, o sembrerebbe un lavoro delle routine.
    function localBadgeHtml(fb) {
      if (!MR.isLocalOnly(fb)) return '';
      return `<span class="mg-local-badge" title="${esc(localSignText(fb))}">server</span>`;
    }
    // Fra gli archiviati, quello che ha tolto chi l'ha aperto non sembra una tua scelta (#3137).
    function ritiratoBadgeHtml(fb) {
      if (!MR.isRitirato(fb)) return '';
      return `<span class="mg-local-badge mg-ritirato-badge" title="${esc(`${MR.reasonText(MR.normalizeStatus(fb).statusReason).replace(/^./, (c) => c.toUpperCase())}, non da te`)}">ritirato</span>`;
    }
    // Lo scudo della fiducia (#1575): pieno se fidata, vuoto e tratteggiato se no; il colore lo ripete il bordo destro.
    function fiduciaSegnoHtml(x, segno) {
      const s = segno || MR.segnoFiducia(x);
      const testo = segno || MR.isFidato(x) ? s.testo
        : `${s.parola}. ${window.SN_MANAGE_RADICI.perche(x, feedbackConId)}${s.testo.slice(s.parola.length + 1)}`;
      return `<span class="mg-fiducia-segno mg-fiducia-segno--${s.classe}" title="${esc(testo)}" aria-label="${esc(s.parola)}" role="img">`
        + `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${FORME_SVG.scudo}"/></svg></span>`;
    }
    function localSignText(fb) {
      const m = fb && fb.localOnly;
      if (!m) return '';
      const quando = Number(m.at) > 0 ? ` il ${formatDateTime(new Date(Number(m.at)).toISOString())}` : '';
      const aperto = !MR.praticaChiusa(fb, opzSezioni());
      // Le routine prendono un lavoro server solo fidato (#2217): a uno non fidato la riga non promette niente.
      const cosa = aperto && !MR.isFidato(fb) ? 'Lavoro server non fidato: nessuna routine lo prende finché non lo segni fidato.'
        : aperto ? 'Lavoro server. Lo prendono le routine se in Automazioni i lavori server sono accesi, altrimenti una sessione locale.'
        : MR.isPrivateLocalWork(fb) ? 'Era un lavoro server: per questo non sta nella bacheca pubblica.'
          : 'Era un lavoro server: la sua scheda resta nella bacheca pubblica, per chi l’ha mandato.';
      const a = MR.isLocalApproved(fb) ? fb.localApproval : null;
      const si = a ? ` Approvato come lavoro server da ${chiHaMessoIlSegno(a.by)}${Number(a.at) > 0 ? ` il ${formatDateTime(new Date(Number(a.at)).toISOString())}` : ''}.` : '';
      return `${cosa} Segno messo da ${chiHaMessoIlSegno(m.by)}${quando}.${si}`;
    }
    // Una sessione firma il segno col suo mittente (`local:claude`), l'owner con l'email: il mittente si legge come in testata.
    function chiHaMessoIlSegno(by) {
      const s = String(by || '').trim();
      if (s === 'owner') return AUTHOR_META.owner.label;
      if (/^[a-z]+:/i.test(s) && TH && TH.authorKind) {
        const m = AUTHOR_META[TH.authorKind(s)];
        if (m) return m.label;
      }
      return s;
    }

    return {
      priorityDotsHtml, domandaBadgeHtml, segnoFermataHtml, statePublicHtml, localBadgeHtml, ritiratoBadgeHtml,
      fiduciaSegnoHtml,
    };
  }

  window.SN_MANAGE_SEGNI = { init };
})();
