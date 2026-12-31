// «Aspetta #N» nella pagina Gestione: le attese di una pratica, come si aggiungono e si tolgono, e gli originali di un
// pacchetto. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-attese.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      ATT, FB, attesiFuori, MR, feedbackConId, sendToMain, ridisegnaListaPresto, trovaAtteso, opzSezioni, esc,
      setManageMsg, renderList, openDetail, sezioneDi, selectTab,
    } = pagina;

    const mgAssorbite   = document.getElementById('mgAssorbite');
    const mgAtteseToggle = document.getElementById('mgAtteseToggle');
    const mgAttese       = document.getElementById('mgAttese');
    const mgAtteseLista  = document.getElementById('mgAtteseLista');
    const mgAtteseScrivi = document.getElementById('mgAtteseScrivi');
    const mgAtteseInput  = document.getElementById('mgAtteseInput');
    const mgAtteseAggiungi = document.getElementById('mgAtteseAggiungi');
    const mgAtteseTogliTutte = document.getElementById('mgAtteseTogliTutte');

    const attesiChiesti = new Set();
    // I compiti aspettati (#2269) non sono feedback: il loro stato viene dall'elenco dei compiti, riletto al più ogni minuto
    // perché chi li aspetta esca da «Aspettano» quando chiudono.
    const COMPITI_ATTESI_OGNI_MS = 60 * 1000;
    let compitiAttesiLettiMs = 0;
    let compitiAttesiInLettura = false;
    let atteseApertePer = '';     // la pratica su cui l'owner ha aperto la casella delle attese

    // Gli aspettati più vecchi della finestra caricata: una lettura, poi la lista si ridisegna con il loro stato.
    function caricaAttesiFuori() {
      if (!ATT || !pagina.isAdmin || !pagina.dataLoaded) return;
      const mancano = [];
      const compiti = new Set();
      for (const fb of pagina.allFeedbacks) {
        for (const w of ATT.atteseDi(fb)) {
          if (ATT.eCompito(w.id)) { compiti.add(w.id); continue; }
          if (attesiChiesti.has(w.id) || feedbackConId(w.id)) continue;
          attesiChiesti.add(w.id);
          mancano.push(w.id);
        }
      }
      if (compiti.size) caricaCompitiAttesi(compiti);
      if (!mancano.length) return;
      (async () => {
        let righe = await FB.getMany(mancano, { fields: FB.CAMPI_LISTA, timeoutMs: 20000 });
        if (righe.length) {
          const r = await sendToMain({ type: 'feedback_decrypt_fields', list: righe });
          if (r && r.ok && Array.isArray(r.list)) righe = r.list;
        }
        for (const r of righe) attesiFuori.set(r._id, r);
        for (const id of mancano) if (!attesiFuori.has(id)) attesiFuori.set(id, { _id: id, missing: true });
        ridisegnaListaPresto();
        const aperto = pagina.selectedId && pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
        if (aperto) reflectAttese(aperto);
      })().catch(() => { /* restano «stato non letto»: chi li aspetta resta fra quelli che aspettano, come per la coda */ });
    }

    // Aperto se l'elenco dei compiti aperti lo porta, chiuso altrimenti: la regola della coda (un compito chiuso scioglie
    // l'attesa, qualunque esito). Su un errore restano «stato non letto», e chi li aspetta resta fra quelli che aspettano.
    function caricaCompitiAttesi(ids) {
      if (compitiAttesiInLettura) return;
      const nuovi = [...ids].some((id) => !attesiChiesti.has(id));
      if (!nuovi && Date.now() - compitiAttesiLettiMs < COMPITI_ATTESI_OGNI_MS) return;
      for (const id of ids) attesiChiesti.add(id);
      compitiAttesiInLettura = true;
      (async () => {
        const r = await sendToMain({ type: (window.SN_MSG && window.SN_MSG.MSG && window.SN_MSG.MSG.COMPITI_ELENCO) || 'compiti_elenco' });
        compitiAttesiLettiMs = Date.now();
        if (!r || !r.ok || !Array.isArray(r.aperti)) return;
        const aperti = new Set(r.aperti.map((c) => String((c && c.id) || '')));
        let cambiati = false;
        for (const id of ids) {
          const status = aperti.has(id) ? 'todo' : 'done';
          if ((attesiFuori.get(id) || {}).status === status) continue;
          attesiFuori.set(id, { _id: id, compito: true, status });
          cambiati = true;
        }
        if (!cambiati) return;
        ridisegnaListaPresto();
        const aperto = pagina.selectedId && pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
        if (aperto) reflectAttese(aperto);
      })().catch(() => {}).finally(() => { compitiAttesiInLettura = false; });
    }

    function numeroDi(doc) {
      return doc ? FB.formatNum(doc.seq, doc.subSeq) : '';
    }
    function statoAttesaTesto(w) {
      if (ATT.eCompito(w.id)) return w.stato === ATT.STATO.APERTO ? 'aperto' : w.stato === ATT.STATO.FUSO ? 'chiuso' : ATT.ETICHETTA[w.stato] || w.stato;
      if (w.stato !== ATT.STATO.APERTO) return ATT.ETICHETTA[w.stato] || w.stato;
      const doc = trovaAtteso(w.id);
      return (doc && MR.doveStaAtteso(doc, opzSezioni())) || ATT.ETICHETTA.aperto;
    }
    function testoStatiAttese(stati) {
      return `Aspetta ${stati.map((w) => `${ATT.etichetta(w)} (${statoAttesaTesto(w)})`).join(', ')}. `
        + 'Finché non sono tutti fusi nessuna routine lo prende.';
    }
    function attesaBadgeHtml(fb) {
      if (!ATT) return '';
      const stati = ATT.statiDelleAttese(fb, trovaAtteso);
      const aperte = stati.filter((w) => w.stato !== ATT.STATO.FUSO);
      if (!aperte.length) return '';
      return `<span class="mg-attesa-badge" title="${esc(testoStatiAttese(stati))}">⏳ ${esc(aperte.map(ATT.etichetta).join(' '))}</span>`;
    }

    function reflectAttese(fb) {
      if (!mgAtteseToggle || !mgAttese || !ATT) return;
      const stati = ATT.statiDelleAttese(fb, trovaAtteso);
      const chiusa = MR.praticaChiusa(fb, opzSezioni());
      mgAtteseToggle.hidden = !pagina.isAdmin || (chiusa && !stati.length);
      mgAtteseToggle.disabled = false;
      mgAtteseToggle.textContent = !stati.length ? '⏳ Aspetta'
        : stati.length <= 3 ? `⏳ Aspetta ${ATT.testoAttese(stati)}` : `⏳ Aspetta ${stati.length} feedback`;
      mgAtteseToggle.classList.toggle('mg-attese-piena', stati.some((w) => w.stato !== ATT.STATO.FUSO));
      mgAtteseToggle.title = stati.length ? testoStatiAttese(stati)
        : 'Fallo aspettare un altro feedback: nessuna routine lo prende finché quello non è fuso.';
      const mostra = pagina.isAdmin && (stati.length > 0 || atteseApertePer === fb._id);
      mgAttese.hidden = !mostra;
      mgAtteseToggle.setAttribute('aria-expanded', mostra ? 'true' : 'false');
      if (mgAtteseScrivi) mgAtteseScrivi.hidden = chiusa;
      if (mgAtteseTogliTutte) mgAtteseTogliTutte.hidden = stati.length < 2;
      mgAtteseLista.innerHTML = stati.map((w) => {
        const nota = statoAttesaTesto(w);
        const apribile = pagina.allFeedbacks.some((f) => f._id === w.id);
        return `<li class="mg-attesa mg-attesa--${esc(w.stato)}" data-id="${esc(w.id)}">`
          + `<button type="button" class="mg-attesa-num" data-azione="apri" ${apribile ? `title="Apri ${esc(ATT.etichetta(w))}"` : 'disabled'}>${esc(ATT.etichetta(w))}</button>`
          + `<span class="mg-attesa-stato">${esc(nota)}</span>`
          + (chiusa ? '' : `<button type="button" class="mg-attesa-togli" data-azione="togli" title="Non aspettare più ${esc(ATT.etichetta(w))}" aria-label="Non aspettare più ${esc(ATT.etichetta(w))}">×</button>`)
          + '</li>';
      }).join('');
    }

    // Il gesto «togli tutte» toglie quelle che la pagina mostra: un'attesa scritta intanto da altri resta (#1756.1).
    const togliTutte = (fb) => ({ togli: ATT.atteseDi(fb).map((w) => w.id) });

    // Si manda il gesto, non l'elenco: il main lo applica alle attese di adesso, che la pagina può vedere in ritardo.
    async function scriviAttese(id, gesto) {
      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      if (!fb || !ATT) return false;
      const num = numeroDi(fb);
      const chi = num ? `#${num}` : 'Il feedback';
      const aggiungi = (gesto && gesto.aggiungi) || [];
      const togli = (gesto && gesto.togli) || [];
      const vuoto = !aggiungi.length && ATT.atteseDi(fb).every((w) => togli.includes(w.id));
      for (const b of [mgAtteseToggle, mgAtteseAggiungi, mgAtteseTogliTutte]) if (b) b.disabled = true;
      setManageMsg(vuoto ? 'Tolgo le attese…' : 'Scrivo le attese…', '');
      try {
        const r = await sendToMain(Object.assign({ type: 'feedback_update', id },
          aggiungi.length ? { waitsAggiungi: aggiungi.join(', ') } : { waitsTogli: togli }));
        if (!r || r.ok === false) throw new Error((r && r.error) || 'aggiornamento rifiutato');
        fb.waitsFor = Array.isArray(r.waitsFor) && r.waitsFor.length ? r.waitsFor : undefined;
        // Si chiude solo se non ne resta nessuna: una scritta intanto da altri, e mai vista qui, resta da guardare.
        if (!fb.waitsFor && atteseApertePer === id) atteseApertePer = '';
        else if (fb.waitsFor) atteseApertePer = id;
        renderList();
        if (pagina.selectedId === id) reflectAttese(fb);
        // Nel lavoro (Fila) l'attesa trattiene le routine; nei Ricevuti aspetta comunque l'owner.
        const nelLavoro = MR.schedaDiStato(fb, opzSezioni()) === 'queue' && ATT.aspettaAncora(fb, trovaAtteso);
        setManageMsg(fb.waitsFor
          ? `Da ora ${chi} aspetta ${ATT.testoAttese(fb.waitsFor)}${nelLavoro ? ': nessuna routine lo prende finché non sono tutti fusi.' : '.'}`
          : `${chi} non aspetta più niente.`, 'ok');
        return true;
      } catch (e) {
        setManageMsg(`Attese non scritte: ${e.message || 'Errore'}`, 'err');
        return false;
      } finally {
        for (const b of [mgAtteseToggle, mgAtteseAggiungi, mgAtteseTogliTutte]) if (b) b.disabled = false;
      }
    }

    // Una scrittura alla volta, e ciascuna calcola il gesto solo quando tocca a lei: «togli tutte» toglie anche quelle
    // aggiunte dal gesto in volo prima di lei.
    let codaAttese = Promise.resolve();
    function accodaAttese(id, calcola) {
      const giro = codaAttese.then(() => {
        const fb = pagina.allFeedbacks.find((f) => f._id === id);
        return fb ? scriviAttese(id, calcola(fb)) : false;
      });
      codaAttese = giro.catch(() => false);
      return giro;
    }

    function apriCasellaAttese(id) {
      if (pagina.selectedId !== id) openDetail(id);
      atteseApertePer = id;
      const fb = pagina.allFeedbacks.find((f) => f._id === id);
      if (fb) reflectAttese(fb);
      if (mgAtteseInput && mgAttese && !mgAttese.hidden) mgAtteseInput.focus();
    }
    async function aggiungiAttese() {
      const fb = pagina.selectedId && pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
      if (!fb || !mgAtteseInput) return;
      const nuovi = ATT.leggiNumeri(mgAtteseInput.value);
      if (!nuovi.ok) { setManageMsg(`Attese non scritte: ${nuovi.motivo}.`, 'err'); return; }
      if (!nuovi.numeri.length) { mgAtteseInput.focus(); return; }
      // Il campo si libera subito per il numero dopo; a un rifiuto torna il testo, se nel frattempo non se n'è scritto altro.
      const testo = mgAtteseInput.value;
      mgAtteseInput.value = '';
      const ok = await accodaAttese(fb._id, () => ({ aggiungi: nuovi.numeri }));
      if (!ok && !mgAtteseInput.value) mgAtteseInput.value = testo;
    }
    if (mgAtteseToggle) {
      mgAtteseToggle.addEventListener('click', () => {
        const fb = pagina.selectedId && pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
        if (!fb) return;
        // Con le attese la casella resta aperta (lo stato di ciascuna è quello che si viene a guardare): il tasto porta lì.
        if (mgAttese.hidden || ATT.atteseDi(fb).length) { apriCasellaAttese(fb._id); return; }
        atteseApertePer = '';
        reflectAttese(fb);
      });
    }
    if (mgAtteseAggiungi) mgAtteseAggiungi.addEventListener('click', () => { aggiungiAttese(); });
    if (mgAtteseInput) {
      mgAtteseInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); aggiungiAttese(); }
        if (e.key === 'Escape' && !mgAtteseInput.value) {
          const fb = pagina.selectedId && pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
          atteseApertePer = '';
          if (fb) reflectAttese(fb);
        }
      });
    }
    if (mgAtteseTogliTutte) {
      mgAtteseTogliTutte.addEventListener('click', () => { if (pagina.selectedId) accodaAttese(pagina.selectedId, togliTutte); });
    }
    if (mgAtteseLista) {
      mgAtteseLista.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-azione]');
        const li = btn && btn.closest('.mg-attesa[data-id]');
        const fb = li && pagina.selectedId && pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
        if (!fb) return;
        if (btn.dataset.azione === 'apri') { openFromAttesa(li.dataset.id); return; }
        const via = li.dataset.id;
        accodaAttese(fb._id, () => ({ togli: [via] }));
      });
    }
    // Dall'attesa alla pratica aspettata, nella sua sezione.
    function openFromAttesa(id) {
      const altro = pagina.allFeedbacks.find((f) => f._id === id);
      if (!altro) return;
      const tab = sezioneDi(altro);
      if (tab && tab !== pagina.currentTab) selectTab(tab);
      openDetail(id);
    }

    // Il pacchetto mostra gli originali che ha assorbito, che dalle liste escono (#2270); un assorbito il suo pacchetto.
    function reflectAssorbite(fb) {
      if (!mgAssorbite) return;
      const lista = document.getElementById('mgAssorbiteLista');
      const titolo = document.getElementById('mgAssorbiteTitolo');
      const voci = MR.assorbitiDi(fb, pagina.allFeedbacks);
      const dentro = MR.assorbito(fb, pagina.allFeedbacks);
      const pacchetto = dentro ? pagina.allFeedbacks.find((f) => f._id === fb.unitoIn) : null;
      const chip = (id, num, nome, presente) => `<li class="mg-attesa" data-id="${esc(id)}">`
        + `<button type="button" class="mg-attesa-num" data-azione="apri" ${presente ? `title="Apri ${esc(num)}"` : 'disabled title="Non è fra quelli letti"'}>${esc(num)}</button>`
        + (nome ? `<span class="mg-attesa-titolo" title="${esc(nome)}">${esc(nome)}</span>` : '')
        + '</li>';
      if (voci.length) {
        titolo.textContent = voci.length === 1 ? 'Unisce' : `Unisce ${voci.length} segnalazioni`;
        lista.innerHTML = voci.map((v) => chip(v.id, v.num, v.titolo, v.presente)).join('');
      } else if (pacchetto) {
        titolo.textContent = 'Assorbita nel pacchetto';
        lista.innerHTML = chip(pacchetto._id, `#${FB.formatNum(pacchetto.seq, pacchetto.subSeq)}`, pacchetto.name || '', true);
      }
      mgAssorbite.hidden = !voci.length && !pacchetto;
    }
    if (mgAssorbite) {
      mgAssorbite.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-azione="apri"]');
        const li = btn && !btn.disabled && btn.closest('.mg-attesa[data-id]');
        if (li) openFromAttesa(li.dataset.id);
      });
    }

    return {
      caricaAttesiFuori, testoStatiAttese, attesaBadgeHtml, reflectAttese, togliTutte, accodaAttese, apriCasellaAttese,
      reflectAssorbite,
    };
  }

  window.SN_MANAGE_ATTESE = { init };
})();
