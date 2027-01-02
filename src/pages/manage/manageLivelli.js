// I livelli di una segnalazione in Gestione (#634): la fila delle forme sopra il dettaglio e i pannelli laterali di
// livello, fusione, salta-audit, giudice e mittente. Il contenuto viene da src/shared/manageReview.js; tocca il DOM
// solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-ricevuti-livelli.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      mgForme, mgClasse, mgSideBody, FORME_SVG, TAB_LABELS, FB, MR, origineTesto, autoreTesto, sendToMain, formatDateTime,
      opzioniLivelli, feedbacksColNumero, apriFeedbackDi, opzioniFusioni, loadMergeApprovals, ridisegnaPannelloAperto,
      formatDate, daysAgo, apriMenu, statoLeggibile, segnoFermataHtml, fiduciaSegnoHtml, startCardEvaluating,
      stopCardEvaluating, openDetail, opzSezioni, ACTION_TITLE, TITOLO_CORREZIONE, applyAction, leggiSegno,
      disegnaSegnoMittente, setManageMsg, rispostaOfferta, pannelloRisposta, verdictByName, openSidebar, closeSidebar,
      segnaForma, toast, esc, chiaveServerMittente, mittenteDaChiave,
    } = pagina;

    const RG = window.SN_RIVALUTA_GIUDICI;
    const mgLivelliRow  = document.getElementById('mgLivelliRow');
    const mgSideClose  = document.getElementById('mgSideClose');
    const MERGE_APPROVAL_RIAPRI = (window.SN_MSG?.MSG?.MERGE_APPROVAL_RIAPRI) || 'merge_approval_riapri';
    const LIVELLO4_SALTA = (window.SN_MSG?.MSG?.LIVELLO4_SALTA) || 'livello4_salta';

    // ── La fila dei cinque livelli ────────────────────────────────────────────

    function formaEl(liv, fb) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mg-forma'
        + (liv.vuoto ? ' mg-forma--vuota' : ` mg-forma--${liv.classe}`)
        + (pagina.livelloAperto === liv.key ? ' mg-forma--scelta' : '');
      b.dataset.livello = liv.key;
      b.dataset.esito = liv.esito;
      b.title = liv.titolo;
      b.setAttribute('aria-label', liv.titolo);
      b.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${FORME_SVG[liv.forma]}"/></svg>`;
      b.addEventListener('click', () => openSidebarLivello(fb, liv.key));
      return b;
    }

    // La classe di rischio della consegna (#2505): in fondo alla fila, si apre nel pannello di destra come una forma.
    function renderClasse(fb) {
      if (!mgClasse) return;
      const v = MR.vistaConsegna(fb && fb.consegna);
      mgClasse.hidden = !v;
      if (!v) return;
      mgClasse.textContent = v.classe;
      mgClasse.className = `mg-classe mg-classe--${v.classe}${pagina.livelloAperto === 'consegna' ? ' mg-classe--scelta' : ''}`;
      mgClasse.title = v.titolo;
      mgClasse.setAttribute('aria-label', v.titolo);
      mgClasse.onclick = () => openSidebarConsegna(fb);
    }

    function openSidebarConsegna(fb) {
      const v = MR.vistaConsegna(fb && fb.consegna);
      if (!v) return;
      segnaForma('consegna');
      pagina.giudiceAperto = null;
      const body = document.createElement('div');
      const testo = (tag, cls, t) => { const el = document.createElement(tag); if (cls) el.className = cls; el.textContent = t; return el; };
      const righe = document.createElement('div');
      righe.className = 'mg-liv-righe';
      for (const r of v.righe) {
        const el = document.createElement('div');
        el.className = 'mg-liv-riga';
        el.append(testo('strong', '', `${r.etichetta}:`), testo('span', '', (r.etichetta === 'Quando' && formatDateTime(r.valore)) || r.valore));
        righe.appendChild(el);
      }
      body.appendChild(righe);
      const lista = (voci) => {
        const ul = document.createElement('ul');
        ul.className = 'mg-consegna-lista';
        for (const [t, segnalato] of voci) ul.appendChild(testo('li', segnalato ? 'mg-consegna-segnalato' : '', t));
        return ul;
      };
      if (!v.leggibile) body.appendChild(testo('div', 'mg-liv-testo', 'La tabella, gli elementi e il motivo sono cifrati con la tua chiave, che qui non c\'è.'));
      if (v.motivo) body.append(testo('div', 'mg-consegna-sez', 'Motivo'), testo('div', 'mg-liv-testo', v.motivo));
      if (v.prova.riepilogo) {
        body.append(testo('div', 'mg-consegna-sez', `Test nuovi: ${v.prova.riepilogo}`));
        if (v.prova.casi.length) body.appendChild(lista(v.prova.casi.map((c) => [c.testo, c.segnalato])));
      }
      if (v.prova.nonProvato) body.appendChild(testo('div', 'mg-liv-testo', v.prova.nonProvato));
      if (v.criteri.length) {
        body.append(testo('div', 'mg-consegna-sez', 'Criteri'));
        body.appendChild(lista(v.criteri.map((c) => [`${c.n}. ${c.nome}, ${c.esito}: ${c.testo}`, false])));
      }
      if (v.elementi.length) {
        body.append(testo('div', 'mg-consegna-sez', 'Elementi nuovi'));
        body.appendChild(lista(v.elementi.map((e) => [`${e.nome}: ${e.perche} ${e.azioni.map((a) => `${a.azione}: ${a.testo}`).join('; ')}`, false])));
      } else if (v.nessunElemento) body.append(testo('div', 'mg-consegna-sez', 'Elementi nuovi'), testo('div', 'mg-liv-testo', v.nessunElemento));
      openSidebar('Consegna', '');
      mgSideBody.replaceChildren(body);
    }

    function renderLivelliRow(fb) {
      if (!mgLivelliRow || !mgForme) return;
      mgForme.replaceChildren();
      renderClasse(fb);

      // Stato illeggibile: le forme nascerebbero da un `unlabeled` inventato e direbbero «in
      // attesa del giudizio» su una chiusa. Al loro posto si dice solo: aperta o chiusa.
      if (!statoLeggibile(fb)) {
        const pubblico = MR.publicStateLabel(fb);
        if (!pubblico) { mgLivelliRow.hidden = true; return; }
        mgLivelliRow.hidden = false;
        const span = document.createElement('span');
        span.className = 'mg-state';
        span.textContent = pubblico;
        span.title = `Stato: ${pubblico} — ${MR.PUBLIC_STATE_HINT}`;
        mgForme.appendChild(span);
        return;
      }

      mgLivelliRow.hidden = false;
      for (const liv of MR.livelli(fb, opzioniLivelli(fb))) {
        if (liv.key !== 'l2') { mgForme.appendChild(formaEl(liv, fb)); continue; }
        // Un cerchio per giudice ATTESO, non per verdetto: un panel parziale mostra i mancanti
        // tratteggiati, e anche un tratteggiato si clicca perché dice PERCHÉ è vuoto.
        const gruppo = document.createElement('span');
        gruppo.className = 'mg-forme-gruppo';
        gruppo.title = liv.titolo;
        for (const g of liv.giudici) {
          const dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'mg-dot mg-dot--clickable'
            + (g.classe ? ` mg-dot--${g.classe}` : ' mg-dot--empty');
          dot.dataset.livello = 'l2';
          dot.title = `${g.etichetta}: ${g.classe || 'nessun verdetto'}`;
          dot.setAttribute('aria-label', dot.title);
          dot.addEventListener('click', () => openSidebarJudge(fb, g.indice));
          gruppo.appendChild(dot);
        }
        mgForme.appendChild(gruppo);
      }
    }

    // ── Il pannello di un livello ─────────────────────────────────────────────
    //
    // Il contenuto (titolo, righe, testo, azioni) arriva già pronto dal modulo
    // condiviso: qui c'è solo il markup, e i pezzi che il markup non può avere —
    // i tasti Approva/Scarta della fusione (li costruisce il modulo delle fusioni),
    // le strade di una fusione ferma senza richiesta e «Salta il controllo» dell'audit.
    function openSidebarLivello(fb, key) {
      if (!fb) return;
      if (key === 'consegna') { openSidebarConsegna(fb); return; }
      const liv = MR.livelloPer(fb, key, opzioniLivelli(fb));
      if (!liv) return;
      segnaForma(key);
      pagina.giudiceAperto = null;

      // I giudici non hanno un pannello loro: la fila di cerchi apre il singolo giudice, e cliccare
      // il gruppo quando nessuno ha votato dice perché.
      const p = liv.pannello;
      const body = document.createElement('div');

      if (p.righe && p.righe.length) {
        const righe = document.createElement('div');
        righe.className = 'mg-liv-righe';
        for (const r of p.righe) {
          const el = document.createElement('div');
          el.className = 'mg-liv-riga';
          if (r.nota) el.title = r.nota;
          const et = document.createElement('strong');
          et.textContent = `${r.etichetta}:`;
          const va = document.createElement('span');
          // Le date arrivano in ISO: qui si scrivono come le scrive il resto della
          // pagina. Una che non si legge resta com'è, mai una riga vuota.
          va.textContent = (/^Quando$/i.test(r.etichetta) && formatDateTime(r.valore)) || r.valore;
          el.appendChild(et); el.appendChild(va);
          righe.appendChild(el);
        }
        collegaNumeri(righe, fb._id);
        body.appendChild(righe);
      }

      if (p.testo) {
        const t = document.createElement('div');
        t.className = 'mg-liv-testo';
        riempiTestoLivello(t, p);
        body.appendChild(t);
      }

      if (Array.isArray(p.parti) && p.parti.length) body.appendChild(partiLeggibili(p.parti));
      if (liv.key === 'l1' && pagina.isAdmin && p.azioni.includes('rigiudica')) body.appendChild(pannelloRigiudica(fb));
      if (liv.key === 'l5') body.appendChild(pannelloFusione(fb, liv));
      const strade = liv.key === 'l5' ? pannelloStradeFusione(fb, liv) : null;
      if (strade) body.appendChild(strade);
      if (mostraSaltaAudit(fb, liv)) body.appendChild(pannelloSaltaAudit(fb, liv));
      if (liv.key === 'l3' && rispostaOfferta(fb)) body.appendChild(pannelloRisposta(fb));

      // Un ridisegno a metà risposta non porta via il cursore a chi sta scrivendo.
      const prima = document.getElementById('mgSideRispostaText');
      const cursore = (prima && document.activeElement === prima)
        ? [prima.selectionStart, prima.selectionEnd] : null;
      openSidebar(p.titolo, '');
      mgSideBody.replaceChildren(body);
      const dopo = cursore && document.getElementById('mgSideRispostaText');
      if (dopo) { dopo.focus(); dopo.setSelectionRange(cursore[0], cursore[1]); }
    }

    // La segnalazione e i report sono il markdown di un modello: lo stesso formattatore delle risposte di Filo in
    // chat, che toglie l'HTML prima di formattare. Senza il modulo resta testo.
    function markdownHtml(testo) {
      return window.SN_MARKDOWN ? `<div class="filo-md">${window.SN_MARKDOWN.render(testo)}</div>` : esc(testo);
    }

    function riempiTestoLivello(t, p) {
      // Testo cifrato che questo computer non sa leggere: si dice, non si
      // mostra il blob.
      if (p.illeggibile) {
        t.textContent = MR.TESTO_CIFRATO;
        return;
      }
      t.innerHTML = markdownHtml(p.testo);
      collegaNumeri(t, pagina.selectedId);
    }

    // Un «#N» scritto da chi lavora (il derivato dove l'owner risponde, #1202.1) apre quel feedback, se la lista lo
    // conosce e non è la pratica stessa.
    function collegaNumeri(radice, tranneId) {
      if (!window.SN_MANAGE_NUMERI) return;
      window.SN_MANAGE_NUMERI.collega(radice, (num) => {
        const trovati = feedbacksColNumero(num);
        return trovati.length > 0 && !(tranneId && trovati.every((f) => f._id === tranneId));
      });
    }
    if (window.SN_MANAGE_NUMERI) {
      window.SN_MANAGE_NUMERI.aggancia({
        apri: (num) => apriFeedbackDi(null, num),
        menu: (x, y, num) => apriMenu(x, y, [
          { testo: `Apri #${num}`, azione: () => apriFeedbackDi(null, num) },
          { testo: `Copia #${num}`, titolo: 'Il numero con cui parlarne', azione: () => { navigator.clipboard.writeText(`#${num}`).then(() => setManageMsg(`#${num} copiato.`, 'ok'), () => {}); } },
        ]),
      });
    }

    // La frase del quadrato aperto segue le fusioni in volo e decise anche quando il pannello
    // non si può ridisegnare (conferma a metà, richiesta in volo): è un testo, non tocca le card.
    function aggiornaTestoQuadrato() {
      if (pagina.livelloAperto !== 'l5' || !mgSideBody) return;
      const fb = pagina.selectedId && pagina.allFeedbacks.find((f) => f._id === pagina.selectedId);
      const t = mgSideBody.querySelector('.mg-liv-testo');
      if (!fb || !t) return;
      const liv = MR.livelloPer(fb, 'l5', opzioniLivelli(fb));
      if (liv && liv.pannello && liv.pannello.testo) riempiTestoLivello(t, liv.pannello);
    }

    // Stesso disegno e stessi tasti dell'elenco in Automazioni, perché è la stessa cosa.
    function pannelloFusione(fb, liv) {
      const UI = window.SN_MERGE_APPROVALS;
      if (pagina.isAdmin && liv.pannello.azioni.includes('riapri_fusione')) return pannelloRiapriFusione(fb);
      const host = document.createElement('div');
      const ferme = Array.isArray(liv.richieste) ? liv.richieste : [];
      if (!UI || !ferme.length || !pagina.isAdmin) return host;
      // Chi riallinea una fusione approvata e non avvenuta lo dice lo stato della pratica, come il quadrato (#1425).
      const stato = liv.statoFusione;
      const ria = liv.riallineamento || {};
      const riallineamento = stato === 'da_riallineare' || stato === 'riallineamento_fallito' || stato === 'attende_domanda'
        ? () => ({ inCorso: stato === 'da_riallineare', domanda: ria.domanda || '' })
        : null;
      UI.render(host, opzioniFusioni({
        requests: ferme.filter((r) => !r.used),
        failed: ferme.filter((r) => r.used),
        ...(riallineamento ? { riallineamento } : {}),
      }));
      host.hidden = false;
      return host;
    }

    // Ferma al cancello senza richiesta (#1556): le due strade sono le azioni di stato della riga dell'owner, per lo
    // stesso cammino, così guardiano, commento di revisione ed esiti sono quelli di là.
    const STRADE_FUSIONE = {
      rimanda: { key: 'accept', id: 'mgL5RimandaBtn', label: 'Rimanda in lavorazione', primary: true },
      archivia: { key: 'archive', id: 'mgL5ArchiviaBtn', label: 'Archivia', primary: false },
    };
    function titoloStrada(fb, key) {
      if (key !== 'accept') return ACTION_TITLE[key] || '';
      return MR.isLocalOnly(fb) ? `Torna nella ${TAB_LABELS.queue} come lavoro server e il lavoro si rifà` : 'Torna in coda e le routine rifanno il lavoro';
    }
    function pannelloStradeFusione(fb, liv) {
      if (!pagina.isAdmin) return null;
      const strade = (liv.pannello.azioni || []).map((k) => STRADE_FUSIONE[k]).filter(Boolean)
        .map((s) => ({ ...s, azione: MR.ownerActionFor(fb, s.key, opzSezioni()) }))
        .filter((s) => s.azione);
      if (!strade.length) return null;
      const box = document.createElement('div');
      box.className = 'mg-liv-azioni';
      const fila = document.createElement('div');
      fila.className = 'mg-liv-strade';
      for (const s of strade) fila.appendChild(tastoStrada(fb, s));
      const esito = document.createElement('span');
      esito.className = 'mg-liv-esito';
      esito.id = 'mgL5StradeEsito';
      esito.setAttribute('role', 'status');
      box.append(fila, esito);
      return box;
    }
    function tastoStrada(fb, s) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sn-btn' + (s.primary ? '' : ' sn-btn-secondary');
      b.id = s.id;
      b.dataset.strada = s.key;
      // Su una bocciatura la strada è la stessa del tasto della riga, col suo nome (#2575).
      const correzione = !!(s.azione && s.azione.correzione);
      b.textContent = correzione ? s.azione.label : s.label;
      b.title = correzione ? TITOLO_CORREZIONE : titoloStrada(fb, s.key);
      b.disabled = pagina.azioniInVolo;
      b.addEventListener('click', (e) => applyAction(s.azione, null, { btn: b, detail: e.detail }));
      return b;
    }

    // L'esito resta per pratica: la rilettura delle fusioni ridisegna il pannello, e la frase non deve sparire.
    const RIAPRI_ESITI = {
      aperta: { kind: 'ok', text: 'Richiesta riaperta. La approvi da qui.' },
      conflitto: { kind: 'err', text: 'Il ramo non si fonde più con main. Rimettila in coda e le routine lo riallineano.', inCoda: true },
      senza_ramo: { kind: 'err', text: 'Il ramo di questa pratica non c’è più. Rimettila in coda per rifare il lavoro.', inCoda: true },
      non_ferma: { kind: 'ok', text: 'La pratica non è più ferma al cancello. Aggiorno la pagina.' },
      usata: { kind: 'err', text: 'Per questa versione del ramo il sì l’hai già dato. Rimettila in coda per un giro nuovo.', inCoda: true },
      lavoro_server: { kind: 'err', text: 'È un lavoro anche sul server, e da qui non si riapre. Rimandala in lavorazione o archiviala.', inCoda: true },
      // Il sì vale solo per la versione che i controlli hanno letto: un ramo cambiato dopo rifà il giro.
      mosso: { kind: 'err', text: 'Il ramo ha commit nuovi, arrivati dopo i controlli. Rimettila in coda così li rileggono.', inCoda: true },
      senza_controllo: { kind: 'err', text: 'Non trovo la versione che i controlli hanno letto. Rimettila in coda per un giro nuovo.', inCoda: true },
    };
    const esitiRiapertura = new Map();
    const riaperturaInVolo = new Set();

    function pannelloRiapriFusione(fb) {
      const id = fb._id;
      const box = document.createElement('div');
      box.className = 'mg-liv-azioni';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-btn';
      btn.id = 'mgRiapriFusioneBtn';
      btn.textContent = 'Chiedi di nuovo il via libera';
      btn.title = 'Il server rifà i controlli sul ramo di questa pratica e riapre la richiesta, che poi approvi da qui.';
      const esito = document.createElement('span');
      esito.className = 'mg-liv-esito';
      esito.setAttribute('role', 'status');
      box.appendChild(btn);
      box.appendChild(esito);

      const mostra = () => {
        const m = riaperturaInVolo.has(id) ? { kind: 'wait', text: 'Chiedo al server…' } : esitiRiapertura.get(id);
        btn.disabled = riaperturaInVolo.has(id);
        esito.dataset.kind = m ? m.kind : '';
        esito.textContent = m ? m.text : '';
        // Dopo un esito che chiede un giro nuovo, rifare la stessa domanda non serve: la strada è «Rimanda in
        // lavorazione», fra le strade della fusione ferma qui sotto.
        btn.className = m && m.inCoda ? 'sn-btn sn-btn-secondary' : 'sn-btn';
      };
      mostra();

      btn.addEventListener('click', async () => {
        if (riaperturaInVolo.has(id)) return;
        riaperturaInVolo.add(id);
        esitiRiapertura.delete(id);
        mostra();
        let m;
        try {
          const r = await sendToMain({ type: MERGE_APPROVAL_RIAPRI, feedbackId: id });
          if (!r || r.ok === false) throw new Error((r && r.error) || 'Il server non ha riaperto la richiesta.');
          m = RIAPRI_ESITI[r.esito] || { kind: 'err', text: `Il server ha risposto: ${r.esito || 'niente'}.` };
        } catch (e) {
          m = { kind: 'err', text: e.message || 'Non riuscito.' };
        } finally {
          riaperturaInVolo.delete(id);
        }
        esitiRiapertura.set(id, m);
        mostra();
        toast(m.text, m.kind === 'ok' ? 'ok' : 'err');
        // La richiesta nuova sta negli elenchi, una pratica che ha cambiato stato nel documento: si rilegge tutto.
        // Riaperta, la frase serve finché la richiesta non è nel pannello: una scadenza futura non deve ritrovarla lì.
        Promise.resolve(loadMergeApprovals(null, { fresco: true })).finally(() => { if (m === RIAPRI_ESITI.aperta) esitiRiapertura.delete(id); });
        if (m === RIAPRI_ESITI.non_ferma) pagina.refreshFromRemote({ force: true }).catch(() => {});
      });
      return box;
    }

    // Quando il salto si offre lo decide MR.saltoAuditOfferto, la stessa regola della pagina da browser.
    function mostraSaltaAudit(fb, liv) {
      return !!(pagina.isAdmin && liv && liv.key === 'l4' && liv.pannello.azioni.includes('salta_l4'));
    }

    // Un esito che chiede un giro nuovo resta per pratica: la rilettura dopo l'esito ridisegna il pannello e
    // riproporrebbe il salto. Vale finché stato e audit sono quelli su cui il server ha risposto.
    const esitiSalta = new Map();
    function firmaSalta(fb) {
      const n = MR.normalizeStatus(fb);
      const l4 = (fb && fb.livelli && fb.livelli.l4) || {};
      return JSON.stringify([n.status, n.statusReason || '', l4.esito || '', l4.at || '']);
    }

    function pannelloSaltaAudit(fb, liv) {
      const fermo = esitiSalta.get(fb._id);
      const azione = fermo && fermo.firma === firmaSalta(fb) && MR.ownerActionFor(fb, 'accept', opzSezioni());
      if (azione) return pannelloSaltoFermo(fb, fermo.m, azione);
      if (fermo) esitiSalta.delete(fb._id);
      // Lo sha mostrato nel pannello parte col salto: un ramo andato avanti dopo l'audit non si salta alla cieca (#1502).
      const sha = (liv && liv.pannello && liv.pannello.sha) || '';
      // #3173: con i file delle guardie nel testo, lo stesso tasto vale anche come sì alla fusione (una richiesta sola).
      const conSi = !!(liv && liv.pannello && liv.pannello.conSi);
      const etichetta = conSi ? 'Salta e approva' : 'Salta il controllo';
      const box = document.createElement('div');
      box.className = 'mg-liv-azioni';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-btn sn-btn-secondary';
      btn.id = 'mgSaltaL4Btn';
      btn.textContent = etichetta;
      btn.title = conSi
        ? 'Hai letto cosa ha trovato l’audit e quali file vogliono il tuo sì alla fusione: un clic vale per tutti e due.'
        : 'Hai letto cosa ha trovato l’audit e vai avanti lo stesso. Il cancello di fusione resta: può fermare il ramo comunque.';
      const esito = document.createElement('span');
      esito.className = 'mg-liv-esito';
      esito.setAttribute('role', 'status');

      // Un secondo clic per confermare: scavalcare un controllo di sicurezza non è da un click solo.
      let armato = false;
      let timer = null;
      const disarma = () => {
        armato = false;
        window.SN_CONFERMA_SUL_POSTO.disarma(btn, etichetta);
        if (timer) { clearTimeout(timer); timer = null; }
      };
      btn.addEventListener('click', async (e) => {
        // La coda di un doppio clic non è la conferma: salterebbe l'audit in un gesto solo.
        if (armato && e && e.detail > 1) return;
        if (!armato) {
          armato = true;
          window.SN_CONFERMA_SUL_POSTO.arma(btn, 'Confermi?');
          timer = setTimeout(disarma, 5000);
          return;
        }
        disarma();
        btn.disabled = true;
        esito.dataset.kind = 'wait';
        esito.textContent = 'Chiedo al server…';
        try {
          const r = await sendToMain(Object.assign({ type: LIVELLO4_SALTA, feedbackId: fb._id }, sha ? { sha } : {}));
          if (!r || r.ok === false) throw new Error((r && r.error) || 'Non riuscito.');
          // Bloccata senza richiesta: la pratica resta sul controllo di sicurezza, e il via libera sul quadrato non c'è (#1040).
          // Il resto: le stesse frasi della pagina da browser; sul blocco del cancello conta lo stato della richiesta (#486).
          const m = (r.esito === 'bloccato' && !r.requestId)
            ? { kind: 'err', text: 'Saltato, ma la richiesta di fusione non si è registrata: nessuna fusione è avvenuta. Il motivo è nella conversazione. Rilancia «Salta il controllo».' }
            : window.SN_MERGE_APPROVALS.skipOutcomeMessage(r);
          esito.dataset.kind = m.kind;
          esito.textContent = m.text;
          toast(m.text, m.kind === 'ok' ? 'ok' : (m.kind === 'warn' ? '' : 'err'));
          if (m.giroNuovo) {
            esitiSalta.set(fb._id, { m, firma: firmaSalta(fb) });
            ridisegnaPannelloAperto();
          }
          // L'esito cambia il pentagono e (se si è aperta una richiesta) il
          // quadrato: si rilegge tutto invece di indovinare.
          setTimeout(() => { loadMergeApprovals(null, { fresco: true }); pagina.refreshFromRemote({ force: true }).catch(() => {}); }, 800);
        } catch (e) {
          esito.dataset.kind = 'err';
          esito.textContent = e.message || 'Non riuscito.';
          toast(e.message || 'Non riuscito.', 'err');
        } finally {
          btn.disabled = false;
        }
      });
      box.appendChild(btn);
      box.appendChild(esito);
      return box;
    }

    // Il testo che il server ha reso leggibile, coi punti che ha segnato evidenziati: il perché di ognuno sta sotto
    // il puntatore. Testo e note arrivano da fuori: solo nodi di testo, mai markup.
    function partiLeggibili(parti) {
      const box = document.createElement('div');
      box.className = 'mg-liv-leggibile';
      for (const parte of parti) {
        const sez = document.createElement('section');
        const h = document.createElement('h4');
        h.textContent = parte.titolo;
        const testo = document.createElement('div');
        testo.className = 'mg-liv-leggibile-testo';
        for (const s of parte.segmenti) {
          if (!s.nota) { testo.appendChild(document.createTextNode(s.t)); continue; }
          const m = document.createElement('mark');
          m.textContent = s.t;
          m.title = s.nota;
          testo.appendChild(m);
        }
        sez.append(h, testo);
        box.appendChild(sez);
      }
      return box;
    }

    // Ri-giudica dal triangolo: la pratica che il filtro d'ingresso ha fermato torna dai giudici, come i non
    // filtrati della barra in cima ma una sola.
    function pannelloRigiudica(fb) {
      const box = document.createElement('div');
      box.className = 'mg-liv-azioni';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-btn sn-btn-secondary';
      btn.id = 'mgRigiudicaBtn';
      btn.textContent = 'Ri-giudica';
      btn.title = 'Rimanda la segnalazione ai giudici';
      const esito = document.createElement('span');
      esito.className = 'mg-liv-esito';
      esito.setAttribute('role', 'status');
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        esito.dataset.kind = 'wait';
        esito.textContent = 'I giudici stanno leggendo…';
        const card = startCardEvaluating(fb._id);
        let r;
        try {
          r = await sendToMain({ type: 'feedback_reevaluate', feedbackIds: [fb._id] });
        } catch (e) {
          r = { ok: false, error: (e && e.message) || String(e) };
        }
        stopCardEvaluating(card);
        const { outcome, errorKind } = RG.classifyReevalResult(r);
        const hint = RG.reevalErrorHint(errorKind);
        const fatto = outcome === 'recovered';
        const testo = fatto ? 'Giudicata: il verdetto è nei cerchi.'
          : outcome === 'budget' ? 'Il server ha finito il tempo: riprova tra poco.'
            : hint || (outcome === 'error' ? `Non riuscito: ${(r && r.error) || 'riprova'}.` : 'Niente da rifare: il server l’ha lasciata com’era.');
        esito.dataset.kind = fatto ? 'ok' : 'err';
        esito.textContent = testo;
        toast(testo, fatto ? 'ok' : 'err');
        btn.disabled = false;
        if (fatto) pagina.refreshFromRemote({ force: true }).catch(() => {});
      });
      box.append(btn, esito);
      return box;
    }

    // Il salto non c'è più da proporre: prima cosa è successo, poi la strada, sotto e non dove stava il salto, così
    // un clic in più sul punto di prima non rimanda la pratica.
    function pannelloSaltoFermo(fb, m, azione) {
      const box = document.createElement('div');
      box.className = 'mg-liv-azioni';
      const esito = document.createElement('span');
      esito.className = 'mg-liv-esito';
      esito.id = 'mgL4StradeEsito';
      esito.setAttribute('role', 'status');
      esito.dataset.kind = m.kind;
      esito.textContent = m.text;
      box.append(esito, tastoStrada(fb, { ...STRADE_FUSIONE.rimanda, id: 'mgL4RimandaBtn', azione }));
      return box;
    }

    mgSideClose.addEventListener('click', closeSidebar);

    // Titolo: per l'OWNER il MODELLO reale che ha emesso il verdetto; per i non-owner
    // un'etichetta posizionale anonima («Giudice A/B/C/D»), mai l'id interno né il modello.
    function openSidebarJudge(fb, i) {
      // `i` è la posizione del pallino: con expectedJudges mappa per nome alla posizione del
      // panel, con lo storico è l'indice nei verdetti presenti. I tratteggiati non aprono nulla.
      const p = (fb && fb.pipeline) || {};
      const expected = (Array.isArray(p.expectedJudges) && p.expectedJudges.length) ? p.expectedJudges : null;
      const verdicts = Array.isArray(p.verdicts) ? p.verdicts : [];
      const v = expected ? verdictByName(fb, expected[i]) : (verdicts[i] || null);

      const letters = ['A', 'B', 'C', 'D', 'E'];
      const anonLabel = `Giudice ${letters[i] || String(i + 1)}`;
      segnaForma('l2');
      pagina.giudiceAperto = i;

      // Giudice che non ha votato in quella run: il cerchio è tratteggiato e
      // cliccarlo dice PERCHÉ, invece di non fare niente. È la stessa regola dei
      // livelli grigi: un buco si spiega, non si tace.
      const nonVisteRow = MR.immaginiNonViste(fb).map((t) => `<div class="mg-judge-model mg-judge-nonviste">${esc(t)}</div>`).join('');
      if (!v) {
        const nota = MR.judgesNote ? MR.judgesNote(fb) : null;
        const saltati = MR.judgesSkippedText(fb);
        const causa = expected ? RG.judgeFailureText(fb, expected[i], { owner: pagina.isAdmin }) : '';
        openSidebar(anonLabel, `
        <div class="mg-judge-detail">
          <div class="mg-liv-testo">${esc(saltati || causa || 'Nessun verdetto in questa valutazione: il giudice non ha risposto — scaduto il tempo, credito esaurito o modello non configurato.')}</div>
          ${nota && nota.text && !saltati ? `<div class="mg-judge-model">${esc(nota.text)}</div>` : ''}
          ${nonVisteRow}
        </div>
      `);
        return;
      }
      const cls     = v.class || '';
      const badgeClass = cls ? `mg-class-badge--${cls}` : '';

      // Modello reale del verdetto. Se non è registrato (pipeline vecchie) si ripiega sull'etichetta
      // anonima e lo si dichiara nel corpo.
      const model = v && (v.model || v.judgeModel);
      const title = (pagina.isAdmin && model) ? String(model) : anonLabel;

      // La riga «Modello» serve solo quando non è nel titolo: lo dichiara invece di sparire.
      const modelRow = (pagina.isAdmin && !model)
        ? `<div class="mg-judge-model"><em>Modello non registrato</em></div>`
        : '';

      const detto = MR.dettoDelGiudice(v);
      const html = `
      <div class="mg-judge-detail">
        <span class="mg-class-badge ${badgeClass}">${esc(cls || '—')}</span>
        ${modelRow}
        ${nonVisteRow}
        <div class="mg-reasoning">${
            detto ? esc(detto) : '<em>Nessun ragionamento disponibile.</em>'
          }</div>
      </div>
    `;
      openSidebar(title, html);
    }

    function openSidebarSender(clientId) {
      const group = pagina.allByClient[clientId] || [];
      const total = group.length;
      const mittente = group[0] ? chiaveServerMittente(group[0]) : mittenteDaChiave(clientId);

      // Età account: createdAt più vecchio
      let oldest = null;
      for (const fb of group) {
        if (!fb.createdAt) continue;
        const t = new Date(fb.createdAt).getTime();
        if (!oldest || t < oldest.time) oldest = { time: t, iso: fb.createdAt };
      }

      const oldestStr = oldest
        ? `Primo feedback il ${formatDate(oldest.iso)} · ${daysAgo(oldest.iso)}`
        : '—';

      let listHtml = '';
      for (const fb of group) {
        // Stesso criterio della lista: un bordo colorato è un'affermazione sullo stato, che su una
        // cifrata la macchina inventa.
        const cl  = statoLeggibile(fb) ? MR.classifyBlock(fb) : null;
        const num = FB.formatNum(fb.seq, fb.subSeq);
        const title = fb.name || FB.fallbackName(fb.text) || '(senza titolo)';
        const color = cl ? cl.color : 'var(--sn-border)';
        listHtml += `
        <div class="mg-sender-item mg-fiducia--${MR.segnoFiducia(fb).classe}" data-id="${esc(fb._id)}" style="border-left-color:${color}">
          ${num ? `<span class="mg-sender-item-num">#${esc(num)}</span>` : ''}
          ${statoLeggibile(fb) ? segnoFermataHtml(fb) : ''}
          <span class="mg-sender-item-title">${esc(title)}</span>
          ${fiduciaSegnoHtml(fb)}
        </div>
      `;
      }

      const html = `
      <div class="mg-sender-info">
        <div class="mg-sender-stat"><strong title="${esc(autoreTesto(group[0]))}">${esc(origineTesto(group[0]))}</strong></div>
        <div class="mg-sender-stat">${esc(mittente === '__anon__' ? 'anonimo' : mittente)}</div>
        <div class="mg-sender-stat">${esc(oldestStr)}</div>
        <div class="mg-sender-stat">Feedback totali: <strong>${total}</strong></div>
        <div class="mg-sender-segno" id="mgSideSegno" hidden></div>
        <div class="mg-sender-list" id="senderFbList">${listHtml || '<em>Nessun feedback.</em>'}</div>
      </div>
    `;
      segnaForma(null);
      openSidebar('Mittente', html);
      // Il segno si chiede col feedback che l'owner sta guardando, se è di questo mittente.
      const rif = group.find((f) => f._id === pagina.selectedId) || group[0] || null;
      if (rif) {
        pagina.mittenteAperto = { clientId, fbId: rif._id };
        leggiSegno(rif);
        disegnaSegnoMittente();
      }

      const listEl = document.getElementById('senderFbList');
      if (listEl) {
        listEl.querySelectorAll('.mg-sender-item[data-id]').forEach((el) => {
          el.addEventListener('click', () => openDetail(el.dataset.id));
        });
      }
    }

    return {
      renderLivelliRow, openSidebarLivello, markdownHtml, collegaNumeri, aggiornaTestoQuadrato, openSidebarJudge,
      openSidebarSender,
    };
  }

  window.SN_MANAGE_LIVELLI = { init };
})();
