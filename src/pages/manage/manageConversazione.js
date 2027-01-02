// La conversazione di una segnalazione nella pagina Gestione, un turno per bolla: il testo, il parere dei giudici, la
// revisione, i giri di lavoro. Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-note-ripiegate.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const {
      MR, FB, LIVELLI, esc, resolveBubbleImages, resolveBubbleFiles, origineTesto, origineHover, statoLeggibile, opzSezioni,
      formatDate, riprovaDettaglio, fiduciaSegnoHtml,
    } = pagina;

    const mgThread      = document.getElementById('mgThread');

    // Verdetto di un dato giudice (per nome) su un feedback, o null se mancante.
    function verdictByName(fb, name) {
      const v = (fb && fb.pipeline && Array.isArray(fb.pipeline.verdicts)) ? fb.pipeline.verdicts : [];
      return v.find((x) => x && x.judge === name) || null;
    }

    // `side` decide il lato, `who` è l'etichetta sopra il testo e `whoHover` il suo hover, `bodyHtml` è GIÀ escapato dal
    // chiamante.
    function appendBubble(side, who, bodyHtml, attachments, whoHover) {
      const b = document.createElement('div');
      b.className = `mg-bubble mg-bubble--${side}`;
      let html = `<div class="mg-bubble-who"${whoHover ? ` title="${esc(whoHover)}"` : ''}>${esc(who)}</div>`;
      html += `<div class="mg-bubble-body">${bodyHtml}</div>`;
      const atts = Array.isArray(attachments) ? attachments : [];
      const imgs = atts.filter((a) => a && a.kind !== 'file' && a.url);
      const files = atts.filter((a) => a && a.kind === 'file' && a.url);
      if (imgs.length) {
        html += `<div class="mg-bubble-imgs">`;
        for (const a of imgs) {
          // Nessun src iniziale: l'URL punta a byte CIFRATI. Il main lo decifra e resolveBubbleImages
          // riempie src col data URL.
          html += `<img class="mg-img-loading" alt="allegato" data-url="${esc(a.url)}" loading="lazy">`;
        }
        html += `</div>`;
      }
      for (const f of files) {
        // Niente href diretto: l'URL punta a byte CIFRATI. Il click chiede al main di scaricare e
        // decifrare, e salva col nome vero.
        html += `<div class="mg-bubble-file"><a href="#" class="mg-file-link" data-url="${esc(f.url)}" data-name="${esc(f.name || 'allegato')}" data-type="${esc(f.type || '')}">📎 ${esc(f.name || 'allegato')}</a></div>`;
      }
      b.innerHTML = html;
      resolveBubbleImages(b);
      resolveBubbleFiles(b);
      mgThread.appendChild(b);
      return b;
    }

    // Un riassunto è «completo» se finisce con una punteggiatura di chiusura: il backend tronca
    // filoSummary a metà frase, e lì si ripiega sul parere ricostruito dai verdetti.
    function isCompleteSummary(s) {
      const t = String(s || '').trim();
      if (!t) return false;
      return /[.!?…»)\]"'’”:]$/.test(t);
    }

    // Ricostruito dai verdetti completi: ogni giudice porta classe + ragionamento. '' se non c'è
    // nessun verdetto con ragionamento.
    function filoOpinionFromVerdicts(fb) {
      const p = (fb && fb.pipeline) || {};
      const verdicts = Array.isArray(p.verdicts) ? p.verdicts : [];
      const detto = (v) => MR.dettoDelGiudice(v, '\n');
      const withReason = verdicts.filter((v) => v && detto(v));
      if (!withReason.length) return '';
      const letters = ['A', 'B', 'C', 'D', 'E'];
      // All'owner il modello reale, ai non-owner l'etichetta posizionale anonima: la pagina è
      // owner-only, ma la regola di anonimizzazione dei pallini resta la stessa.
      return withReason.map((v, i) => {
        const model = v.model || v.judgeModel;
        const who = (pagina.isAdmin && model) ? String(model) : `Giudice ${letters[i] || i + 1}`;
        const cls = v.class ? ` — ${v.class}` : '';
        return `<strong>${esc(who)}${esc(cls)}</strong>\n${esc(detto(v))}`;
      }).join('\n\n');
    }

    // Le note lunghe della lavorazione si mostrano ripiegate, l'inizio visibile e un tocco per aprirle (#559):
    // una critica di duecento righe non deve nascondere il turno dopo. Aperte e chiuse sopravvivono ai ridisegni.
    const NOTA_RIGHE_MAX = 24;
    let noteAperte = { id: null, chiavi: new Set() };

    function righeStimate(testo) {
      return String(testo || '').split('\n').reduce((n, riga) => n + Math.max(1, Math.ceil(riga.length / 100)), 0);
    }

    function ripiegaNota(bolla, chiave) {
      const corpo = bolla.querySelector('.mg-bubble-body');
      const tasto = document.createElement('button');
      tasto.type = 'button';
      tasto.className = 'mg-bubble-apri';
      corpo.after(tasto);
      const mostra = (aperta) => {
        bolla.classList.toggle('mg-bubble--ripiegata', !aperta);
        tasto.setAttribute('aria-expanded', String(aperta));
        tasto.textContent = aperta ? 'Riduci' : 'Mostra tutto';
        if (aperta) noteAperte.chiavi.add(chiave);
        else noteAperte.chiavi.delete(chiave);
      };
      tasto.addEventListener('click', () => {
        const apri = bolla.classList.contains('mg-bubble--ripiegata');
        mostra(apri);
        // Richiusa dal fondo di una nota lunga, la bolla tornerebbe fuori vista: la si riporta sotto gli occhi.
        if (!apri) bolla.scrollIntoView({ block: 'nearest' });
      });
      corpo.addEventListener('click', (e) => {
        if (!bolla.classList.contains('mg-bubble--ripiegata')) return;
        if (e.target.closest('a') || String(window.getSelection() || '')) return;
        mostra(true);
      });
      mostra(noteAperte.chiavi.has(chiave));
    }

    // La conversazione COMPLETA del feedback, un turno per bolla: segnalazione
    // originale → parere di Filo (giudici) → commento dell'owner alla revisione →
    // tutti i turni della lavorazione (report delle istanze, esiti del verifier,
    // risposte dell'owner) parsati dalle note col modulo condiviso dei thread.
    function renderThread(fb) {
      mgThread.innerHTML = '';
      const TH = window.SN_FEEDBACK_THREAD;

      // Bolla 1: la segnalazione originale (+ allegati piatti images[] e files[]).
      // I file non-immagine (log, pdf, txt caricati dal tester col box feedback)
      // vivono nel campo piatto files[] ({ name, url, type }): senza mapparli qui
      // l'allegato del tester era invisibile nella dashboard unificata (la vecchia
      // pagina feedback li mostra — parità tra superfici equivalenti).
      const fromModel = TH ? TH.isFromModel(fb) : false;
      const imgs = (Array.isArray(fb.images) ? fb.images : []).map((url) => ({ kind: 'img', url }));
      const files = (Array.isArray(fb.files) ? fb.files : [])
        .filter((f) => f && typeof f.url === 'string' && f.url)
        .map((f) => ({ kind: 'file', url: f.url, name: f.name, type: f.type }));
      // L'origine dalla stessa regola della testata, o le due righe dello stesso dettaglio si contraddicono.
      // Versione ed errori partiti col feedback (#2117), ripiegati sotto il testo: servono a chi lo lavora, non a chi lo legge.
      const diagnosi = typeof fb.diagnosi === 'string' && fb.diagnosi.trim()
        ? `<details class="mg-diagnosi"><summary>Versione ed errori recenti</summary><pre>${esc(fb.diagnosi)}</pre></details>` : '';
      appendBubble(fromModel ? 'model' : 'user', origineTesto(fb), esc(fb.text || '') + diagnosi, imgs.concat(files), origineHover(fb));

      // filoSummary può arrivare troncato: si ripiega sul parere dai verdetti (vedi
      // isCompleteSummary), per non mostrare né una frase spezzata né un falso «nessun parere».
      const summary = (fb.pipeline && fb.pipeline.filoSummary)
        ? String(fb.pipeline.filoSummary).trim() : '';
      let opinionHtml;
      if (summary && isCompleteSummary(summary)) {
        opinionHtml = esc(summary);
      } else {
        const fromVerdicts = filoOpinionFromVerdicts(fb);
        if (fromVerdicts) opinionHtml = fromVerdicts;         // parere completo dai giudici
        else if (summary) opinionHtml = esc(summary);          // troncato ma è l'unica cosa che c'è
        // #908, #914: lavoro locale, sessione per le routine e routine, col mittente provato, i giudici li saltano.
        else if (MR.judgesSkippedText(fb)) opinionHtml = `<em>${esc(MR.judgesSkippedText(fb))}</em>`;
        // "non ha ANCORA un parere" si legge come "sta arrivando": vero solo
        // finché la segnalazione aspetta una decisione. Su una già decisa (un
        // attacco confermato, un fix chiuso) quella parola diceva il falso — e su
        // una cifrata è la macchina a inventarsi che aspetta, perché la sezione
        // qui non si legge. Senza il criterio si dice solo il fatto: nessun
        // verdetto è mai arrivato, punto. La gemella quella frase non la scrive.
        else if (statoLeggibile(fb) && MR.schedaDiStato(fb, opzSezioni()) === 'inbox') {
          // Fermato prima dei giudici: il motivo del server, non un parere che sembra in arrivo.
          const fermo = MR.schedaIngresso(fb);
          opinionHtml = fermo && fermo.breve ? `<em>${esc(fermo.breve)}.</em>`
            : '<em>Filo non ha ancora un parere su questo feedback (giudici non attivi).</em>';
        } else {
          opinionHtml = '<em>I giudici non hanno mai valutato questo feedback.</em>';
        }
      }
      // Un parere che non copre tutto lo dice in testa, o sembrerebbe intero (#3794).
      const nonVisti = MR.immaginiNonViste(fb);
      if (nonVisti.length) opinionHtml = `<em>${esc(nonVisti.join('\n'))}</em>\n\n${opinionHtml}`;
      appendBubble('model', 'Filo', opinionHtml);

      // LA DECISIONE dell'owner in revisione, col commento se c'è: senza, una conferma non
      // commentata non lascia traccia. I campi viaggiano cifrati: senza chiave si tace.
      const decisione = MR.valueUnreadable(fb.reviewDecision) ? '' : String(fb.reviewDecision || '').trim();
      const commento = MR.valueUnreadable(fb.reviewComment) ? '' : String(fb.reviewComment || '').trim();
      const DECISION_TEXT = {
        accepted: 'Approvata: rimessa in coda di lavorazione.',
        rejected: 'Blocco confermato.',
      };
      if (DECISION_TEXT[decisione] || commento) {
        const when = (fb.reviewedAt && !MR.valueUnreadable(fb.reviewedAt)) ? ` — ${formatDate(fb.reviewedAt)}` : '';
        const corpo = [DECISION_TEXT[decisione] || '', commento].filter(Boolean).map(esc).join('\n');
        appendBubble('user', `Tu (revisione${when})`, corpo);
      }

      // Il resto del documento sta arrivando (l'elenco è una proiezione): finché
      // non c'è, la conversazione non si dichiara vuota — direbbe il falso
      // proprio su un feedback lavorato.
      // La lettura del resto non è tornata. Lo si dice e si offre di riprovare,
      // che sia una conversazione mai arrivata o una copia rimasta indietro: in
      // tutti e due i casi quello che si vede non è quello che c'è sul server.
      function appendRiprovaDettaglio() {
        const vecchia = !FB.soloLista(fb);
        appendBubble('model', 'Filo', `<em>${fb._dettaglioMancato === 'sparito'
          ? 'Il resto di questa segnalazione non è arrivato: sul server non c&#39;è più.'
          : (vecchia
            ? 'Questa conversazione è quella di prima: l&#39;aggiornamento non è arrivato, controlla la connessione.'
            : 'Il resto di questa segnalazione non è arrivato: controlla la connessione.')}</em>`);
        const riga = document.createElement('div');
        riga.className = 'mg-actions-row';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sn-btn sn-btn-secondary';
        btn.id = 'mgRiprovaDettaglio';
        btn.textContent = '↻ Riprova';
        btn.addEventListener('click', () => riprovaDettaglio(fb._id, btn));
        riga.appendChild(btn);
        mgThread.appendChild(riga);
      }

      if (FB.soloLista(fb)) {
        // Senza questo il pannello restava su «Caricamento…» a tempo
        // indeterminato: è la stessa cura della gemella, che dice e offre Riprova.
        if (fb._dettaglioMancato) appendRiprovaDettaglio();
        else appendBubble('model', 'Filo', '<em>Caricamento della conversazione…</em>');
        appendFraseBubble(fb);
        return;
      }

      // Turni della lavorazione: le note contengono i report delle istanze che
      // hanno implementato, gli esiti del controllo funzionalità e le risposte
      // dell'owner ai chiarimenti, in ordine. Il parser condiviso li separa.
      const notes = String(fb.notes || '');
      // Report illeggibile su questo computer: al posto del blob si dice perché.
      if (TH && TH.reportUnreadable && TH.reportUnreadable(notes)) {
        appendBubble('model', 'Filo', esc('Il report della lavorazione è cifrato e questo computer non ha la chiave privata per leggerlo.'));
        appendFraseBubble(fb);
        if (fb._dettaglioMancato) appendRiprovaDettaglio();
        return;
      }
      if (!TH) {
        // Fallback senza parser: mostra il blob intero come un turno unico.
        if (notes.trim()) appendBubble('model', 'Filo (lavorazione)', esc(notes));
        appendFraseBubble(fb);
        if (fb._dettaglioMancato) appendRiprovaDettaglio();
        return;
      }
      if (noteAperte.id !== fb._id) noteAperte = { id: fb._id, chiavi: new Set() };
      const turni = TH.splitNotes(notes);
      const bolle = [];
      turni.forEach((seg, i) => {
        const when = seg.ts ? ` — ${seg.ts}` : '';
        const who = seg.role === 'user' ? `Tu${when}` : `Filo (lavorazione${when})`;
        const corpo = seg.role === 'user' ? esc(seg.body) : LIVELLI.markdownHtml(seg.body);
        const b = appendBubble(seg.role === 'user' ? 'user' : 'model', who, corpo, seg.attachments);
        if (seg.role !== 'user') LIVELLI.collegaNumeri(b.querySelector('.mg-bubble-body') || b, fb._id);
        bolle.push(b);
        const chiave = `${i}:${seg.body.length}`;
        // L'ultima nota è quella che si legge: resta aperta, e resta aperta anche quando un turno nuovo
        // arriva mentre la si legge (niente che si richiude da solo).
        if (i === turni.length - 1) noteAperte.chiavi.add(chiave);
        else if (righeStimate(seg.body) > NOTA_RIGHE_MAX) ripiegaNota(b, chiave);
      });
      segnaFiduciaNote(fb, notes, bolle);
      appendFraseBubble(fb);
      // La copia che si sta leggendo è rimasta indietro e il tentativo di
      // rileggerla non è tornato: si dice in coda alla conversazione, dove
      // l'owner sta già guardando.
      if (fb._dettaglioMancato) appendRiprovaDettaglio();
    }

    // Le impronte si calcolano dopo il disegno; una bolla che un ridisegno ha già tolto non si segna.
    function segnaFiduciaNote(fb, notes, bolle) {
      window.SN_FEEDBACK_THREAD.fiduciaDelleNote(notes, fb[window.SN_FEEDBACK_THREAD.CAMPO_NOTE_FIDATE]).then((turni) => {
        turni.forEach((t, i) => {
          const who = bolle[i] && bolle[i].isConnected ? bolle[i].querySelector('.mg-bubble-who') : null;
          if (who) who.insertAdjacentHTML('beforeend', fiduciaSegnoHtml(null, MR.segnoFiduciaNota(t.fidata)));
        });
      }).catch(() => {});
    }

    // La riga che leggerà chi ha segnalato è l'ULTIMO turno: l'unica cosa che il mittente vede
    // alla chiusura, in chiaro anche quando il resto non si legge.
    function appendFraseBubble(fb) {
      const frase = String((fb && fb.userNote) || '').trim();
      if (!frase) return;
      appendBubble('model', 'Filo (per chi ha segnalato)', esc(frase));
    }

    return { verdictByName, renderThread };
  }

  window.SN_MANAGE_CONVERSAZIONE = { init };
})();
