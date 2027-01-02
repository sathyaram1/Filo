// I menu di voci della pagina Gestione: quello che ogni parte apre con apriMenu, e il tasto destro su una scheda della
// lista. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-approva-lavoro-locale.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      mgList, FB, MR, ATT, togliTutte, FILA, TITOLO_FIDATO_IN_CODA, openDetail, applyAction, apriDomandaDelFeedback,
      opzSezioni, apriCasellaAttese, testoStatiAttese, trovaAtteso, accodaAttese, sezioniAttendibili, titoloLavoroLocale,
      fidatoEInCodaGesto, titoloFiducia, impostaFiducia, titoloTogliFiducia, voceSicurezza, setManageMsg, vociLavoro,
    } = pagina;

    let sortMenu = null;
    function closeSortMenu() {
      if (!sortMenu) return;
      sortMenu.remove();
      sortMenu = null;
      document.removeEventListener('mousedown', onSortOutside, true);
      document.removeEventListener('keydown', onSortKeydown, true);
      window.removeEventListener('scroll', onSortScroll, true);
      window.removeEventListener('resize', closeSortMenu);
    }
    function onSortOutside(e) {
      if (sortMenu && !sortMenu.contains(e.target)) closeSortMenu();
    }
    function onSortKeydown(e) {
      if (e.key === 'Escape') closeSortMenu();
    }
    // Il menu si chiude quando scorre l'owner, non quando la lista si riallinea
    // da sola sotto di lui, né per uno scorrimento finito prima dell'apertura (#2452, #2586).
    let scrollDelGiroAt = 0;
    let sortMenuScorso = () => true;
    function onSortScroll(e) {
      if (Date.now() - scrollDelGiroAt < 300 || !sortMenuScorso(e)) return;
      closeSortMenu();
    }
    // Un menu di voci nello stile dei select (PATTERNS.md); uno solo aperto per volta.
    // `spiegazione`: testo che informa sotto le voci (chi ha cambiato un modello, #3180); col testo il menu resta a voci
    // scritte, perché la griglia di una o due icone lo stringerebbe a una colonna.
    // `elemento`: su cosa agisce; le schede di Gestione che non lo dicono intendono la riga sotto il tasto destro.
    let sottoIlTasto = null;
    document.addEventListener('contextmenu', (e) => {
      sottoIlTasto = e.target && e.target.closest ? e.target.closest('li, tr, article, button, a, [data-id]') || e.target : null;
    }, true);
    function apriMenu(x, y, voci, { spiegazione = '', elemento = sottoIlTasto } = {}) {
      closeSortMenu();
      // Le azioni a icone come il tasto destro di Filo (#2555); un elenco di valori da scegliere (l'ordine) resta testo.
      const I = window.SN_MENU_ICONS;
      if (!spiegazione && !voci.some((v) => v.radio) && I && I.apriVoci
        && I.apriVoci({ x, y, elemento, voci: voci.map((v) => ({ label: v.testo, onClick: v.azione, nota: v.titolo || '', ...(v.verbo ? { verbo: v.verbo } : {}), ...(v.icona ? { icona: v.icona } : {}) })) })) return;
      const menu = document.createElement('div');
      sortMenuScorso = window.SN_MENU?.fotoDelloScorrimento?.(x, y, menu) || (() => true);
      menu.className = 'sn-select-pop mg-ctxmenu';
      menu.setAttribute('role', 'menu');
      for (const v of voci) {
        const opt = document.createElement('div');
        opt.className = 'sn-select-option';
        opt.setAttribute('role', v.radio ? 'menuitemradio' : 'menuitem');
        if (v.radio) opt.setAttribute('aria-checked', v.acceso ? 'true' : 'false');
        if (v.acceso) opt.classList.add('sn-selected');
        if (v.titolo) opt.title = v.titolo;
        // ✓ sulla voce attiva; spazio allineato sulle altre.
        opt.textContent = v.radio ? `${v.acceso ? '✓ ' : '\u2003'}${v.testo}` : v.testo;
        // Un'azione dopo una scelta fra valori sta in un gruppo suo.
        if (!v.radio && menu.lastElementChild && menu.lastElementChild.getAttribute('role') === 'menuitemradio') opt.style.borderTop = '1px solid var(--sn-border, rgba(0,0,0,.08))';
        opt.addEventListener('click', () => { closeSortMenu(); v.azione(); });
        menu.appendChild(opt);
      }
      if (spiegazione) {
        const nota = document.createElement('div');
        nota.className = 'sn-muted mg-ctxmenu-nota';
        nota.style.cssText = 'padding:6px 10px;max-width:360px;white-space:pre-line;cursor:default;border-top:1px solid var(--sn-border, rgba(0,0,0,.08))';
        nota.textContent = spiegazione;
        menu.appendChild(nota);
      }
      document.body.appendChild(menu);
      const vw = window.innerWidth, vh = window.innerHeight;
      const w = menu.offsetWidth, h = menu.offsetHeight;
      menu.style.left = `${Math.max(4, Math.min(x, vw - w - 4))}px`;
      menu.style.top = `${Math.max(4, Math.min(y, vh - h - 4))}px`;
      sortMenu = menu;
      document.addEventListener('keydown', onSortKeydown, true);
      setTimeout(() => {
        if (sortMenu !== menu) return;
        document.addEventListener('mousedown', onSortOutside, true);
        window.addEventListener('scroll', onSortScroll, true);
        window.addEventListener('resize', closeSortMenu);
      }, 0);
    }
    // Lo stesso cammino del tasto nel dettaglio (applyAction), che scrive solo la pratica aperta: l'esito si legge lì.
    function approvaDalMenu(fb, azione) {
      if (pagina.selectedId !== fb._id) openDetail(fb._id);
      applyAction(azione, null);
    }

    // Tasto destro su una scheda: quello che si fa su una pratica senza aprirla (#908).
    // `altre(fb)`: le voci in più di un'altra lista della colonna.
    mgList.addEventListener('contextmenu', (e) => menuRiga(e, (pagina.elenco && pagina.elenco.voci) || undefined));
    function menuRiga(e, altre) {
      const item = e.target.closest('.mg-item[data-id]');
      const fb = item && pagina.allFeedbacks.find((f) => f._id === item.dataset.id);
      if (fb) apriMenuRiga(e, fb, item, altre);
    }
    // Il lucchetto sulla segnalazione aperta ha lo stesso menu della sua riga (#3790).
    document.getElementById('mgDetailHead').addEventListener('contextmenu', (e) => {
      const segno = e.target.closest('.mg-sicurezza-segno');
      const fb = segno && pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
      if (fb) apriMenuRiga(e, fb, segno);
    });
    function apriMenuRiga(e, fb, elemento, altre = () => []) {
      e.preventDefault();
      const num = FB.formatNum(fb.seq, fb.subSeq);
      const voci = [{ testo: 'Apri', azione: () => openDetail(fb._id) }, ...vociLavoro(fb)];
      const domandaId = MR.aspettaDomanda(fb);
      if (domandaId) {
        voci.push({ testo: `Rispondi alla domanda ${domandaId}`, titolo: 'Si risponde in un posto solo: la domanda, con le sue opzioni.', azione: () => apriDomandaDelFeedback(domandaId, fb._id) });
      }
      if (pagina.isAdmin && ATT) {
        if (!MR.praticaChiusa(fb, opzSezioni())) {
          voci.push({ testo: '⏳ Aspetta un altro feedback…', titolo: 'Nessuna routine lo prende finché quello non è fuso.', azione: () => apriCasellaAttese(fb._id) });
        }
        if (ATT.atteseDi(fb).length) {
          voci.push({
            testo: '⏳ Non aspettare più', titolo: testoStatiAttese(ATT.statiDelleAttese(fb, trovaAtteso)),
            azione: () => { if (pagina.selectedId !== fb._id) openDetail(fb._id); accodaAttese(fb._id, togliTutte); },
          });
        }
      }
      // Il posto nella fila (#3114): gli stessi spostamenti del trascinamento sulle voci della Fila.
      if (pagina.isAdmin && FILA && sezioniAttendibili() && !MR.praticaChiusa(fb, opzSezioni())) voci.push(...FILA.vociMenu(fb));
      // Solo sul rombo azzurro, come nel dettaglio: lì è l'unica uscita (#1575).
      const lavoroLocale = pagina.isAdmin ? MR.ownerActionFor(fb, 'accept_local', opzSezioni()) : null;
      if (lavoroLocale) {
        voci.push({ testo: lavoroLocale.label, titolo: titoloLavoroLocale(fb), azione: () => approvaDalMenu(fb, lavoroLocale) });
      }
      const fidatoInCoda = pagina.isAdmin && MR.fidatoEInCoda(fb, opzSezioni());
      if (fidatoInCoda) {
        voci.push({ testo: '🤝 Fidato e in coda', verbo: 'trust', titolo: TITOLO_FIDATO_IN_CODA, azione: () => fidatoEInCodaGesto(fb._id) });
      }
      // «Fidato e in coda» è già il «Segna fidato» di questa pratica (#3225): due voci per lo stesso gesto no.
      if (pagina.isAdmin && !fidatoInCoda && MR.fiduciaCheck(fb, pagina.allFeedbacks).ok) {
        voci.push({ testo: '🤝 Segna fidato', titolo: titoloFiducia(fb), azione: () => { if (pagina.selectedId !== fb._id) openDetail(fb._id); impostaFiducia(fb._id, true); } });
      }
      if (pagina.isAdmin && MR.fiduciaTogliCheck(fb, pagina.allFeedbacks).ok) {
        voci.push({ testo: '🤝 Togli fiducia', titolo: titoloTogliFiducia(fb), azione: () => { if (pagina.selectedId !== fb._id) openDetail(fb._id); impostaFiducia(fb._id, false); } });
      }
      voci.push(...altre(fb));
      if (pagina.isAdmin) voci.push(voceSicurezza(fb));
      if (num) {
        voci.push({
          testo: `Copia #${num}`,
          // Solo le pratiche fidate o approvate da te si legano a un lavoro locale: per le altre il numero serve a parlarne.
          titolo: (MR.isFidato(fb) || MR.isLocalApproved(fb)) ? 'Il numero con cui parlarne, anche a npm run finish -- --feedback' : 'Il numero con cui parlarne',
          azione: () => { navigator.clipboard.writeText(`#${num}`).then(() => setManageMsg(`#${num} copiato.`, 'ok'), () => {}); },
        });
      }
      apriMenu(e.clientX, e.clientY, voci, { elemento });
    }

    return {
      apriMenu, closeSortMenu, menuRiga,
      get scrollDelGiroAt() { return scrollDelGiroAt; },
      set scrollDelGiroAt(v) { scrollDelGiroAt = v; },
    };
  }

  window.SN_MANAGE_MENU_LISTA = { init };
})();
